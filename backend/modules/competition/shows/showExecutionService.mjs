/**
 * Show execution service — the overnight show executor (Epic BACKEND-A, BA-4).
 *
 * Equoria-q4uem.4 (WS4 S4, review M2): executeClosedShows and its private helper
 * clearStagedOrdering moved here VERBATIM from ./showController.mjs. Nothing else
 * changed: same (req, res) signature, same body, same log prefix. The barrel
 * (../index.mjs) exports it from this file; the nightly jobs
 * (services/jobs/impl/retentionMaintenance.mjs, showExecutionReaper.mjs) call it with
 * no req/res or a synthetic `{ body: { showIds } }`. (POST /api/v1/shows/execute, the
 * admin-triggered route, was retired: q158, Equoria-s6cd0.) HTTP controllers are
 * not domain capabilities (spec), which is why the executor is a service.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { grantThemeShowMaterialTx } from '../../crafting/index.mjs';
import { holdsJob } from '../../economy/index.mjs';
// Equoria-8pb6w: the two escrow-touching transactions live in a sibling module
// (extracted for deterministic testability + file-size discipline).
import { lockUserRowsTx, settleShowFeeEscrow, takeEscrowedPrizeInTx } from './showEscrowTx.mjs';
// Equoria-cjz1j.1: the coin steps and the notice the Conformation settlement shares.
import { payPlacementPrizeInTx } from './placementPrizeTx.mjs';
import { announcePlacement } from './placementNotice.mjs';
import { settleDueConformationShows } from '../services/conformationShowService.mjs';
// Equoria-yu25a: a show nobody entered returns its prize (a club show's to its club).
import { lockClubRowTx, refundUnpaidPrizeShareToPayerInTx } from './clubShowService.mjs';
import {
  claimUnsettledPlacementTx,
  completeClaimedShow,
  completeUnenteredShow,
  findPartiallySettledShowIds,
  finishPaidShow,
  payoutUserIds,
  planPlacementPayouts,
  holdsClaim,
  holdsPayout,
  readRecoverableOrdering,
  recordFailedSettlementAttempt,
  recoveryGraceMs,
  settledFieldTx,
} from './showSettlementRecovery.mjs';
// Equoria-c7mx0: scoring extracted verbatim to the shared scoring service;
// readStagedOrdering implements the 2026-07-06 staged-ordering replay contract.
import { readStagedOrdering } from '../services/competitionScoring.mjs';
// Equoria-ehlbj: shared with the owner's quarantine tools, which score through the same code.
import {
  claimReplay,
  finalEntriesAndOrdering,
  scoreOrdering,
  scoringHorseSelect,
  stageScoredOrdering,
} from './showOrdering.mjs';
// Equoria-h80q4 (Q-DESK-482): a Parade with broken core data is held, repaired or withdrawn.
import {
  findHeldParades,
  holdParadeIfBroken,
  settleHeldParade,
} from '../services/paradeShowRun.mjs';
// Equoria-oey96.4: horse XP / owner XP / stat gains — the executor's progression
// gap (it paid prize + rider XP but zero player/horse progression). Tx-aware helper
// so the awards run INSIDE the per-entry tx below without a nested transaction.
import { awardPlacementProgression } from '../services/competitionAwards.mjs';
import { announceChampionshipScenes } from '../services/championshipScene.mjs';
import { isThemeShow, placementAwardOptions } from '../rules/competitionRewards.mjs';
import { withEventClassTx } from './gamePaidPrize.mjs';
import { recordedRanking } from '../rules/stagedRanking.mjs';
import {
  buildRiddenResultRow,
  recordProgressionOnResult,
} from '../services/competitionResultRecord.mjs';
import { recordRiddenResultTotals } from '../../../utils/monthlyTotals.mjs';
import { recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';
import { finalizeStaffNews } from '../../staff/index.mjs';
import { invalidateHorseXpCaches, recordHorsePrestigeTx } from '../../horses/index.mjs';
import { recordShowFailure } from './showFailureLog.mjs';
import { planRecoveredPlacings, vanishedShareJobs } from './vanishedShare.mjs';

// ── BA-4: Overnight show execution ────────────────────────────────────────────

/**
 * Settle one staged placement — a pure REPLAY of the ordering persisted at
 * claim time (Equoria-c7mx0): identity, score and placement come from the
 * staging, the prize from the staged placement through the untouched 50/30/20
 * slots. The competitionResult.create + escrow payout + (if 1st) unpaid-share
 * refund and firstWin milestone + rider stats + progression are ONE
 * $transaction (Equoria-koodu AC): if any leg fails (deadlock, connection drop,
 * server crash), the result row rolls back with it, so a result is never
 * recorded with its money unpaid. The placement notification stays OUTSIDE
 * the tx because it is fail-soft (existing contract — it must never block show
 * execution or undo a payout).
 */
export async function settleEntryInTx(
  tx,
  show,
  staged,
  { prize, unpaidPrizeShare, now, statGainRng, deferTotalsTo = null },
) {
  const { horseId, userId, horseName, placement, riderId } = staged;

  // Lock order (Equoria-ifnhc, mwjst.3, mwjst.4): the User rows it credits, the show row (the
  // guarded decrement), the horse, the escrow account, the Monthly totals last, as the entry, the
  // conformation settlement and Run Show take theirs. Each one reversed deadlocked.
  await lockUserRowsTx(tx, payoutUserIds(show, staged, unpaidPrizeShare));
  // Equoria-yu25a: the winner's payout of a club show also returns the unpaid share to the club,
  // so the Club row is taken here, after the Users and before the show row, as the cancel takes it.
  if (staged.placement === 1 && unpaidPrizeShare > 0) {
    await lockClubRowTx(tx, show.createdByClubId);
  }

  // Equoria-law5w (owner ruling q52): a placement is paid only from the
  // show's escrow. The guarded decrement takes the whole share or nothing, so
  // a show whose prize was never escrowed (a seeded or legacy row) pays no
  // coins and its result records prizeWon 0. Only Seasonal Events may pay
  // unescrowed prizes, and they do not exist yet (Equoria-286xv).
  const paid = await takeEscrowedPrizeInTx(tx, show, prize, staged);

  // The horse now, not at its winnings update (Equoria-mwjst.3); FOR NO KEY UPDATE, as it takes.
  await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;

  // Create competition result (row shape owned by competitionResultRecord)
  await tx.competitionResult.create({
    data: buildRiddenResultRow({ show, staged, prize: paid, now }),
  });
  // Equoria-jyf8c: the result's Prestige Event Ledger row, in this transaction.
  const field = await settledFieldTx(tx, show.id);
  await recordHorsePrestigeTx(tx, { show, field, horseId, settledAt: now });
  // Equoria-m1wpx: a top-three finish counts for the entrant in the week the results come in.
  await recordWeeklyTaskProgressTx(tx, {
    userId,
    kind: 'topThreeFinish',
    showId: show.id,
    placing: placement,
    resultsAt: now,
  });

  // Equoria-4m2ca.6: what makes a theme show is its class, which a recovery's show does not carry.
  const classed = await withEventClassTx(tx, show);
  if (isThemeShow(classed)) {
    // Equoria-hmm14.2: the month's material, for the entrant. The notice reads it off `staged`.
    staged.material = await grantThemeShowMaterialTx(tx, { show, userId, horseId, placement });
  }

  await payPlacementPrizeInTx(tx, { showId: show.id, userId, horseId, placement, paid });
  if (placement === 1) {
    // Equoria-yu25a: a club show's unpaid share goes back to the club's treasury, a hosted show's to its host.
    await refundUnpaidPrizeShareToPayerInTx(tx, show, unpaidPrizeShare);
  }

  // Set firstEverWin milestone if 1st place
  if (placement === 1) {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { settings: true },
    });
    const settings = user?.settings ?? {};
    const milestones = settings.milestones ?? {};
    if (!milestones.firstWin) {
      // Finding 1 (Equoria-6p398.1): `milestones` path only.
      await updateUserSettingsPaths(tx, userId, {
        set: { milestones: { ...milestones, firstWin: now.toISOString() } },
      });
    }
  }

  // Increment rider competition stats using the staged riderId (the
  // active assignment resolved at claim time — Equoria-5bkh).
  if (riderId) {
    const rider = await tx.rider.update({
      where: { id: riderId },
      data: {
        totalCompetitions: { increment: 1 },
        ...(placement === 1 ? { totalWins: { increment: 1 } } : {}),
      },
      select: { userId: true },
    });
    // Equoria-prcv0: the rider's owner may hold the Competitor job; a rider with no owner has none.
    const competitorJob = rider.userId
      ? await holdsJob(tx, rider.userId, 'competitor', now)
      : false;
    // q160 (xlw03): a show counts toward the next star. dkqdz: its news rides on `staged`, sent post-commit.
    staged.staffNews = (await recordStaffShowsTx(tx, 'rider', riderId, 1, { competitorJob })).news;
  }

  // Equoria-oey96.4: award horse XP (ALL entrants) + owner XP & a
  // chance-gated stat gain (top-3) via tx-aware cores, INSIDE this tx — a
  // crash mid-award rolls back result+prize+XP together (AC5).
  // competitionResult.create stays the FIRST write so [showId,horseId]
  // uniqueness is the idempotency token; placement-at-END keeps lock order.
  const progression = await awardPlacementProgression(tx, {
    horseId,
    ownerId: userId,
    placementNumber: placement,
    discipline: show.discipline,
    horseName,
    showId: show.id,
    // A theme show: double Horse Points. A Parade: no stat roll (P-16a).
    ...placementAwardOptions(classed),
    ...(statGainRng ? { rng: statGainRng } : {}),
  });
  // Equoria-q4uem.10 (owner ruling R6): the result records what it awarded.
  await recordProgressionOnResult(tx, { showId: show.id, horseId }, progression);
  // Equoria-y3nia: the Monthly boards, after the result create and the coins (Equoria-mwjst.4).
  await recordRiddenResultTotals(tx, { show, staged, prize: paid, now }, deferTotalsTo);
  return paid;
}

/**
 * What follows a committed placement settlement (Equoria-ehlbj: split out of
 * settleEntry so the owner's single-transaction settlement can run it after its
 * commit). Fail-soft: neither the cache drop nor the notification may undo a payout.
 */
export async function announceSettledEntry(show, staged, prize) {
  const { horseId } = staged;
  finalizeStaffNews(staged.staffNews);

  // Equoria-7vhgr: the horse XP routes cache a horse's XP status and history
  // for 60s. The award above has committed, so drop them now and the owner sees
  // the new Horse Points at once. Fail-soft, like the notification below.
  try {
    await invalidateHorseXpCaches(horseId);
  } catch (cacheErr) {
    logger.error(
      `[showExecutionService] Failed to invalidate XP caches for horse ${horseId}: ${cacheErr.message}`,
    );
  }

  // Riders are fixed NPCs: no XP (Equoria-dea06) and no prestige from wins
  // (owner ruling 2026-10-22, Equoria-0d4wa).

  await announcePlacement(show, staged, prize);
}

/** Pay one placement. A `shared` payout that finds it paid by another run does nothing (Equoria-ifnhc). */
async function settleEntry(show, staged, options, shared) {
  const paid = await prisma.$transaction(async tx =>
    !shared || (await claimUnsettledPlacementTx(tx, show, staged, options.unpaidPrizeShare))
      ? settleEntryInTx(tx, show, staged, options)
      : null,
  );
  if (paid !== null) {
    await announceSettledEntry(show, staged, paid);
  }
}

/**
 * Pay the placings of `plan` (pending and vanished), settle the fee escrow,
 * and once nothing failed burn a game-paid show's unwon prize and discard the
 * staged ordering. Returns the errors of
 * the entries whose transaction rolled back (a placing a concurrent run paid
 * first is not one, Equoria-ifnhc).
 *
 * Equoria-wmwbr + Equoria-cmw85.1: entries settle ONE AT A TIME and each failure
 * is held, not fatal: a Promise.all fan-out filled the three-connection pool, and
 * its first rejection skipped the fee settlement with the show already
 * 'completed'. A failed entry's prize stays in escrow and the show keeps its
 * staged ordering; the next run re-drives it (Equoria-cmw85.2).
 *
 * Equoria-4m2ca.6: a payout is `shared` once another run may work on it too: every recovery, and a
 * first run that stalled past the recovery grace. A shared payout skips what another run paid, and
 * stops, uncounted, when another run finished the show or it was quarantined (holdsPayout).
 */
async function payOutPlacements(show, plan, opts) {
  const { now, statGainRng, beforePlacing, recovering = false } = opts;
  const { pending, unpaidPrizeShare } = plan;
  const failures = [];
  const isShared = () => recovering || Date.now() - now.getTime() >= recoveryGraceMs;
  // A placing whose horse is gone is paid to its entrant (Equoria-3s28k, Equoria-0mnse).
  const jobs = [
    ...pending.map(({ staged, prize }) => ({
      staged,
      run: () =>
        settleEntry(show, staged, { prize, unpaidPrizeShare, now, statGainRng }, isShared()),
    })),
    ...vanishedShareJobs(show, plan),
  ];
  for (const { staged, run } of jobs) {
    await beforePlacing?.(staged);
    if (isShared() && !(await holdsPayout(show.id))) {
      return failures;
    }
    try {
      await run();
    } catch (error) {
      logger.error(
        `[showExecutionService] Show ${show.id}: settlement of horse ${staged.horseId} (placement ${staged.placement}) failed and rolled back: ${error.message}`,
      );
      failures.push(error);
      // Equoria-yqi49: each failed try is kept for the owner's Diagnose.
      await recordShowFailure(show.id, {
        source: 'nightlyPayout',
        error,
        detail: { horseId: staged.horseId, placement: staged.placement },
      });
    }
  }

  // Equoria-si69u: the fees are the creator's whatever became of the entries
  // (Equoria-wmwbr); a no-op once the escrow has drained (Equoria-8pb6w).
  await settleShowFeeEscrow(show.id);

  // Equoria-c7mx0: only a fully settled show discards its staged ordering.
  if (failures.length === 0) {
    // Equoria-4m2ca.6: everyone is paid, so what a game-paid show still holds was won by nobody.
    if (await finishPaidShow(show.id)) {
      await announceChampionshipScenes(show.id); // Equoria-km1aw: after the commit
    }
  } else {
    // Equoria-o1vns: a run that left a placing unpaid is one failed try; the third quarantines.
    await recordFailedSettlementAttempt(show.id);
  }
  return failures;
}

/**
 * Finish a 'completed' show that still holds its staged ordering
 * (Equoria-cmw85.2): pay the staged placements with no result row. The result
 * row is the first write of an entry's own transaction, so a row means that
 * entry settled whole and the rest rolled back (or the process died), so each
 * is paid exactly once; the unique [showId, horseId] guard backstops a collision.
 * Returns `{ executed, failures }` like settleRiddenShow.
 */
async function recoverPartiallySettledShow(show, { now, statGainRng }) {
  const stagedOrdering = readRecoverableOrdering(show);
  if (!stagedOrdering) {
    await recordFailedSettlementAttempt(show.id); // Equoria-o1vns: a failed try like any other
    throw new Error(`Show ${show.id} is half-settled but its staged ordering is unreadable`);
  }
  // An entrant erased since the run (horse deleted) has no entry left; its share is still paid
  // out to its entrant (Equoria-3s28k, Equoria-0mnse).
  const plan = await planRecoveredPlacings(show, stagedOrdering);
  const { unpaid } = plan;

  const failures = await payOutPlacements(show, plan, { now, statGainRng, recovering: true });
  logger.info(
    `Recovered show ${show.name} (id=${show.id}): ${unpaid} unpaid, ${failures.length} failed`,
  );
  return { executed: unpaid > 0 && failures.length < unpaid, failures };
}

/**
 * Settle one due ridden show: claim it, replay (or score and stage) its
 * ordering, settle each entry, then settle its entry-fee escrow.
 *
 * Returns `{ executed, failures }`. `executed` is false when a concurrent
 * executor won the claim, and for a show nobody entered (counted that way
 * before too). `failures` holds the error of every entry whose settlement
 * transaction failed and rolled back (Equoria-wmwbr).
 */
async function settleRiddenShow(show, opts) {
  const { now, scoreRng } = opts;
  // Equoria-c7mx0 (2026-07-06 approved decision): determine the ordering
  // to execute BEFORE claiming. A crashed prior claim leaves its scored
  // ordering persisted on the row (the reaper's release preserves it) and
  // it is replayed VERBATIM below — recovery pays exactly the placements
  // scored at the original claim, never a re-roll. NULL/invalid staging
  // (fresh show, or a stranding predating the staging migration) scores
  // fresh; readStagedOrdering carries the JSONB shape guards. Places a held Parade recorded
  // are replayed whoever is gone since (Equoria-p23de).
  const recorded = recordedRanking(show.stagedOrdering, show.entries);
  const replayed = recorded ?? readStagedOrdering(show, show.entries);
  let scored = null;
  if (!replayed) {
    // Equoria-h80q4 (Q-DESK-482): a Parade with broken core data is never scored on an invented
    // value; it is held as it stands tonight, repaired from a saved record or withdrawn.
    if (await holdParadeIfBroken(show, { now, scoreRng })) {
      return { executed: false, failures: [] };
    }
    scored = await scoreOrdering(show, show.entries, scoreRng, now);
  }

  // Equoria-dyj3y: ATOMICALLY claim the show. The update is scoped to the still-open
  // status: a concurrent loser matches nothing and skips (no duplicate results, no double pay).
  // Equoria-c7mx0: the SAME commit persists claimedAt + the ordering its recovery replays (one
  // readStagedOrdering rejects, if an entry slipped in, until it is restaged, Equoria-fzmiy).
  // Equoria-vc855: a fresh one is saved with its horses' run facts; a replay keeps its own.
  const claim = { status: 'executing', claimedAt: now };
  const claimedOrdering = replayed
    ? await claimReplay(show.id, replayed, claim)
    : await stageScoredOrdering(show.id, scored, { from: 'open', claim, now });
  if (!claimedOrdering) {
    logger.info(
      `Skipping show ${show.id} (${show.name}) — already claimed by a concurrent executor`,
    );
    return { executed: false, failures: [] };
  }

  const ranking = { recorded: recorded !== null };
  return settleClaimedRiddenShow(show, claimedOrdering, { ...opts, ...ranking });
}

/**
 * The rest of a claimed ('executing') show's settlement, from the ordering staged by its claim.
 * A `recorded` ordering (a held Parade's, Q-DESK-482) is final: it is never scored again, and a
 * place whose horse has gone since is paid to its entrant.
 */
async function settleClaimedRiddenShow(show, claimedOrdering, opts) {
  const { now, recorded = false } = opts;
  let completed;
  try {
    completed = await completeClaim(show, claimedOrdering, opts);
  } catch (error) {
    return { executed: false, failures: await failedUnderClaim(show, now, error) };
  }
  if (!completed) {
    return { executed: false, failures: [] };
  }
  const { live, stagedOrdering } = completed;

  // From `live`: a game-run Parade's prize is its fees, which only `live` carries.
  const plan = recorded
    ? await planRecoveredPlacings(live, stagedOrdering)
    : planPlacementPayouts(live, stagedOrdering, new Set());
  const failures = await payOutPlacements(live, plan, opts);

  const failedNote = failures.length > 0 ? `, ${failures.length} failed to settle` : '';
  logger.info(
    `Executed show: ${show.name} (id=${show.id}), ${stagedOrdering.length} entries${failedNote}`,
  );
  return { executed: true, failures };
}

/**
 * Complete a claimed show from its final entries. Returns the show and the ordering to pay, or
 * null when there is nothing to pay: nobody entered, or the reaper took this run's claim while it
 * stalled (Equoria-4m2ca.6).
 */
async function completeClaim(show, claimedOrdering, opts) {
  const { now, scoreRng, beforeCompletion, recorded = false } = opts;
  const final = recorded
    ? { entries: show.entries, stagedOrdering: claimedOrdering }
    : await finalEntriesAndOrdering(show, claimedOrdering, scoreRng, now);
  if (!final) {
    return null;
  }
  const { entries, stagedOrdering } = final;
  await beforeCompletion?.();

  if (entries.length === 0 && stagedOrdering.length === 0) {
    await completeUnenteredShow(show, now);
    return null;
  }

  // Equoria-koodu: CLAIM-THEN-PROCESS. Mark the show 'completed' BEFORE paying
  // its entries, so the 'open' scan never re-runs it and cannot double-pay; the
  // @@unique([showId, horseId]) result guard backstops any bypass. stagedOrdering
  // outlives the payout phase: a show that ends with it still set is half-settled
  // and recoverPartiallySettledShow finishes it (Equoria-cmw85.2).
  const live = await completeClaimedShow(show, now);
  return live && { live, stagedOrdering };
}

/**
 * What a claimed show's error comes to, as the run's failures. While the claim is held, one
 * recorded failure; the reaper counts that try when it releases the claim, so it is never counted
 * here. Once the claim is lost the reaper has counted it, and nothing is left to report.
 */
async function failedUnderClaim(show, now, error) {
  const held = await holdsClaim(show.id, now).catch(() => true); // unreadable: never hide the error
  if (!held) {
    logger.warn(
      `[showExecutionService] Show ${show.id}: this run failed after it lost its claim; not counted: ${error.message}`,
    );
    return [];
  }
  logger.error(
    `[showExecutionService] Show ${show.id} (${show.name}) did not settle: ${error.message}`,
  );
  await recordShowFailure(show.id, { source: 'nightlyRun', error });
  return [error];
}

/**
 * Executes due shows (closeDate <= now, 'open'), and finishes half-settled ones
 * (Equoria-cmw85.2): sets 'completed' and executedAt, awards prizes and XP, sets firstEverWin. Conformation shows settle first
 * on their own scorer (titles, no prize), isolated from the ridden batch (Equoria-mwjst):
 * each batch is attempted even if the other fails, and any failure is rethrown to cron.
 * Within the ridden batch each show is attempted even if an earlier one failed
 * (Equoria-wmwbr); every failure is logged and the first is rethrown.
 *
 * Called by the nightly cron (no req/res); its admin route was retired (q158).
 *
 * Equoria-rsss0 (test-isolation): an OPTIONAL `req.body.showIds` array narrows the scan
 * to those ids (still gated on status 'open' AND closeDate <= now), so a test settles
 * only its own shows. Production callers pass no req, so the scan stays global.
 *
 * `options.statGainRng` and `options.scoreRng` (in-process callers only; the
 * HTTP route's third argument is Express's `next`, which carries no such
 * property) are handed to awardPlacementProgression as its stat-gain RNG and
 * to scoreShowEntries as its luck RNG, so a test can force the rolls. Omitted,
 * both use Math.random as before (Equoria-576c0 B3 review, B4a). `options.beforeCompletion` is a
 * test seam: it stalls a run between its claim and its completion, and `beforePlacing` one before
 * it pays each placing (Equoria-4m2ca.6).
 */
export async function executeClosedShows(req, res, options) {
  const statGainRng = typeof options?.statGainRng === 'function' ? options.statGainRng : undefined;
  const scoreRng = typeof options?.scoreRng === 'function' ? options.scoreRng : undefined;
  const { beforeCompletion, beforePlacing } = options ?? {};
  try {
    // `options.now` (in-process callers only) fixes the run clock, as the Conformation run takes it.
    const now = options?.now instanceof Date ? options.now : new Date();

    // Optional, test-only scoping filter (see fn doc). A valid array of
    // numeric ids narrows the scan; anything else (undefined, null, empty,
    // non-array, no numeric members) leaves the scan global — identical to
    // the pre-existing production behaviour.
    const rawShowIds = req?.body?.showIds;
    const scopedShowIds = Array.isArray(rawShowIds)
      ? rawShowIds.filter(id => Number.isInteger(id))
      : null;

    // Conformation first, failure held: a ridden failure below cannot strand these shows.
    const conformation = await settleDueConformationShows({ now, showIds: scopedShowIds }).then(
      executed => ({ executed }),
      error => ({ error }),
    );

    const where = { status: 'open', closeDate: { lte: now }, showType: { not: 'conformation' } };
    if (scopedShowIds && scopedShowIds.length > 0) {
      where.id = { in: scopedShowIds };
    }

    // Find all shows ready to execute
    const shows = await prisma.show.findMany({
      where,
      include: { entries: { include: { horse: { select: scoringHorseSelect } } } },
    });

    // Equoria-h80q4: Parades held for broken core data (status 'closed') are run again nightly.
    const held = await findHeldParades(scopedShowIds);

    // Equoria-cmw85.2: shows an earlier run left half-settled are finished too.
    const recoverableIds = await findPartiallySettledShowIds({ now, showIds: scopedShowIds });
    const recoverable = recoverableIds.length
      ? await prisma.show.findMany({
          where: { id: { in: recoverableIds } },
          include: { entries: { select: { horseId: true } } },
        })
      : [];

    const runOptions = { now, scoreRng, statGainRng, beforeCompletion, beforePlacing };
    let totalExecuted = conformation.executed ?? 0;
    const failures = [];
    const batch = [
      ...shows.map(show => ({ show, settle: settleRiddenShow })),
      ...recoverable.map(show => ({ show, settle: recoverPartiallySettledShow })),
      ...held.map(show => ({
        show,
        settle: (s, opts) => settleHeldParade(s, opts, settleClaimedRiddenShow),
      })),
    ];
    for (const { show, settle } of batch) {
      try {
        const outcome = await settle(show, runOptions);
        totalExecuted += outcome.executed ? 1 : 0;
        failures.push(...outcome.failures);
      } catch (error) {
        // Equoria-wmwbr: one show's failure does not hold back the rest of the batch.
        logger.error(
          `[showExecutionService] Show ${show.id} (${show.name}) did not settle: ${error.message}`,
        );
        failures.push(error);
        await recordShowFailure(show.id, { source: 'nightlyRun', error }); // Equoria-yqi49
        // Equoria-72jy8: a show still 'open' failed before its claim (it could not be scored,
        // say an unknown showType): one failed try, like an unpaid placing; the third quarantines.
        // Fail-soft like recordShowFailure: a counter write error is logged, the batch goes on,
        // and the run still rethrows this show's own error.
        await recordFailedSettlementAttempt(show.id, { status: 'open' }).catch(counterError =>
          logger.error(
            `[showExecutionService] Show ${show.id} failed try not counted: ${counterError.message}`,
          ),
        );
      }
    }

    if (conformation.error) {
      throw conformation.error; // the ridden batch ran; surface the held conformation failure
    }
    if (failures.length > 0) {
      throw failures[0]; // every failure is logged above; the run must still record as failed
    }

    const message = `Executed ${totalExecuted} show(s)`;
    logger.info(message);

    if (res) {
      return res.status(200).json({ success: true, data: { executed: totalExecuted, message } });
    }
  } catch (error) {
    logger.error('showController.executeClosedShows error:', error);
    if (res) {
      return res.status(500).json({ success: false, message: 'Execution failed' });
    }
    throw error; // cron/reaper callers: unfinished shows must record as a failure
  }
}
