/**
 * Who had an unpaid rider, and since when, is read from the ledger lines of the hires. Only of
 * players who have a pay row for that rider, not of every hire in the game (Equoria-ywieu.6); and
 * still of another player who had the rider in between, whose time-back is not the first one's.
 *
 * Real DB and the real reading; its statements are taken from the client that runs them. The
 * time-back is a record from 2020, undone, so it gives nothing back to anybody else.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

import prisma, { PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { readUnpaidRiderStates } from '../services/riderUnpaidNotice.mjs';
import { createRiderPayFixtures, payRow } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderHires');
/** Midnight `days` days after Sunday, May 3, 2026. */
const day = days => startOfGameDayIndex(gameDayIndex(new Date('2026-05-03T12:00:00Z')) + days);

let observed;
let recorder;
beforeAll(() => {
  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);
});
afterAll(async () => {
  await observed.$disconnect();
  await cleanup.run();
}, 30_000);

const hireLine = (player, rider, createdAt) =>
  prisma.userTransaction.create({
    data: {
      userId: player.id,
      type: 'debit',
      amount: 200,
      category: 'riderHire',
      description: 'Hired rider',
      metadata: { riderId: rider.id, freeAgent: true },
      createdAt,
    },
  });

/** The rider's unpaid mark was moved on by `weeks`, to `newValue`, by a time-back given at `appliedAt`. */
async function markMoved(rider, appliedAt, weeks, newValue) {
  const outage = new Date('2020-01-05T05:00:00Z');
  const { id } = await prisma.timeBack.create({
    data: {
      windowStart: outage,
      windowEnd: new Date(outage.getTime() + weeks * 7 * 86_400_000),
      pauseSeconds: weeks * 7 * 86_400,
      appliedById: 'TestFixture-riderHires',
      appliedAt,
      // After both were given: they stood together.
      reversedAt: day(60),
      summary: {},
    },
  });
  cleanup.add(async () => {
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: id } });
    await prisma.timeBack.deleteMany({ where: { id } });
  }, 'time-back');
  await prisma.timeBackChange.create({
    data: {
      timeBackId: id,
      tableName: 'riders',
      rowId: String(rider.id),
      field: 'feeUnpaidSince',
      oldValue: day(0).toISOString().slice(0, 23),
      newValue: newValue.toISOString().slice(0, 23),
    },
  });
}

describe('the hires of an unpaid rider', () => {
  it("are read only from players who have a pay row for the rider, another holder's included", async () => {
    const [player, other, stranger] = [await makePlayer(), await makePlayer(), await makePlayer()];
    const rider = await makeRider(player, { feeUnpaidSince: day(0), hiredAt: day(20) });
    const strangers = await makeRider(stranger);
    await payRow(player, rider, day(0), 'missed');
    await payRow(other, rider, day(7), 'arrearsWrittenOff');
    await payRow(stranger, strangers, day(7), 'paid');
    await hireLine(player, rider, day(-10));
    await hireLine(other, rider, day(10));
    await hireLine(stranger, strangers, day(11));
    await hireLine(player, rider, day(20));
    await markMoved(rider, day(9), 2, day(14));
    await markMoved(rider, day(15), 3, day(35));

    const { result, events } = await recorder.measure(() =>
      readUnpaidRiderStates(observed, { userId: player.id, riders: [rider] }),
    );

    // Moved to day 14 for this player, and to day 35 only while the other one had the rider.
    expect(result.get(rider.id).unpaidSince).toEqual(day(14));
    const ledger = events.filter(({ query }) => query.includes('"user_transactions"'));
    expect(ledger).toHaveLength(1);
    expect(ledger[0].query).toMatch(/"user_transactions"\."userId" (IN|=)/);
    expect([player, other, stranger].map(({ id }) => ledger[0].params.includes(id))).toEqual([true, true, false]);
  }, 30_000);
});
