/**
 * Ridden major events (Equoria-3siaj.4): a Qualifier, Championship or Prestige Invitational that
 * the game holds, with real entry fees in it.
 *
 * Every entrant holds exactly the fee and enters through the live entry handler, so the show holds
 * exactly the coins its entrants paid and its prize is 0. It is an ordinary hosted show while it
 * takes entries; just before it closes it loses its host and gets its class and a key of its own
 * (the database refuses the same event twice). `eventClass` null leaves it a regular show whose
 * host is gone.
 *
 * Coins are counted as the wallets of the show's players plus its own two escrow columns: a fee
 * burned leaves no ledger row, so only the total can show it.
 */

import { expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../../__tests__/helpers/releaseShowEscrow.mjs';
import { registryBreedFor } from '../../../../__tests__/helpers/schemaRows.mjs';
import { createFundedShowFixtures, moneyOf } from './fundedShowFixtures.mjs';
import { executeClosedShows } from '../../shows/showExecutionService.mjs';

const hourMs = 60 * 60 * 1000;
export const intMax = 2147483647;
const uid = () => randomBytes(5).toString('hex');

/** @param {string} prefix - TestFixture-... name prefix for every row. */
export function createMajorEventFixtures(prefix) {
  const funded = createFundedShowFixtures(prefix);
  const showIds = [];

  async function buildEvent({ entryFee, entrantCount, eventClass = 'championship' }) {
    const host = await funded.makeUser(0, 'host');
    const closeDate = new Date(Date.now() + 24 * hourMs);
    const { id: showId } = await prisma.show.create({
      data: {
        name: `${prefix}-${uid()}`,
        discipline: 'Dressage',
        showType: 'ridden',
        entryFee,
        prize: 0,
        levelMin: 1,
        levelMax: 999,
        status: 'open',
        openDate: new Date(Date.now() - 6 * 24 * hourMs),
        closeDate,
        runDate: closeDate,
        hostUserId: host.id,
        createdByUserId: host.id,
      },
    });
    showIds.push(showId);
    const entrants = [];
    for (let i = 0; i < entrantCount; i += 1) {
      const entrant = await funded.makeEntrant(entryFee);
      expect((await funded.enter(showId, entrant)).statusCode).toBe(201);
      entrants.push(entrant);
    }
    await prisma.show.update({
      where: { id: showId },
      data: {
        hostUserId: null,
        createdByUserId: null,
        ...(eventClass
          ? {
              prestigeEventClass: eventClass,
              prestigeOccurrenceKey: `${eventClass}/${prefix}-${uid()}/ridden/Dressage`,
              ...(await registryBreedFor(eventClass)),
            }
          : {}),
      },
    });
    await funded.close(showId);
    expect(await readShow(showId)).toMatchObject({
      prize: 0,
      prizeEscrow: 0,
      feeEscrow: entryFee * entrantCount,
    });
    return { showId, entrants };
  }

  async function cleanup() {
    const ofShow = { where: { showId: { in: showIds } } };
    const tracker = createCleanupTracker();
    tracker.add(() => releaseShowEscrow(showIds), 'escrow');
    tracker.add(() => prisma.competitionResult.deleteMany(ofShow), 'results');
    tracker.add(() => prisma.showEntry.deleteMany(ofShow), 'entries');
    tracker.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
    tracker.add(() => funded.cleanup(), 'players and horses');
    await tracker.run();
  }

  return { funded, buildEvent, cleanup };
}

export const readShow = showId => prisma.show.findUnique({ where: { id: showId } });

/** The coins of one show: its players' wallets and what it still holds. */
export async function coinsOf({ showId, entrants }) {
  const wallets = await Promise.all(entrants.map(e => moneyOf(e.owner.id)));
  const { prizeEscrow, feeEscrow } = await readShow(showId);
  return wallets.reduce((sum, money) => sum + money, 0) + prizeEscrow + feeEscrow;
}

/** The nightly run of this one show; the error it ended with, or null. */
export async function run({ showId }) {
  try {
    await executeClosedShows({ body: { showIds: [showId] } }, null, { statGainRng: () => 0.99 });
    return null;
  } catch (error) {
    return error;
  }
}

/** Let the run that stopped be an hour old: a recovery waits half an hour (recoveryGraceMs). */
export const letGracePass = ({ showId }) =>
  prisma.show.update({
    where: { id: showId },
    data: { executedAt: new Date(Date.now() - hourMs) },
  });

/**
 * Make a horse's prize impossible to record, or possible again: its lifetime winnings at the Int
 * maximum overflow inside Postgres, so the whole placing rolls back.
 */
export const setWinnings = (entrants, totalEarnings) =>
  prisma.horse.updateMany({
    where: { id: { in: entrants.map(e => e.horse.id) } },
    data: { totalEarnings },
  });

/** The entrants in the order of the ranking the show saved when it ran. */
export async function savedRanking({ showId, entrants }) {
  const { stagedOrdering } = await readShow(showId);
  return [...stagedOrdering]
    .sort((a, b) => a.placement - b.placement)
    .map(s => entrants.find(e => e.horse.id === s.horseId));
}

/** A run that pays nobody a prize; returns the entrants, best place first. */
export async function runPayingNobody(event) {
  await setWinnings(event.entrants, intMax);
  expect(await run(event)).not.toBeNull();
  const ranking = await savedRanking(event);
  await letGracePass(event);
  return ranking;
}

/** The nightly run stopped after its first payment: only the winner is paid. */
export async function runPayingOnlyTheWinner(event) {
  const ranking = await runPayingNobody(event);
  await setWinnings([ranking[0]], 0);
  expect(await run(event)).not.toBeNull();
  await letGracePass(event);
  return ranking;
}

/** The show's results, best place first: `[{ horseId, placement, prize }]`. */
export async function resultsOf({ showId }) {
  const rows = await prisma.competitionResult.findMany({
    where: { showId },
    orderBy: { placement: 'asc' },
    select: { horseId: true, placement: true, prizeWon: true },
  });
  return rows.map(r => ({
    horseId: r.horseId,
    placement: Number(r.placement),
    prize: Number(r.prizeWon),
  }));
}

/** What one player was paid by the show, one amount per payout ledger row. */
export async function payoutsTo({ showId }, { owner }) {
  const rows = await prisma.userTransaction.findMany({
    where: {
      userId: owner.id,
      category: 'showPayoutPrize',
      metadata: { path: ['showId'], equals: showId },
    },
    select: { amount: true },
  });
  return rows.map(r => r.amount);
}

/** The show is finished and holds nothing. */
export async function expectNothingHeld({ showId }) {
  expect(await readShow(showId)).toMatchObject({
    status: 'completed',
    prizeEscrow: 0,
    feeEscrow: 0,
    stagedOrdering: null,
  });
}

/** Each of these players, best place first, was paid exactly this once and holds it. */
export async function expectPaidOnce(event, ranking, prizes) {
  for (const [i, prize] of prizes.entries()) {
    expect(await payoutsTo(event, ranking[i])).toEqual([prize]);
    expect(await moneyOf(ranking[i].owner.id)).toBe(prize);
  }
}
