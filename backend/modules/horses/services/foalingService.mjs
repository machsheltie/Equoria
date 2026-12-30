/**
 * foalingService — materialises a foal record from a delayed pregnancy.
 *
 * Phase B (feed-system redesign 2026-04-29): breeding no longer creates a
 * foal Horse row immediately. POST /api/horses/foals only sets the mare's
 * pregnancy state (`inFoalSinceDate`, `pregnancySireId`,
 * `pregnancyFeedingsByTier`). Seven days later the foaling job (B5) calls
 * `createFoalFromPregnancy()` here, which contains the foal-generation
 * pipeline previously inlined in `horseController.createFoal`:
 *
 *   - lineage gathering (3 generations)
 *   - inbreeding (foalInbreeding.mjs): duplicate ancestors within 3 generations
 *     feed the Fragile roll, within 5 the 1%-per-duplicate stat and
 *     conformation penalty (owner rulings BF-13, Q-DESK-797, Q-DESK-815)
 *   - epigenetic-trait roll at birth (lineage + feed quality + mare health)
 *   - conformation, gait, temperament generation (or inherited)
 *   - stats: the parents' average +/-10% per stat, plus the lineage stat bonus
 *     (Equoria-fq9ob; owner rulings q204, q247)
 *   - the actual `createHorse()` insert
 *   - clearing the dam's pregnancy, in the same transaction as the insert, and
 *     releasing a retired (21+) dam's staff there too (Equoria-6p398.14)
 *
 * @module modules/horses/services/foalingService
 */

import { createHorse } from './horseCreation.mjs';
import { birthDisciplineScores, resolveFoalBirthDiscipline } from './birthDiscipline.mjs';
import { getHorseById } from './horseRouteQueries.mjs';
import { gatherLineage } from './foalLineage.mjs';
import {
  applyInbreedingConformationPenalty,
  applyInbreedingStatPenalty,
  resolveFoalInbreeding,
} from './foalInbreeding.mjs';
import { resolveFoalBirthStats } from './foalBirthStats.mjs';
import { applyEpigeneticTraitsAtBirth } from '../../traits/index.mjs';
import {
  generateConformationScores,
  generateInheritedConformationScores,
  hasValidConformationScores,
} from './conformationService.mjs';
import {
  generateGaitScores,
  generateInheritedGaitScores,
  hasValidGaitScores,
} from './gaitService.mjs';
import { generateTemperament } from './temperamentService.mjs';
import { generateGenotype } from './genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from './phenotypeCalculationService.mjs';
import { inheritColorGenotype } from './breedingColorInheritanceService.mjs';
import { generateMarkings, inheritMarkings, limitFaceToSex } from './markingGenerationService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { calculatePregnancyEpigeneticChances } from './pregnancyBonus.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import { unnamedHorseName } from './horseNamePolicy.mjs';
import { releaseStaffIfRetiredTx } from './horseRetirementStaff.mjs';
import { foalBirthCare, foalBornPayload, linkBreedingRecordToFoalTx } from './foalBirthRecords.mjs';
import {
  horseHealthGrade,
  negativeTraitChanceMultiplier,
  toHealthWord,
} from '../../../utils/horseHealth.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

// Gestation length; mirrors pregnancyBonus.mjs gestationDays, kept local for the job's date math.
const gestationDays = 7;

/** One trait list of a stored epigeneticModifiers value; [] when absent or not a list. */
function traitList(modifiers, key) {
  const list = modifiers?.[key];
  return Array.isArray(list) ? list : [];
}

/**
 * Collect the union of a horse's carried epigenetic traits (positive ∪ negative
 * ∪ hidden ∪ dormant) for §A inheritance input. A dormant trait (revealed,
 * switched off; Equoria-nrto5) is still carried and inheritable (owner ruling
 * 2026-10-22 on Equoria-q4uem.17).
 * Tolerates null / primitive / array-shaped epigeneticModifiers (legacy rows).
 */
function collectEpigeneticTraits(modifiers) {
  return [
    ...new Set(
      ['positive', 'negative', 'hidden', 'dormant'].flatMap(key => traitList(modifiers, key)),
    ),
  ];
}

/** A horse's active, revealed traits (positive ∪ negative): the only ones a foal can be born with active. */
function collectActiveTraits(modifiers) {
  return [...new Set([...traitList(modifiers, 'positive'), ...traitList(modifiers, 'negative')])];
}

/** Error code thrown when the guarded pregnancy claim matches no row. */
export const pregnancyNotClaimable = 'pregnancyNotClaimable';

/**
 * Materialise a foal from a mare's pregnancy state.
 *
 * Reads the dam's `inFoalSinceDate` / `pregnancySireId` /
 * `pregnancyFeedingsByTier`, generates the foal exactly as the legacy
 * `createFoal` controller did, then in ONE transaction clears the dam's
 * pregnancy (guarded), inserts the foal and its foalBorn notification.
 * Callers: the foaling job. (A POST /:id/foal-now route that skipped gestation
 * was deleted by Equoria-6nl3j; tests call this service directly.)
 *
 * @param {object} params
 * @param {number} params.damId - id of the in-foal mare
 * @param {object} [params.options] - { name?, sex?, ownerId?,
 *   userId?, playerId?, healthStatus?, positiveTraitChance?,
 *   rng?, statRng?, traitRng?, conformationRng?, coatRng?, damSnapshot?,
 *   sireSnapshot?, dueBy?, now? }.
 *   When `positiveTraitChance` is omitted, pregnancy nutrition is computed from
 *   `dam.pregnancyFeedingsByTier` via `calculatePregnancyEpigeneticChances()`:
 *   the 7-day average boosts Stage 0 inheritance of parents' positive traits,
 *   and feeding all 7 gestation days grants a 0/1/2/3/4% birth stat boost.
 *   `rng` is a () => number returning [0,1); defaults to Math.random, as does `coatRng` (coat color).
 *   `damSnapshot` (and optional `sireSnapshot`) lets the foaling job skip
 *   re-reading the dam; `dueBy` limits the claim to a pregnancy that began on
 *   or before that Date.
 * @returns {Promise<object>} the created foal Horse row + applied traits
 * @throws {Error} with `code === pregnancyNotClaimable` when the mare is no
 *   longer in foal at claim time (another caller foaled her first).
 */
export async function createFoalFromPregnancy({ damId, options = {} } = {}) {
  if (!damId) {
    throw new Error('createFoalFromPregnancy: damId is required');
  }

  // The foaling job passes the row it selected as options.damSnapshot, which
  // skips the re-read. Either way the pregnancy is claimed only inside the
  // transaction below, so a stale snapshot cannot foal twice.
  let dam;
  let sireId;
  if (options.damSnapshot) {
    dam = options.damSnapshot;
    sireId = options.sireSnapshot?.id ?? dam.pregnancySireId;
    if (!sireId) {
      throw new Error(`createFoalFromPregnancy: damSnapshot for ${damId} missing pregnancySireId`);
    }
  } else {
    dam = await prisma.horse.findUnique({ where: { id: damId } });
    if (!dam) {
      throw new Error(`createFoalFromPregnancy: dam ${damId} not found`);
    }
    if (!dam.inFoalSinceDate || !dam.pregnancySireId) {
      throw new Error(`createFoalFromPregnancy: mare ${damId} is not in foal`);
    }
    sireId = dam.pregnancySireId;
  }

  // A foal is born with its mare's health and hunger (owner ruling 2026-10-23,
  // Equoria-w4ivy), and foaling reads real pregnancyFeedingsByTier (Equoria-6euf8).
  // A caller's snapshot may omit care clocks or feeding counters; hydrate only
  // missing (undefined) fields so caller-supplied snapshot values stay intact.
  if (
    dam.healthStatus === undefined ||
    dam.lastVettedDate === undefined ||
    dam.lastFedDate === undefined ||
    dam.hungerSince === undefined ||
    dam.pregnancyFeedingsByTier === undefined
  ) {
    const careRow = await prisma.horse.findUnique({
      where: { id: damId },
      select: {
        healthStatus: true,
        lastVettedDate: true,
        lastFedDate: true,
        hungerSince: true,
        pregnancyFeedingsByTier: true,
      },
    });
    if (careRow) {
      dam = {
        ...dam,
        healthStatus: dam.healthStatus === undefined ? careRow.healthStatus : dam.healthStatus,
        lastVettedDate:
          dam.lastVettedDate === undefined ? careRow.lastVettedDate : dam.lastVettedDate,
        lastFedDate: dam.lastFedDate === undefined ? careRow.lastFedDate : dam.lastFedDate,
        hungerSince: dam.hungerSince === undefined ? careRow.hungerSince : dam.hungerSince,
        pregnancyFeedingsByTier:
          dam.pregnancyFeedingsByTier === undefined
            ? careRow.pregnancyFeedingsByTier
            : dam.pregnancyFeedingsByTier,
      };
    }
  }

  const sire = options.sireSnapshot ?? (await getHorseById(sireId));
  if (!sire) {
    throw new Error(`createFoalFromPregnancy: pregnancy sire ${sireId} not found`);
  }

  // Canonical care-derived mare health (Equoria-w4ivy, Equoria-pw7cm, Equoria-26egc)
  // + real 7-day pregnancy feed coverage (Equoria-6euf8 / BF-13; BRE-07 removed
  // the stale assessFeedQualityFromMare() proxy).
  const foalingNow = options.now instanceof Date ? options.now : new Date();
  const damHealthGrade = horseHealthGrade(dam, foalingNow);
  const mareStats = {
    id: dam.id,
    name: dam.name,
    bondScore: dam.bondScore,
    healthStatus: toHealthWord(damHealthGrade),
  };
  const lineage = await gatherLineage(sireId, damId, 3);
  const inbreeding = await resolveFoalInbreeding({ sireId, damId });
  const pregnancyNutrition = calculatePregnancyEpigeneticChances(dam.pregnancyFeedingsByTier);
  const rawOverrideChance =
    options.positiveTraitChance !== undefined ? Number(options.positiveTraitChance) : Number.NaN;
  const positiveChance =
    options.positiveTraitChance !== undefined
      ? Number.isFinite(rawOverrideChance) && rawOverrideChance > 0
        ? rawOverrideChance
        : 0
      : pregnancyNutrition.positiveChance;
  const birthStatBoostPct = pregnancyNutrition.birthStatBoostPct;

  // §A inheritance: each parent's carried traits. Tests seed it (`epigeneticSeed`, `traitRng`).
  const damTraits = collectEpigeneticTraits(dam.epigeneticModifiers);
  const sireTraits = collectEpigeneticTraits(sire.epigeneticModifiers);
  // An inherited trait takes its state on the parent that passed it on (q354, q355); a
  // prenatal trait is active if either parent shows it (q98, kept by q356).
  const sireActiveTraits = collectActiveTraits(sire.epigeneticModifiers);
  const damActiveTraits = collectActiveTraits(dam.epigeneticModifiers);
  const parentActiveTraits = [...new Set([...damActiveTraits, ...sireActiveTraits])];
  // A Fair mare multiplies EVERY negative foal-trait roll by 1.25, a Bad mare by 1.5.
  const negativeRollMultiplier = negativeTraitChanceMultiplier(damHealthGrade);
  const epigeneticTraits = applyEpigeneticTraitsAtBirth({
    mare: mareStats,
    lineage: inbreeding.fragileWindowAppearances, // repeats show (BRE-04), nothing behind them (Q-DESK-819 A)
    mareHealthGrade: damHealthGrade, // the 10% Resilient roll reads her health, not her feed (q367)
    negativeRollMultiplier,
    positiveInheritanceBonus: positiveChance / 100,
    sireTraits,
    damTraits,
    parentActiveTraits,
    sireActiveTraits,
    damActiveTraits,
    sireDormantTraits: traitList(sire.epigeneticModifiers, 'dormant'),
    damDormantTraits: traitList(dam.epigeneticModifiers, 'dormant'),
    seed: options.epigeneticSeed,
    rng: typeof options.traitRng === 'function' ? options.traitRng : undefined,
  });
  const hiddenTraits = [...(epigeneticTraits.hidden || [])];
  const dormant = [...(epigeneticTraits.dormant || [])]; // revealed but switched off (q355)

  // Owner ruling 2026-12-04 (Equoria-6euf8 / BF-13): pregnancy feed boosts
  // inheriting parents' positive traits (applied in Stage 0 above) and grants
  // 0/1/2/3/4% birth stat boost when all 7 days are fed; `fragile` comes
  // strictly from inbreeding only (never missed feeds, negativeChance = 0).
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const negativeChance = 0;
  const positiveTraits = [...(epigeneticTraits.positive || [])];
  const negativeTraits = [...(epigeneticTraits.negative || [])];

  // The foal is its parents' breed; nobody chooses it (Equoria-5nwwf). A pre-ruling
  // pregnancy with a sire of another breed still foals, as the dam's (a throw strands her).
  const requestedBreedId = dam.breedId;
  if (!Number.isInteger(requestedBreedId) || requestedBreedId <= 0) {
    throw new Error(`createFoalFromPregnancy: invalid breedId ${requestedBreedId}`);
  }
  if (sire.breedId !== requestedBreedId) {
    logger.warn(`[foalingService] dam ${damId} and sire ${sireId} differ in breed`);
  }
  // Raw SQL: the Prisma DMMF may lack the JSONB column on some paths (mirrors horseRoutes.mjs).
  const breedRows = await prisma.$queryRaw`
    SELECT name, "breedGeneticProfile", "defaultTrait"
    FROM breeds
    WHERE id = ${requestedBreedId}
  `;
  const breedRecord = breedRows[0];
  if (!breedRecord?.name) {
    throw new Error(`createFoalFromPregnancy: breed ${requestedBreedId} not found`);
  }
  const breedName = breedRecord.name;
  const breedGeneticProfile = breedRecord.breedGeneticProfile ?? null;

  const sireConformation = sire.conformationScores;
  const damConformation = dam.conformationScores;
  // Equoria-84pu (31F-3 deferred integration): consume the conformation-show
  // breeding-value boost (Horse.breedingValueBoost, 0.0-0.15 per FR-41). Average
  // the sire's and dam's boosts so the combined value stays inside the FR-41
  // 0-0.15 envelope (see generateInheritedConformationScores docs for rationale).
  // Missing/non-finite parent boosts contribute 0. Only the inherited path
  // receives the boost: the breed-only fallback has no parent achievement to
  // reward, so applying a boost there would be unfounded.
  const sireBoost = Number.isFinite(sire.breedingValueBoost) ? sire.breedingValueBoost : 0;
  const damBoost = Number.isFinite(dam.breedingValueBoost) ? dam.breedingValueBoost : 0;
  const combinedBreedingValueBoost = (sireBoost + damBoost) / 2;
  const conformationRng =
    typeof options.conformationRng === 'function' ? options.conformationRng : Math.random;
  const conformationScores = applyInbreedingConformationPenalty(
    hasValidConformationScores(sireConformation) && hasValidConformationScores(damConformation)
      ? generateInheritedConformationScores(
          breedName,
          sireConformation,
          damConformation,
          combinedBreedingValueBoost,
          conformationRng,
        )
      : generateConformationScores(breedName, { random: conformationRng }),
    inbreeding.penaltyDuplicates,
  );

  const sireGaitScores = sire.gaitScores;
  const damGaitScores = dam.gaitScores;
  // Gaits: parents' gaits and the breed's gait ranges only; conformation never
  // nudges them (owner ruling 2026-10-28, q210).
  const gaitScores =
    hasValidGaitScores(sireGaitScores) && hasValidGaitScores(damGaitScores)
      ? generateInheritedGaitScores(breedName, sireGaitScores, damGaitScores)
      : generateGaitScores(breedName);

  const temperament = generateTemperament(breedName);

  // Color genetics (31E-1a / 31E-2 / 31E-3): read a parent's colorGenotype + phenotype
  // when the snapshot lacks them; a null genotype falls back to random generation.
  let damColorGenotype = dam.colorGenotype ?? null;
  let damPhenotype = dam.phenotype ?? null;
  if (damColorGenotype === null || damPhenotype === null) {
    const damColorRow = await prisma.horse.findUnique({
      where: { id: damId },
      select: { colorGenotype: true, phenotype: true },
    });
    damColorGenotype = damColorGenotype ?? damColorRow?.colorGenotype ?? null;
    damPhenotype = damPhenotype ?? damColorRow?.phenotype ?? null;
  }
  let sireColorGenotype = sire.colorGenotype ?? null;
  let sirePhenotype = sire.phenotype ?? null;
  if (sireColorGenotype === null || sirePhenotype === null) {
    const sireColorRow = await prisma.horse.findUnique({
      where: { id: sireId },
      select: { colorGenotype: true, phenotype: true },
    });
    sireColorGenotype = sireColorGenotype ?? sireColorRow?.colorGenotype ?? null;
    sirePhenotype = sirePhenotype ?? sireColorRow?.phenotype ?? null;
  }

  // When both parents have a genotype → Mendelian inheritance (31E-2).
  // Otherwise → breed-weighted random generation (31E-1a fallback).
  const colorGenotype =
    sireColorGenotype && damColorGenotype
      ? inheritColorGenotype(sireColorGenotype, damColorGenotype, breedGeneticProfile, rng)
      : generateGenotype(breedGeneticProfile, rng);

  // Phenotype: color + markings (31E-1b / 31E-3); a leopard leans to its family (Q-DESK-1252).
  const coatRng = typeof options.coatRng === 'function' ? options.coatRng : Math.random;
  const baseColor = calculateBreedPhenotype(colorGenotype, breedGeneticProfile, coatRng, {
    sire: { colorGenotype: sireColorGenotype, phenotype: sirePhenotype },
    dam: { colorGenotype: damColorGenotype, phenotype: damPhenotype },
  });
  const markingArgs = [breedGeneticProfile, baseColor.colorName, rng, colorGenotype];
  // Sex: direct callers may pass options.sex; the foaling job does not (50/50 via rng).
  const drawSex = () => (options.sex ? options.sex : rng() < 0.5 ? 'Filly' : 'Colt');
  const inheritsMarkings = Boolean(sirePhenotype && damPhenotype);
  // Equoria-9f1hr (Q-DESK-701 B): a foal whose parents have no markings rolls
  // them from the breed like a founder, under the breed's white-leg limit for
  // its sex, so its sex is drawn first. A foal that inherits markings keeps the
  // old draw order (markings, then sex), so seeded rolls are unchanged.
  const rolledSex = inheritsMarkings ? null : drawSex();
  const markings = inheritsMarkings
    ? inheritMarkings(
        sirePhenotype,
        damPhenotype,
        ...markingArgs,
        {
          // Equoria-a5x2w: the parents' W20 white is read from their genes.
          sire: sireColorGenotype,
          dam: damColorGenotype,
        },
        breedName,
      )
    : generateMarkings(...markingArgs, rolledSex, breedName, [sirePhenotype, damPhenotype]);

  const resolvedSex = rolledSex ?? drawSex();
  // Its face white follows the breed's table for its sex (Q-DESK-964 A); nothing is drawn.
  const phenotype = { ...baseColor, ...limitFaceToSex(markings, breedGeneticProfile, resolvedSex) };

  // Equoria-tl5l8: birth discipline at +5; drawn last so seeded colour/sex rolls are unchanged.
  const birthDiscipline = await resolveFoalBirthDiscipline({
    sireId,
    damId,
    foalBreed: breedRecord,
    rng,
  });

  // Equoria-fq9ob (q247) + Equoria-6euf8 (BF-13): parents' average +/-10% per
  // stat, boosted by 0/1/2/3/4% when all 7 gestation days were fed, plus lineage bonus.
  // Drawn last so seeded colour/sex/discipline rolls are unchanged; statRng is a test seam.
  const statRng = typeof options.statRng === 'function' ? options.statRng : rng;
  const birthStats = applyInbreedingStatPenalty(
    await resolveFoalBirthStats({
      sireId,
      damId,
      lineage,
      rng: statRng,
      pregnancyStatBoostPct: birthStatBoostPct,
    }),
    inbreeding.penaltyDuplicates,
  );

  const foalingDate = gameCalendarDate(foalingNow);
  const horseData = {
    // Equoria-4fnro (ruling 2026-09-14): unnamed at birth — see horseNamePolicy.
    name: options.name || dam.pendingFoalName || unnamedHorseName,
    age: 0,
    breedId: requestedBreedId,
    sireId,
    damId,
    sex: resolvedSex,
    ownerId: options.ownerId,
    playerId: options.playerId,
    ...foalBirthCare(dam, options.healthStatus),
    dateOfBirth: foalingDate.toISOString(), // born today, Eastern
    conformationScores,
    gaitScores,
    temperament,
    disciplineScores: birthDisciplineScores(birthDiscipline),
    ...birthStats,
    colorGenotype,
    phenotype,
    epigeneticModifiers: {
      positive: positiveTraits,
      negative: negativeTraits,
      hidden: hiddenTraits, // §D: hidden traits persist for later discovery
      dormant,
    },
    _epigeneticTraitsApplied: true,
  };

  // Equoria-bvddn.20 / wgw5k / kvire: guarded pregnancy claim, post-foaling cooldown
  // stamp (BF-06), foal insert, and foalBorn notification commit in one transaction.
  // Lock order: write-locks only this mare's row (never a User row).
  const { foal: newFoal, ownerId: notifUserId } = await prisma.$transaction(async tx => {
    const claim = await tx.horse.updateMany({
      where: {
        id: damId,
        inFoalSinceDate: options.dueBy ? { lte: options.dueBy } : { not: null },
        pregnancySireId: sireId,
      },
      data: {
        inFoalSinceDate: null,
        pregnancySireId: null,
        pregnancyFeedingsByTier: {},
        pendingFoalName: null,
        lastBredDate: foalingDate,
      },
    });
    if (claim.count === 0) {
      const lost = new Error(`createFoalFromPregnancy: mare ${damId} is not in foal`);
      lost.code = pregnancyNotClaimable;
      throw lost;
    }
    // The foal is the mare's owner's at birth (q253, Equoria-x1t7q): read on the row the
    // claim just locked, so a sale before the birth is seen and one after it waits.
    const mareNow = await tx.horse.findUnique({ where: { id: damId }, select: { userId: true } });
    const ownerId = options.userId || mareNow?.userId || null;
    // A mare who turned 21 in foal kept her staff until now (owner ruling 2026-10-23).
    await releaseStaffIfRetiredTx(tx, damId);
    const foal = await createHorse({ ...horseData, userId: ownerId, breederId: ownerId }, tx);
    await linkBreedingRecordToFoalTx(tx, { damId, sireId, foalId: foal.id });
    if (ownerId) {
      await createNotificationTx(tx, ownerId, 'foalBorn', foalBornPayload(foal, dam, sire));
    }
    return { foal, ownerId };
  });

  // Post-commit only: the real-time nudge and retention prune (never throws).
  if (notifUserId) {
    finalizeNotificationAfterCommit(notifUserId, 'foalBorn', foalBornPayload(newFoal, dam, sire));
  }

  logger.info(
    `[foalingService.createFoalFromPregnancy] Foaled ${newFoal.name} (id=${newFoal.id}) from dam ${damId}/sire ${sireId}`,
  );

  return {
    foal: newFoal,
    appliedTraits: { positive: positiveTraits, negative: negativeTraits },
    breedingAnalysis: {
      lineageCount: lineage.length,
      pregnancyBonus: {
        positiveChance,
        negativeChance,
        birthStatBoostPct,
        allDaysFed: pregnancyNutrition.allDaysFed,
      },
      negativeRollMultiplier,
      damHealthGrade,
      inbreeding: {
        fragileDuplicates: inbreeding.fragileDuplicates,
        penaltyDuplicates: inbreeding.penaltyDuplicates,
      },
      sire: { id: sire.id, name: sire.name },
      dam: { id: dam.id, name: dam.name },
    },
  };
}

/**
 * Foaling job — delivers every mare bred 7+ Eastern calendar days ago (owner
 * ruling 2026-10-12: bred on day D, foals on day D+7). Per-mare isolation: a
 * failure on one mare does not abort the run. Idempotent: the guarded claim in
 * `createFoalFromPregnancy` prevents duplicate foaling across overlapping runs.
 *
 * @param {object} [opts]
 * @param {Date}     [opts.now] - test seam; defaults to new Date().
 * @param {Function} [opts.rng] - test seam for the bonus rolls; defaults to
 *   Math.random. Each mare uses the same rng instance.
 * @param {Function} [opts.traitRng] - test seam for the birth trait rolls (options.traitRng).
 * @param {Function} [opts.conformationRng] - test seam for the conformation rolls (options.conformationRng).
 * @returns {Promise<{foalsBorn:number, errors:Array<{damId:number,error:string}>}>}
 */
export async function runFoalingJob({
  now = new Date(),
  rng = Math.random,
  traitRng,
  conformationRng,
} = {}) {
  // Bred before 00:00 Eastern on (today - 6) means bred on day <= today - 7.
  const cutoff = startOfGameDayIndex(gameDayIndex(now) - gestationDays + 1);
  logger.info(
    `[foalingService.runFoalingJob] Searching for mares due as of ${cutoff.toISOString()}`,
  );

  const candidates = await prisma.horse.findMany({
    where: {
      inFoalSinceDate: { lt: cutoff },
      pregnancySireId: { not: null },
    },
    select: {
      id: true,
      name: true,
      userId: true,
      breedId: true,
      bondScore: true,
      healthStatus: true,
      lastVettedDate: true,
      lastFedDate: true,
      hungerSince: true,
      conformationScores: true,
      breedingValueBoost: true, // her half of the parents' show-earned boost (Equoria-pnm9s)
      gaitScores: true,
      colorGenotype: true,
      phenotype: true,
      epigeneticModifiers: true, // the dam passes on her traits (Equoria-3ab0k)
      inFoalSinceDate: true,
      pregnancySireId: true,
      pregnancyFeedingsByTier: true,
      pendingFoalName: true,
    },
  });

  let foalsBorn = 0;
  const errors = [];

  for (const candidate of candidates) {
    const damId = candidate.id;
    const snapshot = { ...candidate };

    // Equoria-bvddn.20: createFoalFromPregnancy claims the pregnancy (guarded
    // on it still being due) and inserts the foal in one transaction. A
    // failure rolls the claim back, so the mare stays pregnant and is retried
    // next run; a parallel runner that foaled her first makes the claim match
    // nothing, which is a skip, not an error.
    try {
      await createFoalFromPregnancy({
        damId,
        options: {
          damSnapshot: snapshot,
          dueBy: cutoff,
          now,
          rng,
          traitRng,
          conformationRng,
          name: snapshot.pendingFoalName ?? undefined,
        },
      });
      foalsBorn += 1;
    } catch (err) {
      if (err.code === pregnancyNotClaimable) {
        logger.info(`[foalingService.runFoalingJob] Dam ${damId} already foaled; skipping`);
        continue;
      }
      logger.error(
        `[foalingService.runFoalingJob] Foal creation failed for dam ${damId}: ${err.message}`,
      );
      errors.push({ damId, error: err.message });
    }
  }

  logger.info(
    `[foalingService.runFoalingJob] Completed: ${foalsBorn} foal(s) born, ${errors.length} error(s)`,
  );
  return { foalsBorn, errors };
}
