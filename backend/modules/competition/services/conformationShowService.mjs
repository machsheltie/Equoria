/**
 * Conformation Show Service
 *
 * Handles conformation-based competitions where grooms act as handlers.
 * This is a SEPARATE competition system from performance disciplines.
 *
 * The score (Equoria-k1p62.9, owner rulings Q-G6 / Q-G6-FINAL / Q-DESK-463 /
 * Q-DESK-478..483): 50% overall conformation, 20% movement, 15% Presentation
 * (Show Handling 35 + Turnout 35 + Handling Readiness 20 + Items 10), 10%
 * temperament, 5% bond, the halter and lead rope on top, then the health and
 * luck percentages, rounded once. See conformationShowScoring.mjs.
 *
 * Structure: the pure score and reward helpers live in
 * ./conformationShowScoring.mjs and ../rules/conformationShowRules.mjs; the
 * inputs read at the run in ./conformationShowInputs.mjs; the settlement (claim,
 * freeze, hold or settle) in ./conformationShowRun.mjs. This file owns entry
 * validation and the nightly entry points, and re-exports the scoring surface
 * so the service's public API stays one import for its consumers.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { badHealthMessage, hasBadHealth } from '../../../utils/horseHealth.mjs';
import { checkGroomMayWork } from '../../grooms/index.mjs';
import { invalidateHorseXpCaches } from '../../horses/index.mjs';
import { finalizeStaffNews } from '../../staff/index.mjs';
import { entryRefusals, maxEntryAgeYears } from '../../../utils/competitionEntryRules.mjs';
import { conformationClassOnShowNight } from '../rules/conformationClassRules.mjs';
import { EntryRefusalError } from './entryEligibility.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';

import { conformationShowConfig } from './conformationShowScoring.mjs';
import { showHandlingFor } from './conformationShowInputs.mjs';
import { announcePlacement } from '../shows/placementNotice.mjs';
import { announceChampionshipScenes } from './championshipScene.mjs';
import {
  ConformationEntrantsChangedError,
  ConformationShowAlreadySettledError,
  ConformationShowNotDueError,
  readConformationHold,
  runConformationShowTx,
} from './conformationShowRun.mjs';

// Re-export the pure scoring + reward surface so existing consumers
// (conformationShowController, the competition barrel, and the test suites that
// import scoring/reward helpers directly from this service path) are unaffected
// by the split. Public-export parity per Equoria-urqic.7.
export {
  conformationShowConfig,
  calculateConformationScore,
  calculateConformationShowScore,
  rewardTable,
  breedingBoostCap,
  titleThresholds,
  resolveReward,
  resolveTitle,
  applyBreedingValueBoost,
} from './conformationShowScoring.mjs';
export {
  ConformationEntrantsChangedError,
  ConformationGroomMissingError,
  ConformationShowAlreadySettledError,
  ConformationShowNotDueError,
} from './conformationShowRun.mjs';

/**
 * What a conformation entry records about its groom (Equoria-mwjst, owner ruling
 * 2026-10-12: the entry keeps its groom), stored on ShowEntry.groomSnapshot: the
 * groom's id and name, so the entry is still presented by this groom if the row is
 * later deleted, and the Show Handling this groom gives this horse (0..35, owner
 * ruling Q-G6-FINAL: snapshotted at entry), with its T, B and R terms.
 *
 * @param {{ id: number, name: string }} groom
 * @param {{ points: number, temperament: number, breed: number, traits: number }} showHandling
 */
export function conformationGroomSnapshot(groom, showHandling) {
  return {
    id: groom.id,
    name: groom.name,
    showHandling: {
      points: showHandling.points,
      temperament: showHandling.temperament,
      breed: showHandling.breed,
      traits: showHandling.traits,
    },
  };
}

// ---------------------------------------------------------------------------
// Entry validation (async — requires DB)
// ---------------------------------------------------------------------------

/**
 * Validate conformation show entry requirements — AC3, AC4.
 *
 * There is no class to choose: the server puts the horse in the age class it is in on
 * the show night (conformationClassRules.mjs; owner rulings Q-DESK-880 and Q-DESK-991),
 * the class it is then judged in.
 *
 * Rejects if:
 *  - horse is not owned by userId
 *  - groom is not on userId's staff (Equoria-ypb7d.2: `Groom.userId` is an
 *    engagement, not ownership — players never own grooms)
 *  - groom is not actively assigned to the horse (how long it has been
 *    assigned does not matter: owner ruling 2026-10-29, q272, Equoria-roa3f)
 *  - horse.age < 0 (negative age is invalid)
 *  - the horse is over 20 today, as in ridden shows. One that turns 21 after it entered
 *    keeps its entry (Equoria-ywt9y.1).
 *
 * Health is not judged here. Owner rulings 2026-10-23 (Equoria-0d4wa,
 * Equoria-u0jop): the only health bar is Fair or better (displayed health not
 * Bad), the same one breeding, training and ridden shows use; the entry route
 * and checkConformationEntryInTx apply it (hasBadHealth), so the old
 * Excellent/Good requirement is gone.
 *
 * Note: No training score or discipline prerequisite — conformation is innate (AC3).
 *
 * @param {Object} horse
 * @param {Object} groom
 * @param {string} userId
 * @param {Object} [client] - Prisma client or the entry transaction
 * @param {{ closeDate?: Date|null }} [show] - the show entered; without one, `ageClass` is the
 *   class of the horse's age today
 * @returns {Promise<{valid: boolean, errors: string[], warnings: string[], assignment: Object|null, ageClass: string|null}>}
 *   `ageClass`: the class name players read; null for a horse whose age keeps it out
 */
export async function validateConformationEntry(
  horse,
  groom,
  userId,
  client = prisma,
  { closeDate = null } = {},
) {
  try {
    if (!horse || !groom) {
      return {
        valid: false,
        // One plain line for a horse with no groom (Equoria-ywt9y.2 review).
        errors: [
          horse ? `No groom is assigned to ${horse.name} yet.` : 'Horse and groom are required',
        ],
        warnings: [],
        assignment: null,
        ageClass: null,
      };
    }

    const errors = [];
    const warnings = [];

    // Ownership validated upstream by the controller via findOwnedResource
    // (conformationShowController.mjs:enterConformationShow). The horse and
    // groom passed here are always the caller's own horse and a groom on the caller's
    // own STAFF (Equoria-ypb7d.2: engagement, not ownership — this said the groom
    // "always belong to userId") — these branches were
    // dead-code defence-in-depth and were removed for CWE-639 cleanup
    // (Equoria-fspi). Tests covering 'You do not own this horse' / groom
    // strings still pass because they call validateConformationEntry directly
    // with mismatched userId, which is a unit-test contract, not a route
    // contract. If those tests need to assert disclosure resistance, they
    // should drive the route, not the service.

    // Groom assignment to horse — guard undefined IDs before querying
    let assignment = null;
    if (
      horse.id !== null &&
      horse.id !== undefined &&
      groom.id !== null &&
      groom.id !== undefined
    ) {
      assignment = await client.groomAssignment.findFirst({
        where: {
          groomId: groom.id,
          foalId: horse.id,
          userId,
          isActive: true,
        },
      });
    }

    if (!assignment) {
      errors.push('Groom must be assigned to this horse before entering conformation shows');
    }

    // Age validation — reject only invalid (< 0); Weanlings (0-<1) are allowed — AC4.
    // This checks the stored value itself: a negative stored age is bad data.
    const ageIsInvalid = (horse.age ?? 0) < conformationShowConfig.minAge;
    if (ageIsInvalid) {
      errors.push('Horse age is invalid (negative)');
    }

    // The live Eastern age (Equoria-66qkj: a birthday the nightly job has not
    // recorded yet counts).
    const now = new Date();
    const isTooOld = !ageIsInvalid && liveHorseAgeYears(horse, now) > maxEntryAgeYears;
    if (isTooOld) {
      errors.push(entryRefusals.ageTooOld.message);
    }
    const ageClass =
      ageIsInvalid || isTooOld ? null : conformationClassOnShowNight(horse, closeDate, now).name;

    // Conformation scores advisory: a horse without them is never judged on an
    // invented value; its class is held until they are restored (Q-DESK-482).
    if (!horse.conformationScores) {
      warnings.push(
        'Horse has no conformation scores — the class results will wait until they are restored',
      );
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      assignment,
      ageClass,
    };
  } catch (error) {
    logger.error(`[conformationShowService] Error validating conformation entry: ${error.message}`);
    return {
      valid: false,
      errors: ['Validation error occurred'],
      warnings: [],
      assignment: null,
      ageClass: null,
    };
  }
}

/**
 * The Conformation entry's own rules for a horse and the groom who would present it, in one
 * place for the entry transaction and for the Arena list (Equoria-r29zc): the groom may work
 * (checkGroomMayWork), the horse is Fair or better (not Bad) and is otherwise eligible
 * (validateConformationEntry). The shared entry rules and the entry window come before it.
 *
 * @param {Object} client - Prisma client or the entry transaction
 * @param {{ horse: Object, groom: Object|null, userId: string, closeDate?: Date|null }} input -
 *   `groom`: one on the player's staff; null for a horse without a groom
 * @returns {Promise<{ refusal: { code: string, message?: string, errors?: string[] }|null,
 *   result: Object|null }>} `result`: what validateConformationEntry answered, when it was asked
 */
export async function judgeConformationEntry(client, { horse, groom, userId, closeDate = null }) {
  const work = groom ? checkGroomMayWork(groom) : { allowed: true };
  if (!work.allowed) {
    return { refusal: { code: 'groomCannotWork', message: work.reason }, result: null };
  }
  if (hasBadHealth(horse)) {
    const message = badHealthMessage(horse.name, 'enter competitions');
    return { refusal: { code: 'conformationIneligible', message }, result: null };
  }
  const result = await validateConformationEntry(horse, groom, userId, client, { closeDate });
  return {
    refusal: result.valid ? null : { code: 'conformationIneligible', errors: result.errors },
    result,
  };
}

/**
 * The conformation entry rules, decided INSIDE the entry transaction
 * (Equoria-mwjst). The request's earlier reads are only a fast refusal; this is
 * the authority. Runs after the shared entry rules have locked the entrant's
 * User row and confirmed the horse is still theirs, and before any money moves.
 *
 * The groom row is locked so a release or an unpaid-fee marking cannot land
 * between this check and the entry's commit (both write the Groom row; both take
 * the User row before it, as here, so they cannot deadlock with this). The
 * entry has locked the show row before this, as the settlement takes the show
 * before the grooms (Equoria-qc7cx), and the horse row (holdEntryStaffTx), which
 * replacing a groom locks without locking the groom it replaces (Equoria-n92w8). Every
 * rule then reads the rows as they are now: the groom still on the entrant's
 * staff, and judgeConformationEntry on this transaction: the groom allowed to work
 * (not retired, active, fee paid) and assigned to the horse, and the horse Fair or
 * better (not Bad) and otherwise eligible.
 *
 * @param {Object} tx - the entry transaction
 * @param {{ horseId: number, groomId: number, userId: string, closeDate?: Date|null }} input -
 *   `closeDate`: the show's closing, which fixes the class the entry is told
 * @returns {Promise<{ groomId: number, groomSnapshot: Object, ageClass: string|null, warnings: string[] }>}
 * @throws {EntryRefusalError}
 */
export async function checkConformationEntryInTx(
  tx,
  { horseId, groomId, userId, closeDate = null },
) {
  const locked = await tx.$queryRaw`
    SELECT "id" FROM "grooms" WHERE "id" = ${groomId} AND "userId" = ${userId} FOR UPDATE`;
  if (locked.length !== 1) {
    throw new EntryRefusalError('groomNotOnStaff');
  }
  const groom = await tx.groom.findUnique({ where: { id: groomId } });
  const horse = await tx.horse.findUnique({ where: { id: horseId } });
  const { refusal, result } = await judgeConformationEntry(tx, { horse, groom, userId, closeDate });
  if (refusal) {
    throw new EntryRefusalError(refusal.code, refusal.message, refusal.errors);
  }
  // Q-G6-FINAL: the groom's Show Handling for this horse is fixed at entry, from
  // its growth items (hidden and revealed alike), drawn now if the groom has none
  // yet. Groom -> growth profile is the settlement's lock order too.
  const profile = await ensureGrowthProfileTx(tx, 'groom', groom.id);
  return {
    groomId: groom.id,
    groomSnapshot: conformationGroomSnapshot(groom, showHandlingFor(profile.items, horse)),
    ageClass: result.ageClass,
    warnings: result.warnings,
  };
}

// ---------------------------------------------------------------------------
// executeConformationShow — nightly settlement of one due show (AC1)
// ---------------------------------------------------------------------------

/** Starts a settlement may make when entries keep arriving at the close (Equoria-m1wpx). */
const maxEntrantRestarts = 5;

async function executeConformationShowRun(showId, { now = new Date(), rng = Math.random } = {}) {
  // Fast-path reads only; the claim inside the transaction is the authority.
  const show = await prisma.show.findUnique({ where: { id: showId } });
  if (!show) {
    const err = new Error('Show not found');
    err.statusCode = 400;
    throw err;
  }
  if (show.showType !== 'conformation') {
    const err = new Error('Show is not a conformation show');
    err.statusCode = 400;
    throw err;
  }
  const held = show.status === 'closed' && readConformationHold(show.stagedOrdering) !== null;
  if (show.status !== 'open' && !held) {
    throw new ConformationShowAlreadySettledError(showId);
  }
  if (!held && (!show.closeDate || new Date(show.closeDate) > now)) {
    throw new ConformationShowNotDueError(showId, show.closeDate);
  }

  // Equoria-2ksil: a transient P2028 interactive-transaction timeout becomes a
  // retryable 503 (RetryableTransactionError); every other fault is rethrown.
  // Equoria-m1wpx: a run that met an entrant it had not locked before its claim rolled back
  // whole (claim included); it starts over, now seeing that entry. Entries stop at the claim,
  // so each start sees more entrants than the last and a few starts are enough.
  let run;
  for (let attempt = 1; ; attempt++) {
    try {
      run = await withRetryableTxMapping(
        prisma.$transaction(tx => runConformationShowTx(tx, show, { now, rng }), {
          timeout: 30000,
        }),
        { message: 'The server is busy executing the show, please retry in a moment.' },
      );
      break;
    } catch (error) {
      if (!(error instanceof ConformationEntrantsChangedError) || attempt >= maxEntrantRestarts) {
        throw error;
      }
    }
  }
  await dropHorsePointsCaches(run.results);
  finalizeStaffNews(run.staffNews);
  // Equoria-cjz1j.1: the settlement has committed; a notice that fails undoes nothing.
  for (const placing of run.placings ?? []) {
    await announcePlacement(show, placing, placing.prize);
  }
  // Equoria-km1aw: the scene is for the owner on the night, who may not be the entrant.
  await announceChampionshipScenes(showId);
  return run;
}

/**
 * Equoria-k1p62.9 (Codex round-1208d): the Points status and history are cached
 * for 60s. The settlement has committed, so drop them for every horse awarded
 * Points and the owner sees the award at once. After commit, never inside the
 * transaction; fail-soft (the award stands), like the ridden-show executor.
 * Every settlement path (normal, held-then-published, nightly retry) ends here.
 */
async function dropHorsePointsCaches(results) {
  for (const { horseId, horsePoints } of results) {
    if (!(horsePoints > 0)) {
      continue;
    }
    try {
      await invalidateHorseXpCaches(horseId);
    } catch (cacheErr) {
      logger.error(
        `[conformationShowService] Failed to invalidate XP caches for horse ${horseId}: ${cacheErr.message}`,
      );
    }
  }
}

/**
 * Settle one due conformation show, or hold it (Equoria-k1p62.9): score every
 * entry from its inputs frozen at the run, rank each age class (ties re-roll luck), award
 * ribbons, title points, titles, breeding-value boosts, Horse Points and the top three
 * players' experience, write a CompetitionResult per horse with its score inputs, and
 * complete the show. The entry fees it holds go to its creator or club or, at a show the
 * game itself holds, to each class's top three as prizes (Equoria-cjz1j.1). A show
 * with a horse whose core data is broken is held instead and re-run nightly
 * (owner ruling Q-DESK-482); a held class returns no results.
 *
 * Exactly-once and on time — ONE transaction (Equoria-08ln + Equoria-mwjst):
 * the atomic claim (open and due, or held) comes first, the entries are read
 * after it, and any failure rolls all of it back, claim included.
 *
 * @param {number} showId
 * @param {{ now?: Date, rng?: () => number }} [options] - the settlement clock and the
 *   luck source (one roll per entry, then the tie re-rolls)
 * @returns {Promise<Array<{horseId, ageClass, placement, score, ribbon, titlePoints, horsePoints, newTitle, breedingValueBoost}>>}
 * @throws {Error} statusCode 400 for a missing or non-conformation show
 * @throws {ConformationShowAlreadySettledError} already settled or claimed
 * @throws {ConformationShowNotDueError} closeDate has not passed
 * @throws {ConformationGroomMissingError} an entry has no groom (recorded or active)
 */
export async function executeConformationShow(showId, options = {}) {
  const { results } = await executeConformationShowRun(showId, options);
  return results;
}

/**
 * Nightly dispatch (Equoria-mwjst): settle every due conformation show — still
 * open, closeDate passed — and re-run every held one (Q-DESK-482). Called by
 * showExecutionService.executeClosedShows, whose ridden scan excludes
 * conformation shows so they are never scored as ridden shows.
 *
 * A show another run settled first is skipped. A show that fails is logged and
 * left as it was (its transaction rolled back) while the rest still settle; the
 * run then throws so the failure surfaces to the executor instead of vanishing.
 *
 * @param {{ now?: Date, showIds?: number[] | null, rng?: () => number }} [options] -
 *   showIds narrows the scan exactly as executeClosedShows' test-isolation filter does.
 * @returns {Promise<number>} how many shows this run settled (held ones are not counted)
 */
export async function settleDueConformationShows({
  now = new Date(),
  showIds = null,
  rng = Math.random,
} = {}) {
  const where = {
    showType: 'conformation',
    OR: [{ status: 'open', closeDate: { lte: now } }, { status: 'closed' }],
  };
  if (Array.isArray(showIds) && showIds.length > 0) {
    where.id = { in: showIds };
  }
  const due = await prisma.show.findMany({ where, select: { id: true }, orderBy: { id: 'asc' } });

  let settled = 0;
  const failedShowIds = [];
  for (const { id } of due) {
    try {
      const { status } = await executeConformationShowRun(id, { now, rng });
      if (status === 'completed') {
        settled++;
      }
    } catch (error) {
      if (error instanceof ConformationShowAlreadySettledError) {
        logger.info(`[conformationShowService] Show ${id} was already settled by another run`);
        continue;
      }
      logger.error(
        `[conformationShowService] Settling conformation show ${id} failed: ${error.message}`,
      );
      failedShowIds.push(id);
    }
  }
  if (failedShowIds.length > 0) {
    throw new Error(`Conformation show settlement failed for show(s) ${failedShowIds.join(', ')}`);
  }
  return settled;
}
