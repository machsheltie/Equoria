/**
 * The owner's tools for a quarantined show (Equoria-ehlbj, Equoria-yqi49; owner
 * rulings 2026-10-23 q29, q30, q41).
 *
 * A show is quarantined after three failed executions (the reaper, Equoria-
 * c7mx0.1), when its half-settled payout cannot be finished after three
 * nightly tries (Equoria-o1vns), or when a due show cannot even be scored for
 * its claim three times (Equoria-72jy8). Only the Owner sees it. Her tools:
 *
 *   - Diagnose (showQuarantineDiagnosis.mjs): a plain-text report she copies
 *     and hands to Claude Code or Codex.
 *   - testRunQuarantinedShow: runs the REAL settlement inside a transaction that
 *     is always rolled back, and reports what would happen: placements, prizes,
 *     entry fees, the coin count check, or the error. The result is recorded
 *     (staff action log) with the commit the server runs.
 *   - runQuarantinedShow: allowed only when the latest tool use on the show is a
 *     passed test run on the commit the server runs now, and the show is still
 *     exactly as it was tested. Settles once, in ONE transaction: the first
 *     write flips quarantined -> completed (a guarded updateMany), so a second
 *     run or a concurrent one finds nothing to claim. Coins are counted before
 *     and after; a mismatch aborts and rolls everything back. A failure leaves
 *     the show quarantined and is added to the diagnosis.
 *
 * Two kinds of quarantined show, told apart by what the show already did:
 *   - unexecuted: crashed before it paid anyone (no executedAt, no results). The
 *     staged ordering is replayed (a held Parade's recorded places whoever is gone
 *     since); with none usable it is scored fresh at test run time and staged
 *     then (the only write a test run keeps), so Run Show pays exactly the
 *     placings she saw, no new luck.
 *   - half-settled: it was 'completed' or has result rows; some placings, or
 *     none, may be paid. Only the staged placements with no result row are paid,
 *     like the nightly re-drive.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import AppError from '../../../errors/AppError.mjs';
import logger from '../../../utils/logger.mjs';
import {
  recordStaffActionTx,
  recordStaffFailure,
  takeJobBarrierSharedTx,
} from '../../staff/index.mjs';
import { systemAccountBurn, systemAccountShowEscrow } from '../../economy/index.mjs';
import {
  lockUserRowsTx,
  moveGameHeldFeesToPotInTx,
  settleShowFeeEscrowInTx,
} from './showEscrowTx.mjs';
import { lockClubRowTx, refundUnpaidPrizeShareToPayerInTx } from './clubShowService.mjs';
import { isGameHeldShow, paysFeesToPlacings } from '../rules/competitionRewards.mjs';
import { announceSettledEntry, settleEntryInTx } from './showExecutionService.mjs';
import { scoreOrdering, scoringHorseSelect, stageScoredOrdering } from './showOrdering.mjs';
import {
  clearStagedOrdering,
  planPlacementPayouts,
  readRecoverableOrdering,
} from './showSettlementRecovery.mjs';
import { readStagedOrdering } from '../services/competitionScoring.mjs';
import { announceChampionshipScenes } from '../services/championshipScene.mjs';
import { holdHorsesAndParentsTx } from '../../horses/index.mjs';
import { recordedRanking } from '../rules/stagedRanking.mjs';
import { checkConservation, countCoins } from './settlementCoinCount.mjs';
import { planDigest } from './settlementPlanDigest.mjs';
import { recordShowFailure } from './showFailureLog.mjs';
import {
  announceVanishedShare,
  payVanishedShareInTx,
  planVanishedPlacings,
  readPaidPlacings,
} from './vanishedShare.mjs';
import { deployedCommitSha } from '../../../utils/deployedCommitSha.mjs';
import { recordSettledResultTotals } from '../../../utils/monthlyTotals.mjs';

/** The one owner-only capability behind every quarantine tool. */
export const quarantineResolveCapability = 'shows.quarantine.resolve';

/** The `after.action` of the two recorded tool uses. */
export const testRunAction = 'testRun';
export const runShowAction = 'runShow';

/** A settlement of a whole field in one transaction is allowed this long. */
const settlementTimeoutMs = 120_000;

/** Thrown inside a test run's transaction so that it always rolls back. */
const rollbackTestRun = Symbol('rollbackTestRun');

function refusal(message, statusCode, code) {
  const error = new AppError(message, statusCode);
  error.code = code;
  return error;
}

export async function loadQuarantinedShow(client, showId) {
  const show = await client.show.findUnique({
    where: { id: showId },
    omit: { prestigeEventClass: false }, // what the plan knows a major event by
    include: {
      entries: { include: { horse: { select: scoringHorseSelect } } },
      competitionResults: { select: { horseId: true, placement: true } },
    },
  });
  if (!show) {
    throw refusal('Show not found', 404, 'showNotFound');
  }
  if (show.status !== 'quarantined') {
    throw refusal('This show is not quarantined', 409, 'showNotQuarantined');
  }
  show.paidPlacings = await readPaidPlacings(client, showId);
  return show;
}

/**
 * A show whose pot is its entry fees (paysFeesToPlacings: a game-run Parade, a major event)
 * holds them in feeEscrow until it pays. The plan reads the show as it will stand once the
 * settlement has moved them (moveGameHeldFeesToPotInTx), so the placings, the digest and
 * the test run all see the same pot.
 */
function withFeesAsPot(show) {
  if (!paysFeesToPlacings(show) || !(show.feeEscrow > 0)) {
    return show;
  }
  return {
    ...show,
    prize: show.prize + show.feeEscrow,
    prizeEscrow: show.prizeEscrow + show.feeEscrow,
    feeEscrow: 0,
  };
}

/**
 * What settling this show would do, from the show as read. Pure over its input. A show the game
 * holds has no host, so nothing of it is planned for one: the settlement burns what is left.
 *
 * @returns {{ kind: string, ordering: Array|null, pending: Array<{ staged: object, prize: number }>,
 *   unpaidPrizeShare: number, prizeRefund: number, feesToCreator: number }}
 */
export function planQuarantinedSettlement(liveShow) {
  const plan = planSettlement(liveShow);
  const nothingToHost = { unpaidPrizeShare: 0, prizeRefund: 0, feesToCreator: 0 };
  return isGameHeldShow(liveShow) ? { ...plan, ...nothingToHost } : plan;
}

function planSettlement(liveShow) {
  const show = withFeesAsPot(liveShow);
  const results = show.competitionResults ?? [];
  const kind = show.executedAt || results.length > 0 ? 'halfSettled' : 'unexecuted';
  const base = { kind, prizeRefund: 0, feesToCreator: show.feeEscrow };
  // Places a held Parade recorded are final before anyone is paid too: they are never scored
  // again, whoever is gone since (Q-DESK-482, Equoria-w9jq3), as in the nightly run.
  const finalOrdering =
    kind === 'halfSettled'
      ? readRecoverableOrdering(show)
      : recordedRanking(show.stagedOrdering, show.entries);
  if (kind === 'halfSettled' && !finalOrdering) {
    return { ...base, ordering: null, pending: [], unpaidPrizeShare: 0 };
  }
  if (finalOrdering) {
    // An entrant erased since the run has no entry left; its share still goes to its entrant
    // (Equoria-3s28k, Equoria-0mnse).
    const recovery = planVanishedPlacings({
      show,
      ordering: finalOrdering,
      results,
      entries: show.entries,
      paidPlacings: show.paidPlacings,
    });
    return { ...base, ordering: finalOrdering, ...recovery };
  }
  if (show.entries.length === 0) {
    // Nobody entered: the whole prize goes back to the host, like the executor.
    return {
      ...base,
      ordering: [],
      pending: [],
      unpaidPrizeShare: 0,
      prizeRefund: show.prizeEscrow,
    };
  }
  const ordering = readStagedOrdering(show, show.entries);
  return {
    ...base,
    ordering,
    ...(ordering
      ? planPlacementPayouts(show, ordering, new Set())
      : { pending: [], unpaidPrizeShare: 0 }),
  };
}

/** Every account the settlement can pay: the placings' owners and the host. */
function settlementUserIds(show, plan) {
  const userIds = new Set([...plan.pending, ...(plan.vanished ?? [])].map(p => p.staged.userId));
  if (show.createdByUserId) {
    userIds.add(show.createdByUserId);
  }
  return [...userIds].sort();
}

/**
 * Lock the horses and system accounts the settlement writes or counts, after
 * its User rows and its show claim (Equoria-mwjst.2). The horses with their
 * parents, in one pass (Equoria-qtkfo): a row that only references a horse, such
 * as a conformation result, is not held up.
 * The escrow account before the burn account, as the nightly run takes them.
 *
 * Then the riders it credits, lowest id first, as their retirement and Pay Rider
 * take them (Equoria-qtkfo); the payouts take them in placing order. After the
 * burn account, as Pay Rider does.
 */
async function lockHorseAndAccountRows(tx, plan) {
  await holdHorsesAndParentsTx(
    tx,
    plan.pending.map(p => p.staged.horseId),
  );
  for (const name of [systemAccountShowEscrow, systemAccountBurn]) {
    await tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = ${name} FOR UPDATE`;
  }
  const riderIds = plan.pending.map(p => p.staged.riderId).filter(Boolean);
  if (riderIds.length > 0) {
    await tx.$queryRaw`
      SELECT "id" FROM "riders" WHERE "id" = ANY(${riderIds}::int[]) ORDER BY "id" FOR NO KEY UPDATE`;
  }
}

const staleTestRun = () =>
  refusal('The show changed since its test run. Test run it again.', 409, 'testRunStale');

/**
 * The show as it stands now and what settling it would do; refused when its placements are
 * unreadable. `wasReadable`: they were read before, by the test run or by the first plan, so the
 * show has changed since (a horse deleted) and a new test run can settle it (Equoria-gs41g).
 */
async function loadSettlementPlan(tx, showId, { wasReadable }) {
  const live = await loadQuarantinedShow(tx, showId);
  const plan = planQuarantinedSettlement(live);
  if (!plan.ordering && wasReadable) {
    throw staleTestRun();
  }
  if (!plan.ordering) {
    throw refusal(
      'The staged placements of this show cannot be read. Use Diagnose and hand the report to Claude Code or Codex.',
      422,
      'stagedOrderingUnreadable',
    );
  }
  return { live, plan, userIds: settlementUserIds(live, plan) };
}

/**
 * The settlement both tools run, inside the caller's transaction.
 *
 * @param {object} tx
 * @param {number} showId
 * @param {{ expectedDigest?: string, wasReadable?: boolean, now: Date,
 *   statGainRng?: () => number, afterSettle?: (tx: object) => Promise<void> }} options
 *   `wasReadable`: the placements were readable before this transaction (Equoria-3syej).
 *   `afterSettle` is a test seam that runs after the payouts and before the coin count.
 */
async function settleQuarantinedInTx(
  tx,
  showId,
  { expectedDigest, wasReadable = expectedDigest !== undefined, now, statGainRng, afterSettle },
) {
  // The nightly-job barrier, shared, before any row lock (Equoria-puj1e.5.3): a
  // time-back apply, undo or hold change holding it is waited out, and waits for
  // this settlement in turn, so the show is never settled while apply moves dates.
  await takeJobBarrierSharedTx(tx);
  // The first plan only says whom to lock; a payout still in flight can change it (Equoria-w2fll).
  const first = await loadSettlementPlan(tx, showId, { wasReadable });
  // Lock order (Equoria-mwjst.2): after the barrier, the User rows it pays, ascending, FIRST, as
  // the entry, the ridden payout and the conformation settlement take theirs; then the show, then
  // the horses, then the system accounts, and the Monthly totals last of all (Equoria-mwjst.4).
  // FOR NO KEY UPDATE, as an UPDATE of money takes: a row that only references the player is
  // not held up. A conformation settlement takes these rows first too, so they take turns.
  await lockUserRowsTx(tx, first.userIds);
  // Equoria-yu25a: a club show's unpaid share goes back to its club; the Club row after the Users, before the show.
  await lockClubRowTx(tx, first.live.createdByClubId);
  // The plan that is settled is made under the show row lock every payout takes. A player it pays who
  // is not locked yet cannot be locked now, after the show: refused, a test run too.
  await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  const { live, plan, userIds } = await loadSettlementPlan(tx, showId, { wasReadable: true });
  const digest = await planDigest(tx, live, plan);
  if (
    (expectedDigest !== undefined && digest !== expectedDigest) ||
    userIds.some(id => !first.userIds.includes(id))
  ) {
    throw staleTestRun();
  }
  // The guard: only one run can flip quarantined -> completed.
  const claimed = await tx.show.updateMany({
    where: { id: showId, status: 'quarantined' },
    data: { status: 'completed', executedAt: live.executedAt ?? now, claimedAt: null },
  });
  if (claimed.count !== 1) {
    throw refusal('This show was already run', 409, 'showNotQuarantined');
  }
  await lockHorseAndAccountRows(tx, plan);
  // The pot the plan was made for (withFeesAsPot); with nobody to pay, the fees settle as fees below.
  if (plan.ordering.length > 0) {
    await moveGameHeldFeesToPotInTx(tx, showId);
  }
  const coinsBefore = await countCoins(tx, userIds, live);

  // Equoria-law5w: what each placing was really paid (escrow only).
  const paidByHorse = new Map();
  const settledTotals = [];
  for (const { staged, prize } of plan.pending) {
    const paid = await settleEntryInTx(tx, live, staged, {
      prize,
      unpaidPrizeShare: plan.unpaidPrizeShare,
      now,
      statGainRng,
      deferTotalsTo: settledTotals,
    });
    paidByHorse.set(staged.horseId, paid);
  }
  // Equoria-3s28k (Codex r23): a vanished placing's share is paid like any other, so the preview,
  // the audit record and the response report it with the coins it really got. A free show's place
  // that was settled before its horse went has no ledger row to say so, so it is planned again: it
  // gets nothing now and is not reported (Equoria-gs41g).
  const vanishedPaid = [];
  for (const { staged, prize } of plan.vanished ?? []) {
    const share = plan.unpaidPrizeShare;
    const paid = await payVanishedShareInTx(tx, live, staged, prize, share);
    if (staged.wonNow || (staged.placement === 1 && share > 0)) {
      vanishedPaid.push({ staged, paid });
    }
  }
  if (plan.prizeRefund > 0) {
    await refundUnpaidPrizeShareToPayerInTx(tx, live, plan.prizeRefund);
  }
  await settleShowFeeEscrowInTx(tx, showId);
  // The Monthly totals of every placing at once, after the coins, owners then horses in ascending
  // id order, as the conformation settlement writes its own (Equoria-mwjst.4). Written placing by
  // placing, two owners' rows were taken crosswise to that settlement's.
  await recordSettledResultTotals(tx, settledTotals, now);
  await clearStagedOrdering(showId, tx);
  if (afterSettle) {
    await afterSettle(tx);
  }

  const conservation = checkConservation(coinsBefore, await countCoins(tx, userIds, live));
  if (!conservation.balanced) {
    const error = new Error(
      `Money count mismatch: ${conservation.coinsIn.toLocaleString('en-US')} EQ left escrow (${conservation.showEscrowOut.toLocaleString('en-US')} EQ from this show) but ${conservation.coinsOut.toLocaleString('en-US')} EQ reached players or the burn account`,
    );
    error.code = 'conservationMismatch';
    throw error;
  }
  // Every placing settled, what it was really paid: the ordinary ones, then the vanished ones.
  const placings = [
    ...plan.pending.map(({ staged }) => ({ staged, paid: paidByHorse.get(staged.horseId) ?? 0 })),
    ...vanishedPaid,
  ];
  return { live, plan, digest, paidByHorse, vanishedPaid, placings, conservation };
}

/** What a settlement did, in the shape the owner's page shows. */
async function describeSettlement({ live, plan, placings, conservation }, client) {
  const owners = await client.user.findMany({
    where: { id: { in: [...new Set(placings.map(p => p.staged.userId))] } },
    select: { id: true, username: true },
  });
  const ownerNames = new Map(owners.map(u => [u.id, u.username]));
  return {
    name: live.name,
    kind: plan.kind,
    attempts: live.executionAttempts,
    entryCount: live.entries.length,
    placements: placings.map(({ staged, paid }) => ({
      placement: staged.placement,
      horseId: staged.horseId,
      horseName: staged.horseName,
      ownerName: ownerNames.get(staged.userId) ?? null,
      score: staged.score,
      prize: paid,
    })),
    prizeToPlacings: placings.reduce((sum, p) => sum + p.paid, 0),
    unpaidPrizeShareToHost: plan.unpaidPrizeShare + plan.prizeRefund,
    entryFeesToHost: plan.feesToCreator,
    hasHost: Boolean(live.createdByUserId || live.createdByClubId),
    coinsBurned: conservation.coinsBurned,
    coinsIn: conservation.coinsIn,
    coinsOut: conservation.coinsOut,
  };
}

/** Record a failed tool use: in the staff action log, and in the show's failures. */
async function recordToolFailure(showId, actor, action, error) {
  const commitSha = deployedCommitSha();
  await recordShowFailure(showId, { source: action, error });
  await recordStaffFailure({
    actorId: actor.id,
    actorRole: actor.role,
    capability: quarantineResolveCapability,
    targetType: 'show',
    targetId: String(showId),
    after: { action, commitSha },
    error: error.message,
  }).catch(logError =>
    logger.error(`[showQuarantineResolution] Could not record the failure: ${logError.message}`),
  );
}

/**
 * Stage a fresh scoring for an unexecuted show with no usable ordering, so the
 * test run and Run Show settle the same placings. Guarded on 'quarantined'. This is
 * the run of such a show, so its horses' owners are read here (Equoria-vc855).
 *
 * @returns {Promise<{ stagedNow: boolean, wasReadable: boolean }>} `wasReadable`: there is a
 *   ranking to settle by, found or just saved. A half-settled show's may be unreadable.
 */
async function stageOrderingIfMissing(showId, { scoreRng, now }) {
  const show = await loadQuarantinedShow(prisma, showId);
  const plan = planQuarantinedSettlement(show);
  if (plan.kind !== 'unexecuted' || plan.ordering) {
    return { stagedNow: false, wasReadable: Boolean(plan.ordering) };
  }
  const ordering = await scoreOrdering(show, show.entries, scoreRng, now);
  if (!(await stageScoredOrdering(showId, ordering, { from: 'quarantined', now }))) {
    throw refusal('This show is no longer quarantined', 409, 'showNotQuarantined');
  }
  return { stagedNow: true, wasReadable: true };
}

/**
 * Test run: the real settlement, in a transaction that is always rolled back.
 *
 * @param {number} showId
 * @param {{ actor: { id: string, role: string }, now?: Date, scoreRng?: () => number,
 *   statGainRng?: () => number, afterSettle?: (tx: object) => Promise<void> }} params
 * @returns {Promise<object>} `{ passed: true, ... }` with what would happen, or
 *   `{ passed: false, error }`. Refusals (not found, not quarantined, unreadable
 *   placements) are thrown.
 */
export async function testRunQuarantinedShow(
  showId,
  { actor, now = new Date(), scoreRng, statGainRng, afterSettle },
) {
  const { stagedNow, wasReadable } = await stageOrderingIfMissing(showId, { scoreRng, now });
  const commitSha = deployedCommitSha();
  let outcome = null;
  try {
    await prisma.$transaction(
      async tx => {
        const options = { wasReadable, now, statGainRng, afterSettle };
        const settled = await settleQuarantinedInTx(tx, showId, options);
        outcome = { settled, described: await describeSettlement(settled, tx) };
        throw rollbackTestRun;
      },
      { timeout: settlementTimeoutMs, maxWait: 10_000 },
    );
  } catch (error) {
    if (error !== rollbackTestRun) {
      if (AppError.isAppError(error)) {
        throw error;
      }
      logger.error(
        `[showQuarantineResolution] Test run of show ${showId} failed: ${error.message}`,
      );
      await recordToolFailure(showId, actor, testRunAction, error);
      return { showId, passed: false, error: error.message, commitSha, stagedNow };
    }
  }
  const testedAt = new Date();
  await recordStaffActionTx(prisma, {
    actorId: actor.id,
    actorRole: actor.role,
    capability: quarantineResolveCapability,
    targetType: 'show',
    targetId: String(showId),
    after: {
      action: testRunAction,
      commitSha,
      testedAt: testedAt.toISOString(),
      digest: outcome.settled.digest,
      prizeToPlacings: outcome.described.prizeToPlacings,
      entryFeesToHost: outcome.described.entryFeesToHost,
      coinsBurned: outcome.described.coinsBurned,
    },
  });
  return {
    showId,
    passed: true,
    stagedNow,
    commitSha,
    testedAt: testedAt.toISOString(),
    ...outcome.described,
  };
}

/** The latest tool use on a show, or null. */
export function latestToolUse(showId, client = prisma) {
  return client.staffActionLog.findFirst({
    where: {
      capability: quarantineResolveCapability,
      targetType: 'show',
      targetId: String(showId),
    },
    orderBy: { id: 'desc' },
    select: { id: true, outcome: true, after: true, createdAt: true },
  });
}

/** Refuse unless the latest tool use is a passed test run on the commit running now. */
async function requireFreshTestRun(showId) {
  const last = await latestToolUse(showId);
  const after = last?.after && typeof last.after === 'object' ? last.after : {};
  if (!last || after.action !== testRunAction || last.outcome !== 'succeeded') {
    throw refusal(
      'Test run this show first; Run Show unlocks when it passes.',
      409,
      'testRunRequired',
    );
  }
  if ((after.commitSha ?? null) !== deployedCommitSha()) {
    throw refusal(
      'The game was updated since the last test run. Test run it again.',
      409,
      'testRunStale',
    );
  }
  return after.digest;
}

/**
 * Run Show: settle the quarantined show once, in one transaction.
 *
 * @param {number} showId
 * @param {{ actor: { id: string, role: string }, now?: Date, statGainRng?: () => number,
 *   afterSettle?: (tx: object) => Promise<void> }} params
 * @returns {Promise<{ showId: number, status: 'completed', settled: number }>}
 */
export async function runQuarantinedShow(
  showId,
  { actor, now = new Date(), statGainRng, afterSettle },
) {
  await loadQuarantinedShow(prisma, showId);
  const expectedDigest = await requireFreshTestRun(showId);

  let settled;
  try {
    settled = await prisma.$transaction(
      async tx => {
        const result = await settleQuarantinedInTx(tx, showId, {
          expectedDigest,
          now,
          statGainRng,
          afterSettle,
        });
        await recordStaffActionTx(tx, {
          actorId: actor.id,
          actorRole: actor.role,
          capability: quarantineResolveCapability,
          targetType: 'show',
          targetId: String(showId),
          before: {
            status: 'quarantined',
            executionAttempts: result.live.executionAttempts,
            kind: result.plan.kind,
          },
          after: {
            action: runShowAction,
            status: 'completed',
            commitSha: deployedCommitSha(),
            settledPlacements: result.placings.map(p => ({
              placement: p.staged.placement,
              horseId: p.staged.horseId,
              prize: p.paid,
            })),
            entryFeesToHost: result.plan.feesToCreator,
            coinsBurned: result.conservation.coinsBurned,
            coinsIn: result.conservation.coinsIn,
            coinsOut: result.conservation.coinsOut,
            digest: result.digest,
          },
        });
        return result;
      },
      { timeout: settlementTimeoutMs, maxWait: 10_000 },
    );
  } catch (error) {
    if (AppError.isAppError(error)) {
      throw error;
    }
    logger.error(`[showQuarantineResolution] Show ${showId} did not settle: ${error.message}`);
    await recordToolFailure(showId, actor, runShowAction, error);
    throw refusal(
      `The show did not settle and nothing was changed: ${error.message}`,
      500,
      'settlementFailed',
    );
  }

  // Committed. Caches and notifications are fail-soft, outside the transaction.
  for (const { staged } of settled.plan.pending) {
    await announceSettledEntry(settled.live, staged, settled.paidByHorse.get(staged.horseId));
  }
  for (const { staged, paid } of settled.vanishedPaid) {
    await announceVanishedShare(settled.live, staged, paid);
  }
  await announceChampionshipScenes(showId); // Equoria-km1aw
  return { showId, status: 'completed', settled: settled.placings.length };
}
