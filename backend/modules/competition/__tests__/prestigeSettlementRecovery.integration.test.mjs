/**
 * Equoria-jyf8c (review-1 I-1): a settlement interrupted after the Prestige
 * Event Ledger write is re-driven by the recovery path, and nobody's Prestige
 * is counted twice.
 *
 * The interruption is real, not mocked (same mechanism as
 * showSettlementRecovery.integration, Equoria-cmw85.2): a horse's lifetime
 * winnings sit at the top of the Int range, so the `totalEarnings` increment of
 * a paid placing overflows inside Postgres. That leg runs AFTER the ledger
 * insert in settleEntryInTx, so the placing's transaction fails with its ledger
 * row already written, and the whole transaction (result, prize, ledger row)
 * rolls back. The show is left 'completed' with its staged ordering, the state
 * recoverPartiallySettledShow re-drives.
 *
 * Five horses, five owners, level 1, prize 1000 (50/30/20): a valid field, so
 * the placings earn 10/6/4/0/0 (Q-3F-3, bible vol 13 V6). The unpaid 4th and
 * 5th never reach the overflowing leg and settle on the first run.
 *
 * Real controllers (createShow / enterCompetitionShow), real executor, real DB.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { computeHorsePrestige } from '../../horses/index.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';

const prize = 1000;
const entryFee = prize / 10; // the prize is always 10x the entry fee (owner ruling 2026-10-23)
const intMax = 2147483647;

// Ledger rows cascade with the show the fixture cleanup deletes.
const fx = createFundedShowFixtures('TestFixture-jyf8c-recovery');
afterAll(() => fx.cleanup(), 60000);

async function run(showIds) {
  try {
    await executeClosedShows({ body: { showIds } }, null);
    return null;
  } catch (error) {
    return error;
  }
}

async function setEarnings(horseIds, totalEarnings) {
  await prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { totalEarnings } });
}

/** Let the run that left the show half-settled be an hour old: its grace period has passed. */
async function letGracePass(showId) {
  await prisma.show.update({
    where: { id: showId },
    data: { executedAt: new Date(Date.now() - 60 * 60 * 1000) },
  });
}

/** The show's ledger rows keyed by horse id. */
async function ledgerByHorse(showId) {
  const rows = await prisma.$queryRaw`
    SELECT "id", "horseId", "placement", "prestigeAwarded", "streakBefore", "streakAfter", "settledAt"
    FROM "horse_prestige_events" WHERE "showId" = ${showId}`;
  return new Map(rows.map(r => [r.horseId, r]));
}

const ascending = ids => [...ids].sort((a, b) => a - b);

async function resultHorseIds(showId) {
  const rows = await prisma.competitionResult.findMany({ where: { showId }, select: { horseId: true } });
  return new Set(rows.map(r => r.horseId));
}

describe('a re-driven settlement writes each Prestige ledger row once (Equoria-jyf8c)', () => {
  it('rolls the ledger row back with the failed placing, then recovery records it once and leaves settled rows alone', async () => {
    const show = await fx.buildClosedShow({ prize, entryFee, entrantCount: 5 });
    const allHorseIds = show.entrants.map(e => e.horse.id);
    // Every paid placing (1st-3rd) fails at its winnings leg, after its ledger insert.
    await setEarnings(allHorseIds, intMax);

    // First run: 4th and 5th settle (no prize, so no winnings leg); 1st-3rd roll back.
    expect(await run([show.showId])).not.toBeNull();
    const staged = (await prisma.$queryRaw`SELECT "stagedOrdering" AS so FROM "shows" WHERE "id" = ${show.showId}`)[0]
      .so;
    expect(Array.isArray(staged)).toBe(true);
    const horseAt = placement => staged.find(s => s.placement === placement).horseId;
    const [winner, second, third, fourth, fifth] = [1, 2, 3, 4, 5].map(horseAt);

    const afterFirst = await ledgerByHorse(show.showId);
    expect(ascending(await resultHorseIds(show.showId))).toEqual(ascending([fourth, fifth]));
    // The interrupted placings' ledger rows rolled back with them.
    expect(ascending(afterFirst.keys())).toEqual(ascending([fourth, fifth]));
    expect(afterFirst.get(fourth)).toMatchObject({ placement: 4, prestigeAwarded: 0 });
    expect(afterFirst.get(fifth)).toMatchObject({ placement: 5, prestigeAwarded: 0 });

    // Second run (recovery): only the winner is healed, so only it settles.
    await setEarnings([winner], 0);
    await letGracePass(show.showId);
    expect(await run([show.showId])).not.toBeNull();
    const afterSecond = await ledgerByHorse(show.showId);
    expect(ascending(afterSecond.keys())).toEqual(ascending([winner, fourth, fifth]));
    expect(afterSecond.get(winner)).toMatchObject({
      placement: 1,
      prestigeAwarded: 10,
      streakBefore: 0,
      streakAfter: 1,
    });
    // The rows written by the first run are the same rows, untouched.
    expect(afterSecond.get(fourth)).toEqual(afterFirst.get(fourth));
    expect(afterSecond.get(fifth)).toEqual(afterFirst.get(fifth));

    // Third run (recovery): the rest is healed and settles; nothing settled before is written again.
    await setEarnings([second, third], 0);
    await letGracePass(show.showId);
    expect(await run([show.showId])).toBeNull();
    const afterThird = await ledgerByHorse(show.showId);
    expect(afterThird.size).toBe(5);
    expect(afterThird.get(second)).toMatchObject({ placement: 2, prestigeAwarded: 6 });
    expect(afterThird.get(third)).toMatchObject({ placement: 3, prestigeAwarded: 4 });
    for (const horseId of [winner, fourth, fifth]) {
      expect(afterThird.get(horseId)).toEqual(afterSecond.get(horseId));
    }
    const settled = await prisma.show.findUnique({ where: { id: show.showId } });
    expect(settled.stagedOrdering).toBeNull();

    // Each horse holds exactly the Prestige of its one placing; the winner's
    // streak advanced once.
    const prestige = await Promise.all([winner, second, third, fourth, fifth].map(id => computeHorsePrestige(id)));
    expect(prestige).toEqual([10, 6, 4, 0, 0]);

    // A further run finds nothing to do and changes nothing.
    expect(await run([show.showId])).toBeNull();
    expect(await ledgerByHorse(show.showId)).toEqual(afterThird);
    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(5);
  }, 120000);
});
