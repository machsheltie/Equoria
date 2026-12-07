/**
 * Conformation Show Service
 *
 * Handles conformation-based competitions where grooms act as handlers.
 * This is a SEPARATE competition system from performance disciplines.
 *
 * Scoring formula (65/20/8/7 per PRD-03 §3.6):
 *   finalScore = (conformationScore * 0.65)
 *              + (handlerScore * 0.20)
 *              + (horse.bondScore * 0.08)
 *              + (synergyScore * 0.07)
 *   Clamped to integer [0, 100].
 *
 * Bond note: No GroomHorseBond model exists — horse.bondScore (Int 0-100) is used directly.
 *
 * Structure (Equoria-urqic.7 file-size split): the pure, DB-free scoring +
 * reward helpers (config tables, the score formula, age-class assignment,
 * synergy, and placement→reward/title/breeding-boost resolution) live in the
 * sibling ./conformationShowScoring.mjs. This file owns the stateful paths —
 * DB-backed entry validation and the transactional show execution (with the
 * Equoria-2ksil retryable-tx wrap) — and re-exports the scoring surface so the
 * service's public API is unchanged for all consumers (controller + barrel).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { recordSettledResultTotals } from '../../../utils/monthlyTotals.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { lockUserRowTx, settleShowFeeEscrowInTx } from '../shows/showEscrowTx.mjs';
import { badHealthMessage, hasBadHealth } from '../../../utils/horseHealth.mjs';
import { checkGroomMayWork } from '../../grooms/index.mjs';
import { EntryRefusalError } from './entryEligibility.mjs';
import { recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';

import {
  conformationShowConfig,
  scoreNeutralConformationClass,
  getConformationAgeClass,
  calculateConformationShowScore,
  resolveReward,
  breedingBoostCap,
} from './conformationShowScoring.mjs';
import {
  activeGroomsForLegacyEntries,
  applyConformationRewards,
  conformationScoringHorseSelect,
  handlerSelect,
} from './conformationShowSettlement.mjs';

// Re-export the pure scoring + reward surface so existing consumers
// (conformationShowController, the competition barrel, and the test suites that
// import scoring/reward helpers directly from this service path) are unaffected
// by the split. Public-export parity per Equoria-urqic.7.
export {
  conformationShowConfig,
  showHandlingSkillScores,
  conformationAgeClasses,
  scoreNeutralConformationClass,
  isValidConformationClass,
  calculateConformationScore,
  getHandlerScore,
  getConformationAgeClass,
  calculateSynergy,
  calculateConformationShowScore,
  rewardTable,
  breedingBoostCap,
  titleThresholds,
  resolveReward,
  resolveTitle,
  applyBreedingValueBoost,
} from './conformationShowScoring.mjs';

/**
 * Error thrown when a conformation show entry has no groom at execution time
 * (Equoria-axad9.1). Entries record the groom they were entered with (owner
 * ruling 2026-10-12), which presents the horse even if its assignment ended,
 * so this is reachable only for an entry from before that column existed
 * whose horse also has no active assignment — a data-integrity anomaly. Rather than
 * silently fabricating a novice handler (which would award a real 20*0.20=4pt
 * handler component + synergy to a horse with no handler and corrupt
 * placements), we fail honest and surface the affected horses.
 */
/**
 * The groom's scoring fields as entered (Equoria-mwjst, owner ruling 2026-10-12:
 * the entry keeps its groom). Stored on ShowEntry.groomSnapshot so the entry can
 * still be scored with this groom if the groom row is later deleted (a released
 * groom hired by another player whose account is erased).
 */
export function conformationGroomSnapshot(groom) {
  return {
    id: groom.id,
    name: groom.name,
    showHandlingSkill: groom.showHandlingSkill,
    personality: groom.personality,
  };
}

/** Read a stored snapshot back; null unless it is a well-formed object. */
function groomFromSnapshot(raw) {
  const value = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  return value && typeof value.showHandlingSkill === 'string' ? value : null;
}

export class ConformationGroomMissingError extends Error {
  constructor(horseIds) {
    super(
      `Conformation show cannot be executed: ${horseIds.length} entr${horseIds.length === 1 ? 'y has' : 'ies have'} no active groom assignment (horse id(s): ${horseIds.join(', ')}). A handler is required for every entry.`,
    );
    this.name = 'ConformationGroomMissingError';
    this.statusCode = 400;
    this.horseIds = horseIds;
  }
}

// ---------------------------------------------------------------------------
// Entry validation (async — requires DB)
// ---------------------------------------------------------------------------

/**
 * Validate conformation show entry requirements — AC3, AC4.
 *
 * There is no class to choose: conformation classes are not settled yet (owner
 * ruling 2026-10-20, Equoria-mwjst), so entry takes none and scoring is
 * class-neutral.
 *
 * Rejects if:
 *  - horse is not owned by userId
 *  - groom is not on userId's staff (Equoria-ypb7d.2: `Groom.userId` is an
 *    engagement, not ownership — players never own grooms)
 *  - groom is not actively assigned to the horse (how long it has been
 *    assigned does not matter: owner ruling 2026-10-29, q272, Equoria-roa3f)
 *  - horse.age < 0 (negative age is invalid)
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
 * @returns {Promise<{valid: boolean, errors: string[], warnings: string[], assignment: Object|null, ageClass: string|null}>}
 */
export async function validateConformationEntry(horse, groom, userId, client = prisma) {
  try {
    if (!horse || !groom) {
      return {
        valid: false,
        errors: ['Horse and groom are required'],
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

    // Assign age class for the entry on the live Eastern age (Equoria-66qkj: a
    // birthday the nightly job has not recorded yet counts).
    const ageClass = ageIsInvalid ? null : getConformationAgeClass(liveHorseAgeYears(horse));

    // Conformation scores advisory (show will use default 50 if missing)
    if (!horse.conformationScores) {
      warnings.push('Horse has no conformation scores — neutral score (50) will be used');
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
 * The conformation entry rules, decided INSIDE the entry transaction
 * (Equoria-mwjst). The request's earlier reads are only a fast refusal; this is
 * the authority. Runs after the shared entry rules have locked the entrant's
 * User row and confirmed the horse is still theirs, and before any money moves.
 *
 * The groom row is locked so a release or an unpaid-fee marking cannot land
 * between this check and the entry's commit (both write the Groom row; neither
 * takes the User row, so User -> Groom here cannot deadlock with them). The
 * entry has locked the show row before this, as the settlement takes the show
 * before the grooms (Equoria-qc7cx). Every
 * rule then reads the rows as they are now: the groom still on the entrant's
 * staff, allowed to work (checkGroomMayWork: not retired, active, fee paid),
 * assigned to the horse long enough, and the horse Fair or better (not Bad) and
 * otherwise eligible (validateConformationEntry, on this transaction).
 *
 * @param {Object} tx - the entry transaction
 * @param {{ horseId: number, groomId: number, userId: string }} input
 * @returns {Promise<{ groomId: number, groomSnapshot: Object, ageClass: string|null, warnings: string[] }>}
 * @throws {EntryRefusalError}
 */
export async function checkConformationEntryInTx(tx, { horseId, groomId, userId }) {
  const locked = await tx.$queryRaw`
    SELECT "id" FROM "grooms" WHERE "id" = ${groomId} AND "userId" = ${userId} FOR UPDATE`;
  if (locked.length !== 1) {
    throw new EntryRefusalError('groomNotOnStaff');
  }
  const groom = await tx.groom.findUnique({ where: { id: groomId } });
  const work = checkGroomMayWork(groom);
  if (!work.allowed) {
    throw new EntryRefusalError('groomCannotWork', work.reason);
  }

  const horse = await tx.horse.findUnique({ where: { id: horseId } });
  if (hasBadHealth(horse)) {
    throw new EntryRefusalError(
      'conformationIneligible',
      badHealthMessage(horse.name, 'enter competitions'),
    );
  }
  const result = await validateConformationEntry(horse, groom, userId, tx);
  if (!result.valid) {
    throw new EntryRefusalError('conformationIneligible', undefined, result.errors);
  }
  return {
    groomId: groom.id,
    groomSnapshot: conformationGroomSnapshot(groom),
    ageClass: result.ageClass,
    warnings: result.warnings,
  };
}

// ---------------------------------------------------------------------------
// executeConformationShow — nightly settlement of one due show (AC1)
// ---------------------------------------------------------------------------

/**
 * Thrown when a conformation show is asked to settle before its closeDate
 * (Equoria-mwjst). Owner ruling 2026-10-05: conformation shows run exactly 7
 * days from creation and are settled by the nightly show job — never early. A
 * show with no closeDate has no due time and never settles.
 */
export class ConformationShowNotDueError extends Error {
  constructor(showId, closeDate) {
    super(
      closeDate
        ? `Conformation show ${showId} is not due for settlement until ${new Date(closeDate).toISOString()}`
        : `Conformation show ${showId} has no closing date, so it is not due for settlement`,
    );
    this.name = 'ConformationShowNotDueError';
    this.statusCode = 409;
    this.showId = showId;
  }
}

/**
 * Thrown when the show was already settled, or another settlement claimed it
 * first (Equoria-08ln idempotency). Message and 400 status are the established
 * contract; the nightly executor reads this as "another run won", not a fault.
 */
export class ConformationShowAlreadySettledError extends Error {
  constructor(showId) {
    super('Show already executed');
    this.name = 'ConformationShowAlreadySettledError';
    this.statusCode = 400;
    this.showId = showId;
  }
}

/**
 * Settle one due conformation show: score every entry against its real
 * handler, rank, award ribbons, title points, titles and breeding-value boosts,
 * write a CompetitionResult per horse (no prize money, AC4), complete the show,
 * and pay its entry-fee escrow to the creator (or burn it).
 *
 * The production caller is the nightly executor (showController
 * .executeClosedShows). The host-triggered POST /execute that used to call this
 * on any open show was removed (Equoria-mwjst).
 *
 * Exactly-once and on time — ONE transaction (Equoria-08ln + Equoria-mwjst):
 *   1. the atomic claim `open → executing`, WHERE the show is still open, is a
 *      conformation show AND its closeDate has passed. The due predicate is in
 *      the same statement as the state transition, so neither an early call
 *      nor a concurrent second settlement can get past it;
 *   2. the entries are read AFTER the claim, on the transaction, so the scored
 *      set is the final one;
 *   3. rewards, results, the completion write and the fee-escrow settlement
 *      follow on the same transaction. Any failure (e.g. a missing handler)
 *      rolls ALL of it back, claim included: the show stays open, unscored and
 *      unpaid, and the next nightly run tries again.
 *
 * @param {number} showId
 * @param {{ now?: Date }} [options] - the settlement clock (the executor's run time)
 * @returns {Promise<Array<{horseId, placement, score, ribbon, titlePoints, newTitle, breedingValueBoost}>>}
 * @throws {Error} statusCode 400 for a missing or non-conformation show
 * @throws {ConformationShowAlreadySettledError} already settled or claimed
 * @throws {ConformationShowNotDueError} closeDate has not passed
 * @throws {ConformationGroomMissingError} an entry has no groom (recorded or active)
 */
export async function executeConformationShow(showId, { now = new Date() } = {}) {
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
  if (show.status !== 'open') {
    throw new ConformationShowAlreadySettledError(showId);
  }
  if (!show.closeDate || new Date(show.closeDate) > now) {
    throw new ConformationShowNotDueError(showId, show.closeDate);
  }

  // Equoria-2ksil: a transient P2028 interactive-transaction timeout becomes a
  // retryable 503 (RetryableTransactionError); the in-transaction rejections
  // above and every genuine fault are rethrown unchanged.
  return withRetryableTxMapping(
    prisma.$transaction(
      async tx => {
        // Lock order (Equoria-mwjst.1, Codex #2; Equoria-qc7cx): the entry takes
        // the player's User row, then the show, then the Groom row, then the
        // escrow account; this settlement takes the show (its claim) before the
        // horses and the grooms, then the escrow account, and writes the Monthly
        // totals last of all (Equoria-mwjst.4). The only User row
        // this settlement writes is the creator's (the fee credit), so it is locked
        // FIRST, before the claim, the horses and the grooms. Taken last, a
        // creator entering their groom elsewhere while it presents here
        // deadlocked with this settlement. The claim below locks the show
        // row before the fee settlement takes the escrow account, and the
        // entry takes them in that order too (Equoria-ifnhc).
        await lockUserRowTx(tx, show.createdByUserId);
        const claim = await tx.show.updateMany({
          where: { id: showId, status: 'open', showType: 'conformation', closeDate: { lte: now } },
          data: { status: 'executing' },
        });
        if (claim.count === 0) {
          const current = await tx.show.findUnique({
            where: { id: showId },
            select: { status: true, closeDate: true },
          });
          if (current?.status === 'open') {
            throw new ConformationShowNotDueError(showId, current.closeDate);
          }
          throw new ConformationShowAlreadySettledError(showId);
        }

        // Equoria-cmw85.11: only the fields scoring reads, never whole horse rows.
        const entries = await tx.showEntry.findMany({
          where: { showId },
          select: {
            userId: true,
            groomSnapshot: true,
            horse: { select: conformationScoringHorseSelect },
            groom: { select: handlerSelect },
          },
          // id breaks createdAt ties, so equal scores place the same way on
          // every run (Equoria-mwjst).
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });

        // Resolve the groom (handler) for every entry. Owner ruling 2026-10-12:
        // the groom the horse was entered with presents it, even if that
        // assignment has since ended — the entry already paid for that groom.
        // The live groom row is used while it exists; if it was deleted, the
        // snapshot taken at entry stands in for it — never another groom. Only an
        // entry from before entries recorded their groom (no snapshot at all)
        // falls back to the horse's active assignment (owner ruling 2026-10-20),
        // looked up for all such entries in one query (Equoria-cmw85.11).
        // Equoria-axad9.1: never fabricate a placeholder groom — that would award
        // a real handler-score component to a horse with no handler; fail honest,
        // which rolls the claim back.
        const activeGroomByHorseId = await activeGroomsForLegacyEntries(tx, entries);
        const resolved = entries.map(entry => ({
          entry,
          horse: entry.horse,
          groom:
            entry.groom ??
            groomFromSnapshot(entry.groomSnapshot) ??
            activeGroomByHorseId.get(entry.horse.id) ??
            null,
        }));
        const missingGroomHorseIds = resolved.filter(r => r.groom === null).map(r => r.horse.id);
        if (missingGroomHorseIds.length > 0) {
          logger.error(
            `[conformationShowService] Show ${showId} has ${missingGroomHorseIds.length} entr(y/ies) with no active groom: ${missingGroomHorseIds.join(', ')}`,
          );
          throw new ConformationGroomMissingError(missingGroomHorseIds);
        }

        // Score each entry against its REAL handler. className is score-irrelevant
        // (see scoreNeutralConformationClass) and there is no per-entry class
        // column to read, so the score-neutral default satisfies class validation.
        const scored = resolved.map(({ entry, horse, groom }) => {
          const { finalScore } = calculateConformationShowScore(
            horse,
            groom,
            scoreNeutralConformationClass,
          );
          return { horse, finalScore, entrantUserId: entry.userId };
        });

        // Rank by score descending; ties keep entry creation order (already asc).
        scored.sort((a, b) => b.finalScore - a.finalScore);
        const placed = scored.map(({ horse, finalScore, entrantUserId }, i) => ({
          horse,
          finalScore,
          entrantUserId,
          placement: i + 1,
          reward: resolveReward(i + 1),
        }));

        const rewarded = await applyConformationRewards(tx, placed, {
          boostCap: breedingBoostCap,
        });

        // CompetitionResult — no prizeWon (AC4). One INSERT for the whole show
        // (Equoria-cmw85.11); the [showId, horseId] unique still refuses a
        // duplicate, rolling the whole settlement back.
        await tx.competitionResult.createMany({
          data: placed.map(({ horse, finalScore, placement, reward, entrantUserId }) => ({
            horseId: horse.id,
            showId,
            // Equoria-r9q06 (owner ruling q256): the player who entered keeps the result.
            entrantUserId,
            score: finalScore,
            placement,
            discipline: 'conformation',
            runDate: now,
            showName: show.name ?? `Show #${showId}`,
            prizeWon: null,
            statGains: { ribbon: reward.ribbon, titlePoints: reward.titlePoints },
          })),
        });

        const results = placed.map(({ horse, finalScore, placement, reward }) => {
          const after = rewarded.get(horse.id);
          return {
            horseId: horse.id,
            placement,
            score: finalScore,
            ribbon: reward.ribbon,
            titlePoints: reward.titlePoints,
            newTitle: after.newTitle,
            breedingValueBoost: after.breedingValueBoost,
          };
        });

        // Owner rulings 2026-10-28 (q160, Equoria-xlw03): each conformation show a groom
        // presents a horse in counts toward its next star level (one per entry, as a rider
        // counts one per horse ridden). Only live groom rows; a snapshot-only handler has no
        // row to grow. Ascending ids (lock order).
        const showsByGroom = new Map();
        for (const { entry } of resolved) {
          if (entry.groom?.id) {
            showsByGroom.set(entry.groom.id, (showsByGroom.get(entry.groom.id) ?? 0) + 1);
          }
        }
        for (const groomId of [...showsByGroom.keys()].sort((a, b) => a - b)) {
          await tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groomId} FOR UPDATE`;
          await recordStaffShowsTx(tx, 'groom', groomId, showsByGroom.get(groomId));
        }

        await tx.show.update({
          where: { id: showId },
          data: { status: 'completed', executedAt: now },
        });

        // Equoria-mwjst: the entry fees leave escrow for the creator (or the
        // burn account) on the SAME transaction as the results, so a show is
        // never paid out without being scored, or scored without being paid.
        await settleShowFeeEscrowInTx(tx, showId);

        // Equoria-y3nia: the Monthly boards, after the results are created (a
        // duplicate settlement is refused by the [showId, horseId] unique first)
        // and LAST, after the escrow account (Equoria-mwjst.4): a ridden payout
        // takes the escrow account and then its owner's totals. Written before
        // the fee settlement, this held an owner's totals row while it waited for
        // the escrow account a payout to that owner held: a deadlock.
        await recordSettledResultTotals(
          tx,
          placed.map(({ horse, placement, entrantUserId }) => ({
            horseId: horse.id,
            ownerId: entrantUserId, // q256/ltzro: credit the entering player
            placement,
            prize: 0,
            discipline: 'conformation',
          })),
          now,
        );

        return results;
      },
      { timeout: 30000 },
    ),
    { message: 'The server is busy executing the show, please retry in a moment.' },
  );
}

/**
 * Nightly dispatch (Equoria-mwjst): settle every due conformation show — still
 * open, closeDate passed — through executeConformationShow. Called by
 * showExecutionService.executeClosedShows, whose ridden scan excludes conformation
 * shows so they are never scored as ridden shows.
 *
 * A show another run settled first is skipped. A show that fails is logged and
 * left open (its transaction rolled back) while the rest still settle; the run
 * then throws so the failure surfaces to the executor instead of vanishing.
 *
 * @param {{ now?: Date, showIds?: number[] | null }} [options] - showIds narrows
 *   the scan exactly as executeClosedShows' test-isolation filter does.
 * @returns {Promise<number>} how many shows this run settled
 */
export async function settleDueConformationShows({ now = new Date(), showIds = null } = {}) {
  const where = { status: 'open', showType: 'conformation', closeDate: { lte: now } };
  if (Array.isArray(showIds) && showIds.length > 0) {
    where.id = { in: showIds };
  }
  const due = await prisma.show.findMany({ where, select: { id: true }, orderBy: { id: 'asc' } });

  let settled = 0;
  const failedShowIds = [];
  for (const { id } of due) {
    try {
      await executeConformationShow(id, { now });
      settled++;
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
