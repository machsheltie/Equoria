/**
 * Crash recovery refuses a saved ranking the scorer could not have written
 * (Equoria-wsopa), and each recovery path does what it already does with an
 * unreadable ranking.
 *
 * The defect: readStagedOrdering and readRecoverableOrdering checked each saved
 * row on its own, so a ranking with a horse twice, a placement twice or
 * missing, or a score that is not a whole number of 0 or more was replayed
 * into results and prizes.
 *
 * - A show nobody has been paid for (stranded 'executing', re-driven by the
 *   reaper): the broken ranking is refused and the real roster is scored
 *   afresh, exactly as a roster mismatch already was.
 * - A show already partly paid ('completed' with its ranking kept): it is never
 *   re-scored. The broken ranking is refused before anything is paid, each
 *   refusal is a failed settlement try, the third try quarantines the show, the
 *   ranking stays as saved for the owner's Diagnose, and Run Show refuses it.
 *   A whole ranking still settles even when its roster has shrunk since.
 *
 * Real DB, real controllers (createShow / enterCompetitionShow fund the
 * escrow), real executor and reaper; no mocks. A partly paid show is made the
 * way production makes one: an entrant's lifetime winnings sit at the top of
 * the Int range, so its settlement transaction overflows and rolls back.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { reapStaleExecutingShows, staleClaimThresholdMs } from '../../../services/jobs/impl/showExecutionReaper.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createFundedShowFixtures, moneyOf } from './helpers/fundedShowFixtures.mjs';

const PRIZE = 1000;
const entryFee = PRIZE / 10; // the prize is always 10x the entry fee (owner ruling 2026-10-23)
const intMax = 2147483647;

const fx = createFundedShowFixtures('TestFixture-wsopa');
const showIds = [];

afterAll(async () => {
  await releaseShowEscrow(showIds);
  await prisma.cronRunLog.deleteMany({
    where: { jobName: 'showFailure', OR: showIds.map(id => ({ summary: { path: ['showId'], equals: id } })) },
  });
  await fx.cleanup();
}, 60000);

async function buildShow(entrantCount = 3) {
  const show = await fx.buildClosedShow({ prize: PRIZE, entryFee, entrantCount });
  showIds.push(show.showId);
  return show;
}

async function run(ids) {
  try {
    await executeClosedShows({ body: { showIds: ids } }, null);
    return null;
  } catch (error) {
    return error;
  }
}

async function setEarnings(horseId, totalEarnings) {
  await prisma.horse.update({ where: { id: horseId }, data: { totalEarnings } });
}

/** Let the run that left a show half-settled be an hour old: the grace period has passed. */
async function letGracePass(showId) {
  await prisma.show.update({
    where: { id: showId },
    data: { executedAt: new Date(Date.now() - 60 * 60 * 1000) },
  });
}

async function savedRanking(showId) {
  const rows = await prisma.$queryRaw`
    SELECT "stagedOrdering" AS "ranking" FROM "shows" WHERE "id" = ${showId}`;
  return rows[0].ranking;
}

const stagedRow = (entrant, placement, score) => ({
  horseId: entrant.horse.id,
  userId: entrant.owner.id,
  horseName: entrant.horse.name,
  score,
  placement,
  riderId: null,
});

/**
 * Broken rankings for a three-horse show nobody has been paid for. The scores
 * 999/998/997 are far above what these horses can score, so a result carrying
 * one can only have come from replaying the saved ranking.
 */
const unpaidBrokenRankings = [
  ['placements 1, 2, 4', ([a, b, c]) => [stagedRow(a, 1, 999), stagedRow(b, 2, 998), stagedRow(c, 4, 997)]],
  ['the same placement twice', ([a, b, c]) => [stagedRow(a, 1, 999), stagedRow(b, 1, 998), stagedRow(c, 3, 997)]],
  ['a score of 998.5', ([a, b, c]) => [stagedRow(a, 1, 999), stagedRow(b, 2, 998.5), stagedRow(c, 3, 997)]],
  ['a score of -1', ([a, b, c]) => [stagedRow(a, 1, 999), stagedRow(b, 2, 998), stagedRow(c, 3, -1)]],
  ['the same horse twice', ([a, b]) => [stagedRow(a, 1, 999), stagedRow(a, 2, 998), stagedRow(b, 3, 997)]],
];

describe('a show nobody has been paid for: a broken saved ranking is scored afresh (Equoria-wsopa)', () => {
  it.each(unpaidBrokenRankings)(
    'refuses %s, scores the real roster and pays it exactly once',
    async (_case, breakRanking) => {
      const show = await buildShow();
      const heldBefore = await fx.heldMoney(show);
      // The crash artifact: the claim committed ('executing', claimedAt and the
      // ranking in one statement) long ago, and nothing after it.
      await prisma.show.update({
        where: { id: show.showId },
        data: {
          status: 'executing',
          claimedAt: new Date(Date.now() - staleClaimThresholdMs - 60 * 60 * 1000),
          stagedOrdering: breakRanking(show.entrants),
        },
      });

      const summary = await reapStaleExecutingShows({ showIds: [show.showId] });
      expect(summary.recoveredCount).toBe(1);
      expect(summary.failedShowIds).toEqual([]);

      const settled = await prisma.show.findUnique({ where: { id: show.showId } });
      expect(settled.status).toBe('completed');
      expect(settled.prizeEscrow).toBe(0);
      expect(settled.feeEscrow).toBe(0);
      expect(await savedRanking(show.showId)).toBeNull();

      const results = await prisma.competitionResult.findMany({ where: { showId: show.showId } });
      expect(results.map(r => r.horseId).sort()).toEqual(show.entrants.map(e => e.horse.id).sort());
      expect(results.map(r => r.placement).sort()).toEqual([1, 2, 3]);
      for (const r of results) {
        expect(Number(r.score)).toBeLessThan(900); // scored afresh, not the saved 99x
        expect(Number.isInteger(Number(r.score))).toBe(true);
      }
      expect(results.reduce((sum, r) => sum + Number(r.prizeWon), 0)).toBe(PRIZE);
      expect(await fx.heldMoney(show)).toBe(heldBefore);
    },
    90000,
  );
});

/**
 * Break the unpaid entrant's row of a partly paid show's saved ranking.
 * `paid` is a row that has already been paid.
 */
const partlyPaidBrokenRankings = [
  ['the unpaid placing names a horse already paid', (row, paid) => ({ ...row, horseId: paid.horseId })],
  ['the unpaid placing repeats a paid placement', (row, paid) => ({ ...row, placement: paid.placement })],
  ['the unpaid placing is 4th of three', row => ({ ...row, placement: 4 })],
  ['the unpaid placing has a score of n.5', row => ({ ...row, score: row.score + 0.5 })],
];

describe('a show already partly paid: a broken saved ranking is never re-scored (Equoria-wsopa)', () => {
  it.each(partlyPaidBrokenRankings)(
    'refuses a ranking where %s: nothing is paid, the ranking is kept, the third try quarantines and Run Show refuses',
    async (_case, breakRow) => {
      const show = await buildShow();
      const poisoned = show.entrants[1];
      await setEarnings(poisoned.horse.id, intMax);

      // First run: the poisoned entrant's settlement rolls back (failed try 1);
      // the other two are paid and the show keeps its ranking.
      expect(await run([show.showId])).not.toBeNull();
      const paidResults = await prisma.competitionResult.findMany({ where: { showId: show.showId } });
      expect(paidResults).toHaveLength(2);
      const original = await savedRanking(show.showId);
      const paidRow = original.find(r => r.horseId !== poisoned.horse.id);
      const broken = original.map(r => (r.horseId === poisoned.horse.id ? breakRow(r, paidRow) : r));
      await prisma.show.update({ where: { id: show.showId }, data: { stagedOrdering: broken } });

      // The cause of the first failure is fixed, so only the ranking can stop the payout.
      await setEarnings(poisoned.horse.id, 0);
      const heldBefore = await fx.heldMoney(show);
      const prizeEscrowBefore = (await prisma.show.findUnique({ where: { id: show.showId } })).prizeEscrow;

      const expectRefusedAndUntouched = async () => {
        expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(2);
        expect(await moneyOf(poisoned.owner.id)).toBe(0);
        expect(await fx.heldMoney(show)).toBe(heldBefore);
        const live = await prisma.show.findUnique({ where: { id: show.showId } });
        expect(live.prizeEscrow).toBe(prizeEscrowBefore);
        expect(await savedRanking(show.showId)).toEqual(broken); // kept as saved, never re-scored
        return live;
      };

      // Failed try 2: refused before anything is paid.
      await letGracePass(show.showId);
      const second = await run([show.showId]);
      expect(second?.message).toMatch(/staged ordering is unreadable/);
      const afterSecond = await expectRefusedAndUntouched();
      expect(afterSecond.status).toBe('completed');
      expect(afterSecond.executionAttempts).toBe(2);

      // Failed try 3 quarantines the show, ranking and escrow kept for the owner.
      await letGracePass(show.showId);
      expect((await run([show.showId]))?.message).toMatch(/staged ordering is unreadable/);
      const afterThird = await expectRefusedAndUntouched();
      expect(afterThird.status).toBe('quarantined');
      expect(afterThird.executionAttempts).toBe(3);

      // The owner's Run Show (its test run) refuses the same ranking.
      await expect(
        testRunQuarantinedShow(show.showId, { actor: { id: show.creator.id, role: 'admin' } }),
      ).rejects.toMatchObject({ code: 'stagedOrderingUnreadable', statusCode: 422 });
      await expectRefusedAndUntouched();
    },
    120000,
  );

  it('still settles a whole ranking by its original placings after an unpaid entrant was erased', async () => {
    const show = await buildShow();
    const [, waiting, erased] = show.entrants;
    await setEarnings(waiting.horse.id, intMax);
    await setEarnings(erased.horse.id, intMax);

    expect(await run([show.showId])).not.toBeNull();
    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(1);
    const original = await savedRanking(show.showId);

    // The roster shrinks: one unpaid entrant is gone. The saved ranking still
    // has three rows, placements 1..3; it must not be refused or re-scored.
    await prisma.showEntry.deleteMany({ where: { showId: show.showId, horseId: erased.horse.id } });
    await setEarnings(waiting.horse.id, 0);
    await letGracePass(show.showId);
    expect(await run([show.showId])).toBeNull();

    const results = await prisma.competitionResult.findMany({ where: { showId: show.showId } });
    expect(results.map(r => r.horseId).sort()).toEqual([show.entrants[0].horse.id, waiting.horse.id].sort());
    const savedWaiting = original.find(r => r.horseId === waiting.horse.id);
    const waitingResult = results.find(r => r.horseId === waiting.horse.id);
    expect(waitingResult.placement).toBe(savedWaiting.placement);
    expect(Number(waitingResult.score)).toBe(savedWaiting.score);
    expect(await moneyOf(waiting.owner.id)).toBe(Number(waitingResult.prizeWon));

    const settled = await prisma.show.findUnique({ where: { id: show.showId } });
    expect(settled.status).toBe('completed');
    expect(await savedRanking(show.showId)).toBeNull();
  }, 90000);
});
