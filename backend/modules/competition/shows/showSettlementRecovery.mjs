/**
 * Finding the ridden shows that settled only in part (Equoria-cmw85.2).
 *
 * executeClosedShows writes a show 'completed' BEFORE it pays its entries
 * (Equoria-koodu claim-then-process, so a retry can never double-pay) and
 * discards Show.stagedOrdering only after every placement has settled. A show
 * that is 'completed' and still holds its stagedOrdering is therefore the
 * record of placements that were never paid: an entry's transaction failed and
 * rolled back, or the process died mid-payout. Each entry settles in ONE
 * transaction that creates its competitionResult first, so "this horse has a
 * result row for the show" means "this entry is fully settled", and re-driving
 * a show means settling only the staged placements that have no result row.
 *
 * The scan is raw SQL from before this file compared stagedOrdering with Prisma.DbNull, as
 * holdsPayout and recordFailedSettlementAttempt now do. That is safe with the `Prisma` that
 * prismaClient.mjs exports: it belongs to the client in use (Equoria-27xvj, see clearStagedOrdering).
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  calculateParadePrize,
  calculatePlacedPrize,
  paidPlaceCount,
  paysWholePot,
} from '../rules/competitionRewards.mjs';
import { runFactsOf, runOwnerOrEntrant } from '../rules/runOwner.mjs';
import { stagedRankingProblem } from '../rules/stagedRanking.mjs';
import { burnUnwonPrizeTx } from './gamePaidPrize.mjs';
import {
  lockUserRowsTx,
  moveGameHeldFeesToPotInTx,
  settleShowFeeEscrowInTx,
} from './showEscrowTx.mjs';
import {
  lockClubRowTx,
  lockShowCreatorRowsTx,
  settleUnenteredShowPrizeInTx,
} from './clubShowService.mjs';

/**
 * How long after a show's run began its payout is left alone. A healthy payout
 * takes seconds and is still 'completed' with its staged ordering while it runs,
 * so a scan inside that window would race it for the same placements: the unique
 * result row would abort the loser before money moved, but the loser would log a
 * false failure. Matches the half-hour cadence of the nightly maintenance and
 * reaper jobs, so a half-settled show is retried the next time either runs after
 * it. It applies to a show named by id too (a concurrent executor is named the
 * same way).
 */
export const recoveryGraceMs = 30 * 60 * 1000;

/**
 * Ids of the ridden shows still holding unpaid placements.
 *
 * @param {{ now: Date, showIds: number[] | null }} params
 *   `showIds`, when given, narrows the scan to those shows (the show reaper
 *   naming released shows, or a test); null scans every show. Either way a show whose
 *   run began less than recoveryGraceMs ago is not due.
 * @returns {Promise<number[]>}
 */
export async function findPartiallySettledShowIds({ now, showIds }) {
  const named = Array.isArray(showIds) && showIds.length > 0 ? showIds : null;
  const rows = named
    ? await prisma.$queryRaw`
        SELECT "id" FROM "shows"
        WHERE "status" = 'completed' AND "showType" <> 'conformation'
          AND "stagedOrdering" IS NOT NULL AND "id" = ANY(${named})`
    : await prisma.$queryRaw`
        SELECT "id" FROM "shows"
        WHERE "status" = 'completed' AND "showType" <> 'conformation'
          AND "stagedOrdering" IS NOT NULL`;
  if (rows.length === 0) {
    return [];
  }
  // The grace period is applied through the client, not in the raw SQL: a Date bound
  // there is compared to the zone-less executedAt column in the database session's
  // zone, which skews it by the local UTC offset.
  const settled = await prisma.show.findMany({
    where: {
      id: { in: rows.map(r => r.id) },
      executedAt: { lte: new Date(now.getTime() - recoveryGraceMs) },
    },
    select: { id: true },
  });
  return settled.map(s => s.id);
}

/** Most show ids one settled read accepts: every caller passes at most one page. */
export const settledShowIdsLimit = 100;

/**
 * Which of the given shows are settled (Equoria-e31ko.2; the crest badge reads).
 *
 * A show is settled when its status is `completed` AND it holds no `stagedOrdering`.
 * A ridden show is written `completed` before any placement is paid, so `completed`
 * alone can describe a show whose placements are still being paid; staging is cleared
 * only when every placement has settled. A conformation show writes every result and
 * its status in one transaction and never stages, so for it the read equals
 * `completed`.
 *
 * Unlike findPartiallySettledShowIds, this read has no "no filter" branch: its one
 * statement always carries the id list, an empty list returns `[]` before any SQL, and
 * a member that is not an integer, or more than settledShowIdsLimit ids, throws before
 * any SQL. No call can turn it into a scan of every show.
 *
 * @param {number[]} showIds
 * @param {{ client?: object }} [options] a Prisma client; tests pass one that records statements
 * @returns {Promise<number[]>} the settled subset, in ascending id order
 */
export async function getSettledShowIds(showIds, { client = prisma } = {}) {
  if (!Array.isArray(showIds)) {
    throw new TypeError('getSettledShowIds needs an array of show ids');
  }
  const ids = [...new Set(showIds)];
  if (ids.some(id => !Number.isSafeInteger(id) || id < 1 || id > 2147483647)) {
    throw new TypeError('getSettledShowIds needs positive integer show ids');
  }
  if (ids.length > settledShowIdsLimit) {
    throw new RangeError(`getSettledShowIds takes at most ${settledShowIdsLimit} show ids`);
  }
  if (ids.length === 0) {
    return [];
  }
  const rows = await client.$queryRaw`
    SELECT "id" FROM "shows"
    WHERE "status" = 'completed' AND "stagedOrdering" IS NULL AND "id" = ANY(${ids})
    ORDER BY "id"`;
  return rows.map(row => row.id);
}

/**
 * Which staged placements still need paying, and what each is paid.
 *
 * Moved verbatim out of settleRiddenShow, with `settledHorseIds` (the horses
 * whose result row already exists) added for a re-drive; a first run passes an
 * empty set and gets exactly the amounts it always did.
 *
 * Placed shares round down; with 3+ entrants the rounding remainder goes to the
 * winner so the three shares sum to the whole prize (Equoria-w7fnz, owner ruling
 * 2026-10-19). With fewer than 3 entrants the unpaid share goes back to the
 * creator, paid inside the 1st-place transaction: the refund is the rest of the
 * escrow after the placings still to pay, so on a re-drive that already paid
 * some placings it is computed from what is left, never from the full prize.
 * Only an escrow-funded show has escrow to refund (the same test the payout
 * uses), and a refund already paid with the winner is never paid again.
 *
 * @param {{ prize: number, prizeEscrow: number }} show
 * @param {Array<{ horseId: number, placement: number }>} stagedOrdering - the whole ordering
 * @param {Set<number>} settledHorseIds
 * @returns {{ pending: Array<{ staged: object, prize: number }>, unpaidPrizeShare: number }}
 */
export function planPlacementPayouts(show, stagedOrdering, settledHorseIds) {
  const totalPrize = Math.max(0, show.prize);
  // A Parade and a major event pay their whole pot to the horses that placed, whatever the field
  // (Q-DESK-525, Q-DESK-551, Q-DESK-1062): a short field shares it in 50:30:20 proportions and
  // nothing goes back.
  const wholePot = paysWholePot(show);
  const prizeFor = placement =>
    wholePot
      ? calculateParadePrize(totalPrize, placement, stagedOrdering.length)
      : calculatePlacedPrize(totalPrize, placement, stagedOrdering.length);

  const pending = stagedOrdering
    .filter(staged => !settledHorseIds.has(staged.horseId))
    .map(staged => ({ staged, prize: prizeFor(staged.placement) }));
  const paidSoFar = stagedOrdering
    .filter(staged => settledHorseIds.has(staged.horseId))
    .reduce((sum, staged) => sum + prizeFor(staged.placement), 0);
  const pendingTotal = pending.reduce((sum, p) => sum + p.prize, 0);
  const winnerPending = pending.some(p => p.staged.placement === 1);
  const unpaidPrizeShare =
    !wholePot &&
    stagedOrdering.length < paidPlaceCount &&
    winnerPending &&
    show.prizeEscrow >= totalPrize - paidSoFar
      ? show.prizeEscrow - pendingTotal
      : 0;
  return { pending, unpaidPrizeShare };
}

/**
 * The players one placement's payout writes: the entrant (the prize) and, when
 * the winner's payout carries the unpaid prize share, the show's creator (the
 * refund). The payout locks them FIRST, before the show and the escrow
 * account, in the entry's order (Equoria-ifnhc).
 *
 * @param {{ createdByUserId: string|null }} show
 * @param {{ userId: string, placement: number }} staged
 * @param {number} unpaidPrizeShare
 * @returns {string[]}
 */
export function payoutUserIds(show, staged, unpaidPrizeShare) {
  const refunds = staged.placement === 1 && unpaidPrizeShare > 0 && show.createdByUserId;
  return refunds ? [staged.userId, show.createdByUserId] : [staged.userId];
}

/**
 * Claim one staged placement for a recovery's payout transaction
 * (Equoria-ifnhc). Recovery has no show-level claim: an admin run and the
 * nightly run can finish the same half-settled show at once. Each recovery
 * payout locks its User rows (payoutUserIds), then the show row here, so they
 * run one at a time; the one that finds the placement's result row already
 * written (the first write of a settled payout) has nothing to pay. That is a
 * no-op, not a failure: nothing is logged, counted toward quarantine or
 * returned as an error. A first run is claimed by its open -> executing
 * update instead, so a result row before its payout stays a failure, until it
 * has stalled past the recovery grace and a recovery may be paying too (Equoria-4m2ca.6).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ id: number, createdByUserId: string|null, createdByClubId?: number|null }} show
 * @param {{ horseId: number, userId: string, placement: number }} staged
 * @param {number} unpaidPrizeShare
 * @returns {Promise<boolean>} true when the placement is still unpaid
 */
export async function claimUnsettledPlacementTx(tx, show, staged, unpaidPrizeShare) {
  await lockUserRowsTx(tx, payoutUserIds(show, staged, unpaidPrizeShare));
  if (staged.placement === 1 && unpaidPrizeShare > 0) {
    await lockClubRowTx(tx, show.createdByClubId); // Equoria-yu25a: Users, then the Club, then the show
  }
  await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR NO KEY UPDATE`;
  const settled = await tx.competitionResult.findUnique({
    where: { showIdHorseId: { showId: show.id, horseId: staged.horseId } },
    select: { id: true },
  });
  return settled === null;
}

/**
 * The ordering a half-settled show replays, or null when it cannot be trusted.
 * Same whole-ranking rule as readStagedOrdering (stagedRankingProblem,
 * Equoria-wsopa), but the roster is allowed to have shrunk (an entrant erased
 * since the run): the rule reads the original ranking as saved, the staged
 * placing of an entrant that is gone is simply skipped by the caller, and the
 * others still settle. A refused ranking is never re-scored: the caller counts
 * a failed settlement try (the third quarantines the show).
 *
 * @param {{ id?: number, stagedOrdering: unknown }} show
 * @returns {Array<{ horseId: number, userId: string, horseName: string|null, score: number, placement: number, riderId: number|null }>|null}
 */
export function readRecoverableOrdering(show) {
  const so = show.stagedOrdering;
  if (!Array.isArray(so) || so.length === 0) {
    return null;
  }
  const problem = stagedRankingProblem(so);
  if (problem) {
    logger.warn(`[showSettlementRecovery] Show ${show.id}: staged ordering refused: ${problem}`);
    return null;
  }
  return so;
}

/**
 * Set shows.stagedOrdering to SQL NULL (Equoria-c7mx0). Raw parameterized SQL
 * rather than `data: { stagedOrdering: Prisma.DbNull }` because the DbNull
 * sentinel is identity-checked by the client. Root cause (Equoria-27xvj): under
 * a single-process Jest run the sandbox reused a client cached by the host's
 * globalSetup while importing its own copy of @prisma/client, so the sentinel
 * and the client came from different runtime copies and DbNull serialized as
 * `{}`. packages/database/prismaClient.mjs now exports the namespace that
 * belongs to the cached client and
 * backend/__tests__/prismaNamespaceMatchesSharedClient.integration.test.mjs
 * pins it; this raw SQL is kept as it is, unambiguous in every runtime.
 * Id-scoped by construction. It clears whatever the show's status is: the caller has settled
 * the show. A run that may have lost the show uses finishPaidShow.
 */
export async function clearStagedOrdering(showId, client = prisma) {
  await client.$executeRaw`UPDATE "shows" SET "stagedOrdering" = NULL WHERE "id" = ${showId}`;
}

/**
 * Finish a show whose placings are all paid: burn a game-paid show's unwon prize and discard the
 * staged ordering, together. A show quarantined while its last placing was paid keeps both for the
 * owner's Run Show, which settles from them (Equoria-4m2ca.6).
 *
 * @returns {Promise<boolean>} true once the show is settled and that is committed; false when it is
 *   not this run's to finish, which the caller must not report as done (Equoria-3c98z)
 */
export async function finishPaidShow(showId) {
  return prisma.$transaction(async tx => {
    const [show] = await tx.$queryRaw`
      SELECT "status" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
    if (show?.status !== 'completed') {
      logger.warn(
        `[showSettlementRecovery] Show ${showId}: it is ${show?.status ?? 'gone'} after its last payment; this run does not finish it`,
      );
      return false;
    }
    await burnUnwonPrizeTx(tx, showId);
    await clearStagedOrdering(showId, tx);
    return true;
  });
}

/**
 * Turn a run's own claim into 'completed'. A run that stalled for two hours has lost its claim to
 * the reaper, and the show may since have been cancelled, quarantined or claimed by another run
 * (Equoria-4m2ca.6, Codex round 1). So the update asks for the claim itself, its time included:
 * when it matches nothing, the caller must settle nothing.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} showId
 * @param {Date} now - the run's clock, which its claim wrote to claimedAt
 * @returns {Promise<boolean>} false when the show is no longer this run's
 */
async function completeOwnClaimTx(tx, showId, now) {
  const completed = await tx.show.updateMany({
    where: { id: showId, status: 'executing', claimedAt: now },
    data: { status: 'completed', executedAt: now, claimedAt: null },
  });
  if (completed.count !== 1) {
    logger.warn(
      `[showSettlementRecovery] Show ${showId}: this run lost its claim while it stalled; it settles nothing`,
    );
  }
  return completed.count === 1;
}

/**
 * Whether the show is still this run's: under its claim, or completed by it.
 *
 * @param {number} showId
 * @param {Date} now - the run's clock, which its claim and its completion write
 * @returns {Promise<boolean>}
 */
export async function holdsClaim(showId, now) {
  const own = await prisma.show.count({
    where: {
      id: showId,
      OR: [
        { status: 'executing', claimedAt: now },
        { status: 'completed', executedAt: now },
      ],
    },
  });
  return own === 1;
}

/**
 * Whether a payout another run may share has anything left to do: the show is still 'completed' and
 * holds its staged ordering. Another run that paid everything discards that ordering, and the third
 * failed try quarantines the show for the owner's Run Show.
 */
export async function holdsPayout(showId) {
  const unfinished = { id: showId, status: 'completed', stagedOrdering: { not: Prisma.DbNull } };
  const held = (await prisma.show.count({ where: unfinished })) === 1;
  if (!held) {
    logger.warn(
      `[showSettlementRecovery] Show ${showId}: another run finished its payout, or it is quarantined; this run pays nothing more`,
    );
  }
  return held;
}

/**
 * Complete a claimed show nobody entered (moved verbatim from the executor). Equoria-w7fnz
 * fix round 1 (owner ruling 2026-10-19): the full prize escrow goes back to the creator, in
 * the same tx as the completion; a club show's goes back to its club's treasury
 * (Equoria-yu25a, Q-DESK-812). The claim (completeOwnClaimTx) and the live prizeEscrow read make
 * a re-run refund nothing more.
 *
 * An entrant whose horse was deleted before the run left a fee and no entry. It goes where that
 * show's fees always go, as when other entries are left: to the host or the club, else out of the
 * game (Equoria-4m2ca.6). The staged ordering is cleared in the same transaction: a completed show
 * that still holds one reads as half-settled, and an empty one can never be recovered.
 */
export async function completeUnenteredShow(show, now) {
  await prisma.$transaction(async tx => {
    // The creator's User (or the club's) row first, as in the entry (Equoria-ifnhc).
    await lockShowCreatorRowsTx(tx, show);
    if (!(await completeOwnClaimTx(tx, show.id, now))) {
      return;
    }
    await settleUnenteredShowPrizeInTx(tx, show.id);
    await settleShowFeeEscrowInTx(tx, show.id);
    await clearStagedOrdering(show.id, tx);
  });
}

/**
 * Mark a claimed show 'completed' before its entries are paid (Equoria-koodu). The entry fees of
 * a game-run Parade or a major event become its prize pot in the same transaction (Q-DESK-487,
 * Q-DESK-1062; moveGameHeldFeesToPotInTx), and the show handed back carries that pot so the
 * payout plan sees it. Any other show is returned as it was, with its event class: the plan
 * needs it to tell a major event from an old show whose host is gone (isMajorEvent).
 *
 * @param {{ id: number }} show
 * @param {Date} now
 * @returns {Promise<object|null>} the show to pay out, or null when this run lost its claim
 */
export async function completeClaimedShow(show, now) {
  return prisma.$transaction(async tx => {
    if (!(await completeOwnClaimTx(tx, show.id, now))) {
      return null;
    }
    const pot = await moveGameHeldFeesToPotInTx(tx, show.id);
    const { prestigeEventClass, ...money } = await tx.show.findUnique({
      where: { id: show.id },
      select: { prestigeEventClass: true, prize: true, prizeEscrow: true, feeEscrow: true },
    });
    return { ...show, prestigeEventClass, ...(pot > 0 ? money : {}) };
  });
}

/**
 * Owner ruling 2026-10-23 (Equoria-o1vns, q56): a show whose payout cannot be
 * finished after this many failed tries is quarantined, like a show the reaper
 * gives up on (Equoria-c7mx0.1). Same count and same column.
 */
export const maxSettlementAttempts = 3;

/**
 * Count one failed run of a show; the third quarantines it.
 *
 * A show that keeps a placing it can never pay (broken entry data) used to be
 * re-driven at every scan for ever, keeping cron red. Both writes are guarded
 * on the show still being in the status the failed run found it in, so a show
 * the owner has already run, or a concurrent run that counted (or claimed)
 * first, is never touched twice. A quarantined show keeps its staged ordering
 * and its escrow for the owner's Run Show; no scan selects it.
 *
 * `status` is 'completed' for a half-settled payout (Equoria-o1vns) and 'open'
 * for a due show whose run failed before its claim (Equoria-72jy8: a show that
 * cannot be scored, such as one with an unknown showType, threw there every
 * night and was never counted). A show the failed run had already claimed is
 * not 'open' any more, so it is left to the reaper or the payout count.
 * A 'completed' show with no staged ordering is fully paid, by another run when this
 * one failed, so it is never counted either (Equoria-4m2ca.6). One that is paid but still holds its
 * ordering cannot be told from the row alone: a payout's failed try is counted by recordFailedPayout.
 *
 * @param {number} showId
 * @param {{ status?: 'completed'|'open', client?: object }} [options] `client`, a transaction that
 *   already holds the show row
 * @returns {Promise<'quarantined'|'counted'|'skipped'>}
 */
export async function recordFailedSettlementAttempt(
  showId,
  { status = 'completed', client = prisma } = {},
) {
  const unfinished = status === 'completed' ? { stagedOrdering: { not: Prisma.DbNull } } : {};
  const fence = { id: showId, status, ...unfinished };
  const quarantined = await client.show.updateMany({
    where: { ...fence, executionAttempts: { gte: maxSettlementAttempts - 1 } },
    data: { status: 'quarantined', executionAttempts: { increment: 1 } },
  });
  if (quarantined.count === 1) {
    return 'quarantined';
  }
  const counted = await client.show.updateMany({
    where: fence,
    data: { executionAttempts: { increment: 1 } },
  });
  return counted.count === 1 ? 'counted' : 'skipped';
}

/**
 * The field a ridden show settles (Equoria-jyf8c): its staged ordering, read
 * from the row in this transaction because every settlement path (nightly,
 * recovery, the owner's quarantine tools) settles exactly that ordering and
 * clears it only after the last placing. Each horse counts for the owner it had
 * at the run, as staged then (Equoria-vc855), never its owner today, and carries the
 * run facts its ledger row keeps (Equoria-o9d15, Equoria-ay5wq). A missing
 * ordering throws (fail closed): the placing rolls back and its show is retried,
 * never settled with a made-up field.
 */
export async function settledFieldTx(tx, showId) {
  const row = await tx.show.findUnique({ where: { id: showId }, select: { stagedOrdering: true } });
  if (!Array.isArray(row?.stagedOrdering)) {
    throw new Error(`Show ${showId} has no staged ordering to weigh its Prestige field`);
  }
  return row.stagedOrdering.map(s => ({
    horseId: s.horseId,
    ownerId: runOwnerOrEntrant(s, s.userId),
    ...runFactsOf(s, s.ranAt),
    placement: s.placement ?? null,
  }));
}
