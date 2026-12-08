/**
 * The monthly-totals backfill removes totals the history no longer supports
 * (Equoria-ltzro, Codex REVISE at 3c6cec40d).
 *
 * Before Equoria-ltzro the conformation settlement wrote the Monthly player
 * totals to the horse's owner on settlement day, not to the player who entered.
 * A horse entered by its seller, sold, then settled left its win, show and prize
 * on the BUYER's totals. The corrected history (competition_results.entrantUserId)
 * holds only the seller's key for that month. The defect: the backfill only set
 * the keys the history produces, so --apply credited the seller and kept the
 * buyer's stale win too, and its preview did not count the stale rows at all.
 *
 * The fix: in the rows it rebuilds (its scope, its categories), the backfill
 * deletes a total the history has no key for, in the same locked transaction as
 * the rebuild, and its preview counts those rows as pending.
 *
 * Real DB, real backfill. The stale rows are the state the old settlement wrote,
 * seeded as such; the history is a real competition result.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file runs
 * backfillLeaderboardMonthlyTotals, which takes LOCK TABLE on the
 * monthly-totals tables it rebuilds. A table-level lock beside another file
 * queues behind that file's held row lock and holds up its next write to the
 * table, which that file's row-lock barrier would count as queued.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { addXpToUserCore } from '../modules/users/services/userModelService.mjs';
import { backfillLeaderboardMonthlyTotals } from '../scripts/backfillLeaderboardMonthlyTotals.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../tests/helpers/testAuth.mjs';
import { gameMonthKey } from '../utils/gameTime.mjs';

// A past game month (Eastern), so no live settlement adds to these rows meanwhile.
const showMonth = '2026-11';
const showRunDate = new Date('2026-11-15T17:00:00Z');
const prize = 400;
const xpAward = 9;
const unrebuiltCategory = 'testFixtureUnrebuilt';

const fx = {};

/** { category: value } of a player's totals in one month. */
const playerTotals = async (playerId, month) =>
  Object.fromEntries(
    (await prisma.playerMonthlyTotal.findMany({ where: { playerId, month } })).map(r => [r.category, r.value]),
  );

const horseTotals = async (horseId, month) =>
  Object.fromEntries(
    (await prisma.horseMonthlyTotal.findMany({ where: { horseId, month } })).map(r => [r.category, r.value]),
  );

beforeAll(async () => {
  fx.seller = (await createTestUser()).user;
  fx.buyer = (await createTestUser()).user;
  fx.horse = await createTestHorse({ name: 'TestFixture-ltzroStale-horse', userId: fx.seller.id });
  const show = await createTestShow({
    name: 'TestFixture-ltzroStale-confShow',
    discipline: 'Conformation',
    showType: 'conformation',
    status: 'completed',
    runDate: showRunDate,
  });
  // The history: the seller entered and won the horse's only show of the month.
  await prisma.competitionResult.create({
    data: {
      showId: show.id,
      horseId: fx.horse.id,
      entrantUserId: fx.seller.id,
      score: 90,
      placement: 1,
      discipline: 'Conformation',
      runDate: showRunDate,
      showName: show.name,
      prizeWon: prize,
      createdAt: showRunDate,
    },
  });
  // The sale.
  await prisma.horse.update({ where: { id: fx.horse.id }, data: { userId: fx.buyer.id } });

  // What the old settlement wrote: the month's totals on the buyer (the owner on
  // settlement day), none on the seller. The horse's own totals were right.
  await prisma.playerMonthlyTotal.createMany({
    data: [
      { month: showMonth, category: 'shows', playerId: fx.buyer.id, value: 1 },
      { month: showMonth, category: 'wins', playerId: fx.buyer.id, value: 1 },
      { month: showMonth, category: 'earnings', playerId: fx.buyer.id, value: prize },
    ],
  });
  await prisma.horseMonthlyTotal.createMany({
    data: [
      { month: showMonth, category: 'shows', horseId: fx.horse.id, value: 1 },
      { month: showMonth, category: 'wins', horseId: fx.horse.id, value: 1 },
      { month: showMonth, category: 'earnings', horseId: fx.horse.id, value: prize },
      { month: showMonth, category: 'disciplineWins:Conformation', horseId: fx.horse.id, value: 1 },
      // A horse total no history backs: a first place in a discipline it never won.
      { month: showMonth, category: 'disciplineWins:Dressage', horseId: fx.horse.id, value: 1 },
    ],
  });

  // Totals the history does back, or that the backfill does not rebuild: kept.
  await prisma.$transaction(tx => addXpToUserCore(tx, fx.buyer.id, xpAward, 'TestFixture-ltzroStale award'));
  await prisma.playerMonthlyTotal.create({
    data: { month: showMonth, category: unrebuiltCategory, playerId: fx.buyer.id, value: 3 },
  });
}, 60000);

afterAll(async () => {
  await cleanupTestData();
}, 60000);

describe('backfillLeaderboardMonthlyTotals reconciles totals the history does not hold (Equoria-ltzro)', () => {
  it('a sold horse whose win the old settlement gave the buyer: preview counts the stale rows, apply moves the win to the seller', async () => {
    const userIds = [fx.seller.id, fx.buyer.id];

    const dry = await backfillLeaderboardMonthlyTotals({ userIds });
    // Players: the seller's three missing keys plus the buyer's three stale ones.
    // Horses: the one stale discipline win.
    expect(dry.pending).toEqual({ players: 6, horses: 1 });
    expect(dry.written).toEqual({ players: 0, horses: 0 });
    expect(await playerTotals(fx.buyer.id, showMonth)).toMatchObject({ shows: 1, wins: 1, earnings: prize });

    const applied = await backfillLeaderboardMonthlyTotals({ dryRun: false, userIds });
    expect(applied.pending).toEqual({ players: 6, horses: 1 });
    expect(applied.written).toEqual({ players: 6, horses: 1 });

    expect(await playerTotals(fx.seller.id, showMonth)).toEqual({ shows: 1, wins: 1, earnings: prize });
    // The buyer keeps only what the backfill does not rebuild.
    expect(await playerTotals(fx.buyer.id, showMonth)).toEqual({ [unrebuiltCategory]: 3 });
    expect(await horseTotals(fx.horse.id, showMonth)).toEqual({
      shows: 1,
      wins: 1,
      earnings: prize,
      'disciplineWins:Conformation': 1,
    });
    // The buyer's XP this month is backed by its xp_events row: untouched.
    expect((await playerTotals(fx.buyer.id, gameMonthKey())).xp).toBe(xpAward);

    // Settled: a second preview finds nothing, a second run writes nothing.
    expect((await backfillLeaderboardMonthlyTotals({ userIds })).pending).toEqual({ players: 0, horses: 0 });
    expect((await backfillLeaderboardMonthlyTotals({ dryRun: false, userIds })).written).toEqual({
      players: 0,
      horses: 0,
    });
  });
});
