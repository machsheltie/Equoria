/**
 * When a rider retired and whom it worked for (Equoria-75ypl.1, Q-DESK-1275 A, Q-DESK-1276 A).
 *
 * The weekly pass writes both with the retirement itself, for the rider Hall of Fame: the date
 * decides the Eastern month, the player gets the keepsake. Neither can be made up later. With a
 * rider's age the date gives away the hidden retirement age (q58), so no player is sent it.
 *
 * Real database and routes, no mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs processRiderRetirement over every
 * player's rows.
 *
 * @gameWideLock exclusive
 */

import { afterAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameMonthKey, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { processRiderRetirement } from '../index.mjs';
import { returnRiderToPoolTx } from '../services/riderFreeAgentPool.mjs';
import { createRiderPayFixtures, discovery, letGo, riderRow, thisWeek } from './helpers/riderPayFixtures.mjs';

const prefix = 'TestFixture-riderRetirementRecord';
const { cleanup, makePlayer, makeRider, assignHorse } = createRiderPayFixtures(prefix);
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 60000);

const monday = new Date('2027-01-04T09:30:00-05:00');

/** A rider of `player`'s (or nobody's), told a week before `pass` and past its age: 85, due at 45. */
const makeDueRider = (player, pass = monday, data = {}) =>
  makeRider(player, {
    startAge: 25,
    careerWeeks: 60,
    riderRetirementSchedule: {
      create: { retirementAge: 45, noticeSentAt: sameGameClockDaysLater(pass, -7) },
    },
    ...data,
  });

async function recordOf(rider) {
  const { retired, retiredAt, retiredFromUserId } = await riderRow(rider);
  return { retired, retiredAt, retiredFromUserId };
}
const working = { retired: false, retiredAt: null, retiredFromUserId: null };
const retiredFrom = (player, retiredAt = monday) => ({
  retired: true,
  retiredAt,
  retiredFromUserId: player?.id ?? null,
});

describe('the weekly pass records each retirement (Equoria-75ypl.1)', () => {
  it('gives each rider the date and its own player, and a rider without a player nobody', async () => {
    const one = await makePlayer();
    const two = await makePlayer();
    const first = await makeDueRider(one);
    const second = await makeDueRider(two);
    const alsoFirst = await makeDueRider(one);
    const inPool = await makeDueRider(null);
    // Not paid this week, and not gone yet: it still works for that player.
    const unpaid = await makeDueRider(two, monday, { feeUnpaidSince: thisWeek() });
    const tooYoung = await makeDueRider(one, monday, { careerWeeks: 1 });

    const pass = await processRiderRetirement({ now: monday });

    expect(await recordOf(first)).toEqual(retiredFrom(one));
    expect(await recordOf(second)).toEqual(retiredFrom(two));
    expect(await recordOf(alsoFirst)).toEqual(retiredFrom(one));
    expect(await recordOf(inPool)).toEqual(retiredFrom(null));
    expect(await recordOf(unpaid)).toEqual(retiredFrom(two));
    expect(await recordOf(tooYoung)).toEqual(working);
    expect(pass.retiredCount).toBe(pass.retiredIds.length);
    expect(pass.retiredCount).toBeGreaterThanOrEqual(5);
  }, 60000);

  it('uses the clock when it is given no moment, as the Monday job runs it', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player, new Date());
    const before = Date.now();
    await processRiderRetirement();
    const { retiredAt, ...rest } = await recordOf(rider);
    expect(rest).toEqual({ retired: true, retiredFromUserId: player.id });
    expect(retiredAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(retiredAt.getTime()).toBeLessThanOrEqual(Date.now());
  }, 60000);

  it('a rider let go before the pass retires from nobody', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player);
    expect((await letGo(player, rider)).status).toBe(200);
    await processRiderRetirement({ now: monday });
    expect(await recordOf(rider)).toEqual(retiredFrom(null));
  }, 60000);

  it('a rider let go while the pass waits for its row retires from nobody', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player);
    const leaving = await holdLock(barrierClient, tx =>
      returnRiderToPoolTx(tx, { riderId: rider.id, userId: player.id }),
    );
    let pass;
    try {
      pass = processRiderRetirement({ now: monday });
      await leaving.waitForQueued(1);
    } finally {
      await leaving.release();
    }
    await pass;
    expect(await recordOf(rider)).toEqual(retiredFrom(null));
  }, 60000);

  it('writes the record in the transaction that retires the rider and ends its assignment', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player);
    await assignHorse(player, rider);
    await processRiderRetirement({ now: monday });
    expect(await recordOf(rider)).toEqual(retiredFrom(player));
    // xmin names the transaction that wrote a row's latest version.
    const written = await prisma.$queryRaw`
      SELECT r.xmin::text = a.xmin::text AS "together", a."isActive"
      FROM "riders" r JOIN "rider_assignments" a ON a."riderId" = r."id"
      WHERE r."id" = ${rider.id}`;
    expect(written).toEqual([{ together: true, isActive: false }]);
  }, 60000);
});

describe('the record is written once (Equoria-75ypl.1)', () => {
  const later = new Date('2027-02-01T09:30:00-05:00');

  it('a later pass leaves it as it is', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player);
    await processRiderRetirement({ now: monday });
    await processRiderRetirement({ now: later });
    expect(await recordOf(rider)).toEqual(retiredFrom(player));
  }, 60000);

  it('of two passes at once the first writes it and the second changes nothing', async () => {
    const player = await makePlayer();
    const rider = await makeDueRider(player);
    const row = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
    );
    const passes = [];
    try {
      passes.push(processRiderRetirement({ now: monday }));
      await row.waitForQueued(1);
      passes.push(processRiderRetirement({ now: later }));
      await row.waitForQueued(2);
    } finally {
      await row.release();
    }
    await Promise.all(passes);
    expect(await recordOf(rider)).toEqual(retiredFrom(player));
  }, 60000);
});

describe('the date falls in the right Eastern month (Equoria-75ypl.1)', () => {
  it.each([
    ['2027-01-31T23:59:59-05:00', '2027-01', '2027-02-01T00:00:00-05:00', '2027-02'],
    // The clocks change on 14 March and on 7 November.
    ['2027-03-31T23:59:59-04:00', '2027-03', '2027-04-01T00:00:00-04:00', '2027-04'],
    ['2027-11-30T23:59:59-05:00', '2027-11', '2027-12-01T00:00:00-05:00', '2027-12'],
  ])(
    '%s is in %s, and %s in %s',
    async (lastSecond, endedMonth, midnight, newMonth) => {
      const player = await makePlayer();
      for (const [instant, monthKey] of [
        [lastSecond, endedMonth],
        [midnight, newMonth],
      ]) {
        const now = new Date(instant);
        const rider = await makeDueRider(player, now);
        await processRiderRetirement({ now });
        const { retiredAt } = await recordOf(rider);
        expect(retiredAt).toEqual(now);
        expect(gameMonthKey(retiredAt)).toBe(monthKey);
      }
    },
    60000,
  );
});

describe('no player is sent the record (Equoria-75ypl.1, q58)', () => {
  it('not for a rider at work, one in the pool or one that retired', async () => {
    const player = await makePlayer();
    const retiree = await makeDueRider(player);
    await assignHorse(player, retiree);
    await processRiderRetirement({ now: monday });
    expect((await riderRow(retiree)).retired).toBe(true);
    const atWork = await makeRider(player);
    await assignHorse(player, atWork);
    const waiting = await makeRider(null, { starLevel: 'expert' });

    const get = path =>
      request(app).get(path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${player.token}`);
    const roster = await get(`/api/v1/riders/user/${player.id}`);
    const pool = await get('/api/v1/riders/free-agents');
    const answers = [
      roster,
      pool,
      await get('/api/v1/riders/assignments'),
      await get('/api/v1/riders/pay-status'),
      await discovery(player, atWork),
      await discovery(player, retiree),
    ];

    for (const answer of answers) {
      expect(answer.status).toBe(200);
    }
    expect(roster.body.data.map(row => row.id)).toEqual([atWork.id]);
    expect(pool.body.data.riders.map(row => row.id)).toContain(waiting.id);
    const refused = await letGo(player, retiree);
    expect(refused.status).toBe(400);
    for (const { body } of [...answers, refused]) {
      expect(JSON.stringify(body)).not.toMatch(/retiredAt|retiredFrom|retirementAge|noticeSentAt/i);
    }
  }, 60000);
});

describe('the rider Hall of Fame table (Equoria-75ypl.1)', () => {
  // Months no game will reach, so a real row is never in the way.
  const months = ['9901-01', '9901-02', '9901-03'];
  afterAll(() => prisma.riderHallOfFameEntry.deleteMany({ where: { monthKey: { in: months } } }));

  it('holds one row a month and a rider once, and any number of months with nobody', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    const chosen = {
      riderId: rider.id,
      firstName: rider.firstName,
      lastName: rider.lastName,
      totalWins: 12,
      totalCompetitions: 90,
    };
    const add = data => prisma.riderHallOfFameEntry.create({ data });

    const row = await add({ monthKey: months[0], keepsakeUserId: player.id, ...chosen });
    expect(row).toMatchObject({ ...chosen, keepsakeUserId: player.id, keepsakeGrantedAt: null });
    expect(row.chosenAt?.getTime()).toBeGreaterThan(0);
    await expect(add({ monthKey: months[0] })).rejects.toMatchObject({ code: 'P2002' });
    await expect(add({ monthKey: months[1], ...chosen })).rejects.toMatchObject({ code: 'P2002' });
    for (const monthKey of months.slice(1)) {
      expect(await add({ monthKey })).toMatchObject({ riderId: null, firstName: null, keepsakeUserId: null });
    }
  }, 60000);
});
