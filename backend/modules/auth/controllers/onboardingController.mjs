/**
 * onboardingController.mjs (Equoria-vhv3i — extracted from authController.mjs)
 *
 * Two onboarding endpoints + the breed-aware starter-stat generator:
 *
 *   POST /api/v1/auth/complete-onboarding   authenticated
 *   POST /api/v1/auth/advance-onboarding    authenticated
 *
 * advanceOnboarding owns the 10-step guided-tour state machine PLUS the
 * starter-horse customization at step 10 (name + breed + gender). The
 * starter-horse customization writes into the SAME row that registration
 * created (the "TestFixture-style" stand-in horse with the default breed +
 * Thoroughbred-fallback temperament + null phenotype), upgrading it to the
 * user's chosen breed, temperament, and breed-aware color.
 *
 * Game-design history preserved (do NOT regress when editing):
 *   - Equoria-3f0yx: ESM-native JSON load (readFileSync + JSON.parse) for
 *     the per-breed starter-stat distribution. Do NOT switch to
 *     `createRequire(import.meta.url)` (CommonJS bridge) or to import
 *     attributes (`with { type: 'json' }`) without a separate ESLint
 *     config bump.
 *   - Equoria-vbrc4: the breed-genotype + phenotype computation MUST run
 *     OUTSIDE prisma.$transaction. Doing the genotype/phenotype work
 *     inside the 5s tx budget caused Prisma P2028 "transaction already
 *     closed". The transaction only owns the create/update writes.
 *   - Equoria-f5372 + Equoria-8vwly: temperament is re-assigned from the
 *     CHOSEN breed's weighted distribution at onboarding. The permanence
 *     invariant ("temperament assigned once, never changes") is preserved
 *     — the permanence boundary is breed finalization (onboarding step
 *     10), NOT registration. The register-time temperament is a
 *     Thoroughbred-fallback placeholder the user never sees.
 *   - JSONB guard: breedGeneticProfile is a Prisma JsonValue. Treat ONLY
 *     a plain object as usable; null / primitives / arrays fall back to
 *     generic defaults (CONTRIBUTING.md "JSONB type guard").
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { AppError } from '../../../errors/index.mjs';
import logger from '../../../utils/logger.mjs';
import { maskEmailsInError } from '../../../utils/emailIdentityPolicy.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { canonicalizeHorseSex } from '../../../../packages/database/horseSexCanonical.mjs';
// Equoria-zalyb: the starter horse's name is a player-typed horse name, so it
// meets the SAME rule as every other one, imported from the horses barrel. (Until
// Equoria-q4uem.4 WS4 S4 the barrel carried the horse routes, importing it here
// formed a module cycle, and the rule came through a module-root publishing file
// instead; the routes left the barrel, so that file is gone.)
import {
  horseNameRejectionReason,
  firstHorseNameRejectionMessage,
  generateGenotype,
  calculateBreedPhenotype,
  generateMarkings,
  generateTemperamentWithDefault,
  generateBreedPhysiqueOrRefuse,
  breedBirthDisciplineScores,
  rollCoatImageUrl,
  defaultHorseImageUrl,
  appearanceGenomeWriteFields,
  buildBreedSeedTendencyRecord,
} from '../../horses/index.mjs';
import { generateStoreHorseTraitRoster } from '../../traits/index.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { horseArrivalCare } from '../../../utils/horseArrivalCare.mjs';

// Equoria-3f0yx: ESM-native JSON load. See module docstring for the
// rationale on readFileSync vs createRequire vs import attributes.
const breedStarterStatsDir = dirname(fileURLToPath(import.meta.url));
const breedStarterStats = JSON.parse(
  readFileSync(resolve(breedStarterStatsDir, '../../../data/breedStarterStats.json'), 'utf8'),
);

/**
 * Generate breed-specific starter stats using mean + stdDev from breed data.
 * Uses normal distribution (Box-Muller) around the breed's mean for each stat.
 * Clamps each stat to [1, 100] and ensures total does not exceed 200.
 */
function generateStarterStats(breedName) {
  const statNames = horseStatValues;
  const breedData = breedName ? breedStarterStats[breedName] : null;

  const stats = {};

  if (breedData) {
    // Box-Muller transform for normal distribution
    function normalRandom(mean, std) {
      const u1 = Math.random();
      const u2 = Math.random();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      return Math.round(mean + z * std);
    }

    for (const stat of statNames) {
      const def = breedData[stat];
      if (def) {
        stats[stat] = Math.max(1, Math.min(100, normalRandom(def.mean, def.std)));
      } else {
        stats[stat] = Math.max(1, Math.min(100, normalRandom(15, 3)));
      }
    }

    // Enforce total cap of 200
    let total = Object.values(stats).reduce((a, b) => a + b, 0);
    while (total > 200) {
      // Reduce the highest stat by 1
      const highest = statNames.reduce((a, b) => (stats[a] >= stats[b] ? a : b));
      if (stats[highest] > 1) {
        stats[highest]--;
        total--;
      } else {
        break;
      }
    }
  } else {
    // Fallback: balanced stats, ~17 each across 12 stats
    statNames.forEach(s => {
      stats[s] = 17;
    });
  }

  return stats;
}

/** Refusal code for complete-onboarding before the welcome wizard is done (Equoria-mif2g). */
export const onboardingWizardNotFinishedCode = 'onboardingWizardNotFinished';

/**
 * POST /api/v1/auth/complete-onboarding
 * Marks the authenticated user's onboarding as complete in User.settings.
 *
 * Equoria-mif2g: only a player who has finished the welcome wizard may end
 * onboarding. OLD: any account could call this at onboardingStep 0, skip the
 * wizard for good (OnboardingGuard never showed it again) and keep the
 * registration stand-in starter horse. NEW: an account still at step 0 and not
 * completed is refused with 409 `onboardingWizardNotFinished` and nothing is
 * written. The tour's Skip (OnboardingSpotlight, shown only from step >= 1) and
 * an already-finished player are unaffected.
 */
export const completeOnboarding = async (req, res, next) => {
  try {
    const userId = req.user.id;

    // The gate is read and the flag written in ONE transaction, and the read
    // takes the User row lock (lock order User first), so a concurrent wizard
    // post (advance-onboarding, which writes the same row) is either fully
    // committed before this reads or waits until this commits — never a read
    // of a step that has already moved (the Equoria-kuqq9 pattern).
    const outcome = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const rows = await tx.$queryRaw`
          SELECT "settings" FROM "User" WHERE "id" = ${userId} FOR UPDATE
        `;
        if (rows.length === 0) {
          return 'notFound';
        }
        const settings =
          typeof rows[0].settings === 'object' &&
          rows[0].settings !== null &&
          !Array.isArray(rows[0].settings)
            ? rows[0].settings
            : {};
        const step = typeof settings.onboardingStep === 'number' ? settings.onboardingStep : 0;
        if (settings.completedOnboarding !== true && step < 1) {
          return 'wizardNotFinished';
        }

        // Finding 1 (Equoria-6p398.1): write ONLY `completedOnboarding`. The prior
        // whole-document write replayed a stale snapshot and could erase the weekly
        // bank-claim marker committed by a concurrent POST /bank/claim.
        const affected = await updateUserSettingsPaths(tx, userId, {
          set: { completedOnboarding: true },
        });
        return affected === 1 ? 'completed' : 'notFound';
      }),
      { message: 'Onboarding service is busy right now, please retry in a moment.' },
    );

    if (outcome === 'notFound') {
      throw new AppError('User not found', 404);
    }
    if (outcome === 'wizardNotFinished') {
      return res.status(409).json({
        success: false,
        code: onboardingWizardNotFinishedCode,
        message: 'Finish the welcome wizard and choose your starter horse first.',
      });
    }

    logger.info(`[onboardingController.completeOnboarding] User ${userId} completed onboarding`);

    res.status(200).json({
      success: true,
      message: 'Onboarding completed',
      data: { completedOnboarding: true },
    });
  } catch (error) {
    logger.error('[onboardingController.completeOnboarding] Error:', maskEmailsInError(error));
    if (AppError.isAppError(error)) {
      return next(error);
    }
    next(new AppError('Failed to complete onboarding.', 500));
  }
};

/**
 * POST /api/v1/auth/welcome-seen   (Equoria-kd2dd)
 * Records that the player has seen the one-time welcome note shown after the
 * three-step signup. The flag is `User.settings.welcomeSeen` in the existing
 * settings jsonb (no schema change), so "once" follows the player across
 * browsers. Idempotent, and it writes ONLY that key (path update, Finding 1
 * Equoria-6p398.1) so a concurrent bank claim or inventory write is never undone.
 */
export const markWelcomeSeen = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const affected = await updateUserSettingsPaths(prisma, userId, {
      set: { welcomeSeen: true },
    });

    if (affected !== 1) {
      throw new AppError('User not found', 404);
    }

    res.status(200).json({
      success: true,
      message: 'Welcome note recorded',
      data: { welcomeSeen: true },
    });
  } catch (error) {
    logger.error('[onboardingController.markWelcomeSeen] Error:', maskEmailsInError(error));
    if (AppError.isAppError(error)) {
      return next(error);
    }
    next(new AppError('Failed to record the welcome note.', 500));
  }
};

/**
 * POST /api/v1/auth/advance-onboarding
 * Increments the authenticated user's onboarding step.
 * When the user reaches step 10, also sets completedOnboarding: true.
 * Used by the OnboardingSpotlight component to drive the 10-step guided tour.
 *
 * The route mounts `advanceOnboarding`, which always draws the hidden
 * tendencies from the OS source; no request can choose the source.
 * advanceOnboardingHandler's `tendencyRng` is a test seam for those draws
 * only, as createHorse has (Equoria-8cj34): a test makes the same starter
 * horse with and without them.
 *
 * @param {{ tendencyRng?: () => number }} [options]
 * @returns {(req: object, res: object, next: Function) => Promise<void>}
 */
export const advanceOnboardingHandler =
  ({ tendencyRng } = {}) =>
  (req, res, next) =>
    advanceOnboardingDrawing(tendencyRng, req, res, next);

export const advanceOnboarding = advanceOnboardingHandler();

async function advanceOnboardingDrawing(tendencyRng, req, res, next) {
  try {
    const userId = req.user.id;
    const { horseName, breedId, gender } = req.body || {};
    const hasHorseCustomization =
      typeof horseName === 'string' || breedId !== undefined || typeof gender === 'string';
    // Equoria-zalyb (OWNER RULING 2026-09-14). This used to be
    // `horseName.trim().slice(0, 40)` — a SILENT TRUNCATION of the first thing a
    // new player ever types, on the one path that was never routed through the
    // shared policy. The name is now taken verbatim and validated below, which
    // is what every other horse-name path does: stored exactly as typed, or
    // refused with a reason. No trim on the stored value either — the policy
    // refuses normalisation, and '  Fred  ' is a name a player chose.
    const suppliedHorseName = typeof horseName === 'string' ? horseName : '';
    const normalizedBreedId =
      breedId !== undefined && Number.isInteger(Number(breedId)) ? Number(breedId) : null;
    // Canonicalize the client-supplied gender to Title Case. The frontend
    // currently sends Title Case ('Mare' / 'Stallion'), but the canonicalizer
    // accepts any casing so this stays robust if client typings drift.
    // Only adult sexes are valid for starter-horse selection.
    let normalizedGender = null;
    if (typeof gender === 'string') {
      try {
        const canonical = canonicalizeHorseSex(gender);
        if (canonical === 'Mare' || canonical === 'Stallion') {
          normalizedGender = canonical;
        }
      } catch {
        normalizedGender = null;
      }
    }

    if (hasHorseCustomization) {
      // Emptiness keeps its own (older, clearer) message: a player who typed
      // nothing has not broken a rule, she has not finished. Everything else is
      // the shared policy, reported in copy written for someone two minutes
      // into the game.
      if (suppliedHorseName.trim().length === 0) {
        throw new AppError('Starter horse name is required.', 400);
      }
      const nameRejection = horseNameRejectionReason(suppliedHorseName);
      if (nameRejection !== null) {
        throw new AppError(firstHorseNameRejectionMessage(nameRejection, suppliedHorseName), 400);
      }
      if (!normalizedBreedId) {
        throw new AppError('Starter horse breed is required.', 400);
      }
      if (!normalizedGender) {
        throw new AppError('Starter horse gender is required.', 400);
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    const currentSettings =
      typeof user.settings === 'object' && user.settings !== null ? user.settings : {};
    const currentStep =
      typeof currentSettings.onboardingStep === 'number' ? currentSettings.onboardingStep : 0;
    // Equoria-gu8jk (owner ruling 2026-10-20: players must never write traits
    // for themselves). OLD: a horse payload rewrote the player's oldest horse —
    // name, breed, sex, stats — and drew a FRESH temperament on every call, at
    // any step and after onboarding had finished, so the wizard could be
    // replayed until the wanted temperament came up. NEW: the starter horse is
    // chosen once, while the wizard is the player's current step (step 0, not
    // completed — the only state OnboardingGuard shows the wizard in). The
    // tour's own advances (no horse payload) are unaffected.
    if (
      hasHorseCustomization &&
      !(currentSettings.completedOnboarding === false && currentStep === 0)
    ) {
      throw new AppError('Your starter horse has already been chosen.', 409);
    }
    // Owner ruling 2026-09-30 (Equoria-bvddn.31): finishing the wizard (horse
    // customization) hands the player INTO the 9-step spotlight tour at step 1
    // with completedOnboarding false; it no longer jumps to 10/true. Math.max keeps
    // a player who is already further along (or finished) from being moved back.
    // The tour's own advances (no customization) still walk to step 10/true.
    const newStep = hasHorseCustomization ? Math.max(currentStep, 1) : currentStep + 1;
    const isComplete = newStep >= 10;

    // Finding 1 (Equoria-6p398.1): only the onboarding keys are written; every
    // other key keeps whatever the database holds at write time.
    const updatedSettings = {
      onboardingStep: newStep,
      ...(isComplete ? { completedOnboarding: true } : {}),
    };

    let persistedHorse = null;

    // Equoria-vbrc4: pre-compute the starter horse's color OUTSIDE the
    // interactive transaction. The breed-profile read + genotype/phenotype
    // generation are pure-ish work that must NOT run inside the 5s tx budget
    // (doing so caused Prisma P2028 "transaction already closed"). Only the
    // create/update writes belong in the tx. Computed only when a horse is
    // actually being customized; discarded harmlessly if the tx later rejects
    // a missing breed.
    let starterColorGenotype = null;
    let starterPhenotype = null;
    // Genetics slice 2: the phased genome written with the genotype, built outside the tx too.
    let starterAppearanceGenome = {};
    if (hasHorseCustomization) {
      let breedGeneticProfile = null;
      // Equoria-41k97: the breed's name decides the sparse mane and tail roll.
      let starterBreedName = null;
      try {
        const breedRows = await prisma.$queryRaw`
          SELECT name, "breedGeneticProfile"
          FROM breeds
          WHERE id = ${normalizedBreedId}
        `;
        starterBreedName = breedRows?.[0]?.name ?? null;
        const profile = breedRows?.[0]?.breedGeneticProfile ?? null;
        // JSONB guard (CONTRIBUTING.md): a JsonValue may be null, primitive,
        // array, or object — only treat a plain object as a usable profile.
        if (
          profile !== null &&
          profile !== undefined &&
          typeof profile === 'object' &&
          !Array.isArray(profile)
        ) {
          breedGeneticProfile = profile;
        }
      } catch (lookupErr) {
        logger.warn(
          `[onboardingController.advanceOnboarding] Failed to load breedGeneticProfile for breed ${normalizedBreedId}: ${lookupErr.message}. Falling back to generic defaults.`,
        );
        breedGeneticProfile = null;
      }

      starterColorGenotype = generateGenotype(breedGeneticProfile);
      const starterBaseColor = calculateBreedPhenotype(starterColorGenotype, breedGeneticProfile);
      const starterMarkings = generateMarkings(
        breedGeneticProfile,
        starterBaseColor.colorName,
        Math.random,
        starterColorGenotype,
        normalizedGender,
        starterBreedName,
      );
      starterPhenotype = { ...starterBaseColor, ...starterMarkings };
      starterAppearanceGenome = appearanceGenomeWriteFields(starterColorGenotype, normalizedGender);
    }

    // Equoria-7x9po: transient P2028 tx-timeout -> retryable 503 (AppError
    // subclass) so the isAppError-gated next(error) below forwards it as 503.
    await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Equoria-kuqq9: the step-0 gate above was read before this transaction,
        // so simultaneous wizard posts all passed it and each drew a temperament
        // (last commit won). The settings write now runs FIRST, guarded by a
        // compare-and-swap on the gate (still step 0, not completed). It takes
        // the User row lock (User before Horse), so a concurrent post waits,
        // re-checks the gate against the committed row and matches nothing.
        const gateExpect = hasHorseCustomization
          ? {
              completedOnboarding: { equals: false },
              onboardingStep: { equals: 0, whenMissing: 0 },
            }
          : undefined;
        const affectedSettings = await updateUserSettingsPaths(tx, userId, {
          set: updatedSettings,
          expect: gateExpect,
        });
        if (affectedSettings !== 1) {
          const stillThere = await tx.user.findUnique({
            where: { id: userId },
            select: { id: true },
          });
          if (!stillThere) {
            throw new AppError('User not found', 404);
          }
          throw new AppError('Your starter horse has already been chosen.', 409);
        }

        if (hasHorseCustomization) {
          const breed = await tx.breed.findUnique({
            where: { id: normalizedBreedId },
            select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
          });

          if (!breed) {
            throw new AppError('Selected starter horse breed was not found.', 400);
          }

          // Owner request 2026-10-28 (Equoria-vqz4b, Equoria-17zgu): conformation and
          // gaits rolled from the CHOSEN breed's ranges, every region and gait
          // individually. Both branches below write them, so a breed picked here
          // replaces the registration roll before the starter horse is locked (the
          // same boundary as the temperament, Equoria-8vwly). A breed without ranges
          // is refused with a 422 and nothing is written (owner ruling 2026-10-28, q211).
          const physique = generateBreedPhysiqueOrRefuse(breed.name, {
            context: `onboarding starter horse for user ${userId}`,
          });

          // Equoria-q4uem.17 (owner ruling q308): no epigeneticModifiers here. The
          // registration horse's hidden traits were rolled once when it was created
          // and the store roster does not depend on breed, so filling that horse
          // keeps them; only the brand-new horse below rolls.
          const updateData = {
            name: suppliedHorseName,
            breedId: breed.id,
            sex: normalizedGender,
            ...generateStarterStats(breed.name),
            ...physique,
            // Equoria-tl5l8: born with the chosen breed's discipline at +5.
            disciplineScores: breedBirthDisciplineScores(breed) ?? {},
            // Equoria-de7ts: the coat comes from the CHOSEN breed's genetics in both
            // branches (the registration horse's coat was rolled before any breed was
            // picked), and a breed with coat portraits rolls the horse's one portrait.
            // A color with no portrait keeps the column default (the breed picture).
            colorGenotype: starterColorGenotype,
            ...starterAppearanceGenome,
            // Genetics slice 4: a foundation horse of the CHOSEN breed gets that breed's hidden
            // tendency means (its own random source, so no existing roll changes).
            appearanceTendencies: buildBreedSeedTendencyRecord({
              breedMeans: breed.breedGeneticProfile?.appearanceTendencyMeans,
              colorGenotype: starterColorGenotype,
              rabicanoPrevalence: breed.breedGeneticProfile?.booleanModifiersPrevalence?.rabicano,
              pigmentPriorScores: breed.breedGeneticProfile?.pigmentPriorScores,
              // Equoria-8xxnf.13: dark ordinary white, conditioned on the starter's own markings.
              markingBias: breed.breedGeneticProfile?.markingBias,
              phenotype: starterPhenotype,
              // Equoria-8xxnf.16: dark hair block around the breed's sourced hair priors.
              hairPriorScores: breed.breedGeneticProfile?.hairPriorScores,
              rng: tendencyRng,
            }),
            phenotype: starterPhenotype,
            imageUrl: rollCoatImageUrl(breed.name, starterPhenotype) ?? defaultHorseImageUrl,
          };

          const starterHorse = await tx.horse.findFirst({
            where: { userId },
            orderBy: { id: 'asc' },
          });

          if (starterHorse) {
            // Equoria-f5372: fill temperament only if the existing starter horse
            // Equoria-8vwly: re-assign the temperament from the CHOSEN breed's
            // weighted distribution at onboarding. The temperament-permanence
            // invariant ("assigned once, never changed") is preserved — the
            // permanence boundary is BREED FINALIZATION (onboarding completion),
            // NOT registration. The register-time temperament is a Thoroughbred-
            // fallback placeholder that the user never sees, set before the breed
            // is chosen; replacing it with the user's actual breed's distribution
            // is the correct first-and-only assignment. (Game-realism: a foal of
            // a Friesian doesn't have Thoroughbred-distributed behavior.) Existing
            // horses that completed onboarding under the OLD behavior are NOT
            // backfilled — their temperaments are now real gameplay state.
            persistedHorse = await tx.horse.update({
              where: { id: starterHorse.id },
              data: {
                ...updateData,
                temperament: generateTemperamentWithDefault(breed.name),
              },
              include: { breed: { select: { id: true, name: true } } },
            });
          } else {
            // Equoria game-year convention: 1 game-year = 7 real days. A 3-game-year
            // starter horse is born 3*7 = 21 real days ago, NOT 3 calendar years ago
            // (which the canonical age helper would read as ~156 game-years).
            const dateOfBirth = birthDateForAge(3);

            // Equoria-vbrc4: a brand-new starter horse created via this branch must
            // be born with a valid colorGenotype + phenotype (omitting them produced
            // a NULL-phenotype row).
            // The breed-aware color is pre-computed BEFORE the transaction (see above)
            // so the genotype/phenotype generation never runs inside the 5s tx budget.
            // Equoria-f5372: brand-new horse — assign temperament from the chosen breed.
            persistedHorse = await tx.horse.create({
              data: {
                ...updateData,
                age: 3,
                dateOfBirth,
                userId,
                // Owner ruling 2026-10-28 (Equoria-fd3f2): Excellent health and fully fed.
                ...horseArrivalCare(),
                temperament: generateTemperamentWithDefault(breed.name),
                // Equoria-q4uem.17 (q308): registration made no horse, so its hidden
                // roll happens here instead, exactly as the Horse Trader rolls it.
                epigeneticModifiers: generateStoreHorseTraitRoster(),
              },
              include: { breed: { select: { id: true, name: true } } },
            });
          }
        }
      }),
      { message: 'Onboarding service is busy right now, please retry in a moment.' },
    );

    if (persistedHorse) {
      logger.info(
        `[onboardingController.advanceOnboarding] Persisted starter horse ${persistedHorse.id} for user ${userId}`,
      );
    }

    logger.info(
      `[onboardingController.advanceOnboarding] User ${userId} advanced to step ${newStep}${isComplete ? ' (onboarding complete)' : ''}`,
    );

    res.status(200).json({
      success: true,
      message: isComplete ? 'Onboarding complete' : 'Onboarding step advanced',
      data: {
        step: newStep,
        completed: isComplete,
        horse: persistedHorse
          ? {
              id: persistedHorse.id,
              name: persistedHorse.name,
              breedId: persistedHorse.breedId,
              breed: persistedHorse.breed?.name ?? null,
              gender: persistedHorse.sex,
            }
          : null,
      },
    });
  } catch (error) {
    logger.error('[onboardingController.advanceOnboarding] Error:', maskEmailsInError(error));
    if (AppError.isAppError(error)) {
      return next(error);
    }
    next(new AppError('Failed to advance onboarding.', 500));
  }
}
