/**
 * The rider Hall of Fame's rider of the month (Equoria-75ypl.1; Q-DESK-1275 A, Q-DESK-1287 A).
 *
 * Of the five-star riders who retired in an ended Eastern month, the one with the most show wins;
 * on a tie the one who needed fewer shows, then one by chance. The player it worked for on
 * retiring is recorded for the keepsake. A month with nobody stays empty for good.
 *
 * Each case decides months far ahead of the game, so no other row is in the way. Real database,
 * no mocks. The two runs at once wait behind a row a second client holds.
 *
 * Game-wide suite lock exclusive: the choice reads every rider, and one case runs the weekly
 * retirement over every player's.
 *
 * @gameWideLock exclusive
 */

import { afterAll, describe, expect, it } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { chooseRidersOfTheMonth, processRiderRetirement } from '../index.mjs';
import { createRiderPayFixtures } from './helpers/riderPayFixtures.mjs';

const jobName = 'riderHallOfFame';
const suiteStartedAt = new Date(Date.now() - 1000);
const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderHallOfFame');
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
cleanup.add(
  () => prisma.riderHallOfFameEntry.deleteMany({ where: { chosenAt: { gte: suiteStartedAt } } }),
  'Hall rows',
);
cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: suiteStartedAt } } }), 'job runs');
afterAll(() => cleanup.run(), 60000);

/** A five-star rider that retired from `player` (or nobody) at `retiredAt`. */
const makeRetiree = (player, retiredAt, data = {}) =>
  makeRider(player, {
    starLevel: 'expert',
    totalWins: 10,
    totalCompetitions: 50,
    retired: true,
    retiredAt: new Date(retiredAt),
    retiredFromUserId: player?.id ?? null,
    ...data,
  });

/** One run at `now` that looks no further back than the month beginning at `firstMonth`. */
const choose = (firstMonth, now) => chooseRidersOfTheMonth({ firstMonth: new Date(firstMonth), now: new Date(now) });
const entry = monthKey => prisma.riderHallOfFameEntry.findUnique({ where: { monthKey } });
const riderOf = async monthKey => (await entry(monthKey))?.riderId;
const ascending = numbers => [...numbers].sort((a, b) => a - b);

describe('the rider of the month (Equoria-75ypl.1)', () => {
  it('is the five-star rider with the most wins, with its name, figures and player', async () => {
    const one = await makePlayer();
    const two = await makePlayer();
    const best = await makeRetiree(two, '2071-01-12T09:30:00-05:00', { totalWins: 31, totalCompetitions: 400 });
    await makeRetiree(one, '2071-01-05T09:30:00-05:00', { totalWins: 30, totalCompetitions: 40 });
    // Four stars with more wins, and a five-star rider still at work with more: both passed over.
    await makeRetiree(one, '2071-01-05T09:30:00-05:00', { starLevel: 'advanced', totalWins: 99 });
    await makeRider(one, { starLevel: 'expert', totalWins: 99 });

    // The run's own answer, kept with the job's record, names nobody.
    expect(await choose('2071-01-01T00:00:00-05:00', '2071-02-01T00:45:00-05:00')).toEqual({ chosen: 1, empty: 0 });

    const { id, chosenAt, ...row } = await entry('2071-01');
    expect(id).toBeGreaterThan(0);
    expect(chosenAt.getTime()).toBeGreaterThanOrEqual(suiteStartedAt.getTime());
    // Every other column: nothing here says how old the rider was, or for how long it rode.
    expect(row).toEqual({
      monthKey: '2071-01',
      riderId: best.id,
      firstName: best.firstName,
      lastName: best.lastName,
      totalWins: 31,
      totalCompetitions: 400,
      keepsakeUserId: two.id,
      keepsakeGrantedAt: null,
    });
  }, 60000);

  it('may have retired from nobody, and then nobody gets the keepsake', async () => {
    const player = await makePlayer();
    const inPool = await makeRetiree(null, '2071-03-09T09:30:00-05:00', { totalWins: 12 });
    await makeRetiree(player, '2071-03-09T09:30:00-05:00', { totalWins: 11 });
    await choose('2071-03-01T00:00:00-05:00', '2071-04-01T00:45:00-04:00');
    expect(await entry('2071-03')).toMatchObject({ riderId: inPool.id, keepsakeUserId: null });
  }, 60000);

  it('is chosen from the retirements the weekly pass recorded', async () => {
    const player = await makePlayer();
    const monday = new Date('2071-06-08T09:30:00-04:00');
    const rider = await makeRider(player, {
      starLevel: 'expert',
      totalWins: 7,
      startAge: 25,
      careerWeeks: 60,
      riderRetirementSchedule: {
        create: { retirementAge: 45, noticeSentAt: sameGameClockDaysLater(monday, -7) },
      },
    });
    await processRiderRetirement({ now: monday });
    await choose('2071-06-01T00:00:00-04:00', '2071-07-01T00:45:00-04:00');
    expect(await entry('2071-06')).toMatchObject({ riderId: rider.id, keepsakeUserId: player.id });
  }, 60000);
});

describe('a tie on wins (Q-DESK-1287 A)', () => {
  it('goes to the rider who needed fewer shows', async () => {
    const player = await makePlayer();
    const retiredAt = '2072-01-04T09:30:00-05:00';
    await makeRetiree(player, retiredAt, { totalWins: 20, totalCompetitions: 61 });
    const quicker = await makeRetiree(player, retiredAt, { totalWins: 20, totalCompetitions: 60 });
    await makeRetiree(player, retiredAt, { totalWins: 20, totalCompetitions: 62 });
    await makeRetiree(player, retiredAt, { totalWins: 19, totalCompetitions: 19 });
    await choose('2072-01-01T00:00:00-05:00', '2072-02-01T00:45:00-05:00');
    expect(await riderOf('2072-01')).toBe(quicker.id);
  }, 60000);

  it('on the same number of shows too is drawn by chance, between those riders only', async () => {
    const player = await makePlayer();
    const retiredAt = '2072-02-01T09:30:00-05:00';
    const tied = [await makeRetiree(player, retiredAt), await makeRetiree(player, retiredAt)];
    await makeRetiree(player, retiredAt, { totalCompetitions: 51 });
    const drawn = new Set();
    // Both come up, unless chance gives the same one 60 times running.
    for (let i = 0; i < 60 && drawn.size < tied.length; i += 1) {
      await prisma.riderHallOfFameEntry.deleteMany({ where: { monthKey: '2072-02' } });
      await choose('2072-02-01T00:00:00-05:00', '2072-03-01T00:45:00-05:00');
      drawn.add(await riderOf('2072-02'));
    }
    expect(ascending(drawn)).toEqual(ascending(tied.map(rider => rider.id)));
  }, 60000);
});

describe('the Eastern month (Equoria-75ypl.1)', () => {
  it.each([
    {
      month: '2073-01',
      firstInstant: '2073-01-01T00:00:00-05:00',
      lastInstant: '2073-01-31T23:59:59.999-05:00',
      nextMonth: '2073-02',
      midnight: '2073-02-01T00:00:00-05:00',
      nextEnd: '2073-03-01T00:00:00-05:00',
    },
    // The clocks change on March 12 and November 5.
    {
      month: '2073-03',
      firstInstant: '2073-03-01T00:00:00-05:00',
      lastInstant: '2073-03-31T23:59:59.999-04:00',
      nextMonth: '2073-04',
      midnight: '2073-04-01T00:00:00-04:00',
      nextEnd: '2073-05-01T00:00:00-04:00',
    },
    {
      month: '2073-11',
      firstInstant: '2073-11-01T00:00:00-04:00',
      lastInstant: '2073-11-30T23:59:59.999-05:00',
      nextMonth: '2073-12',
      midnight: '2073-12-01T00:00:00-05:00',
      nextEnd: '2074-01-01T00:00:00-05:00',
    },
  ])(
    '$month ends at $midnight',
    async ({ month, firstInstant, lastInstant, nextMonth, midnight, nextEnd }) => {
      const player = await makePlayer();
      const first = await makeRetiree(player, firstInstant, { totalWins: 3 });
      const last = await makeRetiree(player, lastInstant, { totalWins: 4 });
      // More wins, so it would take the ended month if it counted there.
      const next = await makeRetiree(player, midnight, { totalWins: 5 });

      // At 23:59 on its last night the month has not ended; at 00:00 it has.
      expect(await choose(firstInstant, lastInstant)).toEqual({ chosen: 0, empty: 0 });
      expect(await entry(month)).toBeNull();
      expect(await choose(firstInstant, midnight)).toEqual({ chosen: 1, empty: 0 });
      expect(await riderOf(month)).toBe(last.id);
      expect(await entry(nextMonth)).toBeNull();

      await choose(firstInstant, nextEnd);
      expect(await riderOf(nextMonth)).toBe(next.id);

      // Its first instant belongs to the month as well.
      await prisma.riderHallOfFameEntry.deleteMany({ where: { monthKey: month } });
      await prisma.rider.delete({ where: { id: last.id } });
      await choose(firstInstant, midnight);
      expect(await riderOf(month)).toBe(first.id);
    },
    60000,
  );
});

describe('each month is decided once (Equoria-75ypl.1)', () => {
  it('a month with nobody stays empty, whoever is found later', async () => {
    const player = await makePlayer();
    const retiredAt = '2074-01-08T09:30:00-05:00';
    await makeRetiree(player, retiredAt, { starLevel: 'advanced', totalWins: 80 });
    const run = () => choose('2074-01-01T00:00:00-05:00', '2074-02-01T00:45:00-05:00');
    expect(await run()).toEqual({ chosen: 0, empty: 1 });
    const empty = await entry('2074-01');
    expect(empty).toMatchObject({
      riderId: null,
      firstName: null,
      lastName: null,
      totalWins: null,
      totalCompetitions: null,
      keepsakeUserId: null,
    });

    await makeRetiree(player, retiredAt);
    expect(await run()).toEqual({ chosen: 0, empty: 0 });
    expect(await entry('2074-01')).toEqual(empty);
  }, 60000);

  it('a later run keeps the rider that was chosen', async () => {
    const player = await makePlayer();
    const retiredAt = '2074-03-05T09:30:00-05:00';
    const rider = await makeRetiree(player, retiredAt);
    const run = () => choose('2074-03-01T00:00:00-05:00', '2074-04-01T00:45:00-04:00');
    await run();
    const chosen = await entry('2074-03');
    expect(chosen.riderId).toBe(rider.id);
    await makeRetiree(player, retiredAt, { totalWins: 90 });
    expect(await run()).toEqual({ chosen: 0, empty: 0 });
    expect(await entry('2074-03')).toEqual(chosen);
  }, 60000);

  it('two runs at once make one row, and only one of them counts it', async () => {
    const player = await makePlayer();
    const retiredAt = '2074-05-07T09:30:00-04:00';
    const tied = [await makeRetiree(player, retiredAt), await makeRetiree(player, retiredAt)];
    const run = () => choose('2074-05-01T00:00:00-04:00', '2074-06-01T00:45:00-04:00');
    // Both have picked a rider, and wait for its player before either writes.
    const runs = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
      [run, run],
    );
    expect(ascending(runs.map(({ chosen }) => chosen))).toEqual([0, 1]);
    const rows = await prisma.riderHallOfFameEntry.findMany({ where: { monthKey: '2074-05' } });
    expect(rows).toHaveLength(1);
    expect(tied.map(rider => rider.id)).toContain(rows[0].riderId);
  }, 60000);

  it('makes up every month that was missed, each with its own rider', async () => {
    const player = await makePlayer();
    const july = await makeRetiree(player, '2074-07-02T09:30:00-04:00', { totalWins: 1 });
    const september = await makeRetiree(player, '2074-09-03T09:30:00-04:00', { totalWins: 2 });
    await makeRetiree(player, '2074-10-01T09:30:00-04:00', { totalWins: 3 });
    expect(await choose('2074-07-01T00:00:00-04:00', '2074-10-20T00:45:00-04:00')).toEqual({ chosen: 2, empty: 1 });
    expect(await riderOf('2074-07')).toBe(july.id);
    expect(await riderOf('2074-08')).toBeNull();
    expect(await riderOf('2074-09')).toBe(september.id);
    // October has not ended.
    expect(await entry('2074-10')).toBeNull();
  }, 60000);
});

describe('the nightly job (Equoria-75ypl.1)', () => {
  const job = cronJobRegistry.find(({ jobName: name }) => name === jobName);

  it('begins with January 2027, the first month whose retirements are all recorded', async () => {
    const player = await makePlayer();
    const before = await makeRetiree(player, '2026-12-31T23:59:59-05:00', { totalWins: 90 });
    const january = await makeRetiree(player, '2027-01-04T09:30:00-05:00');
    await prisma.riderHallOfFameEntry.deleteMany({ where: { monthKey: { lte: '2027-01' } } });

    expect(await job.run({ now: new Date('2027-01-31T23:59:00-05:00') })).toEqual({ chosen: 0, empty: 0 });
    expect(await job.run({ now: new Date('2027-02-01T00:45:00-05:00') })).toEqual({ chosen: 1, empty: 0 });

    expect(await riderOf('2027-01')).toBe(january.id);
    expect(await prisma.riderHallOfFameEntry.count({ where: { riderId: before.id } })).toBe(0);
    expect(await prisma.riderHallOfFameEntry.count({ where: { monthKey: { lt: '2027-01' } } })).toBe(0);
  }, 60000);

  it('runs as the scheduler runs it, and the run is recorded as finished', async () => {
    const { applyLock, lockKey } = job;
    await cronJobService.runWithHeartbeat(jobName, () => job.run(cronJobService), { applyLock, lockKey });
    const lastRun = await prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });
    expect(lastRun.status).toBe('success');
  }, 60000);
});
