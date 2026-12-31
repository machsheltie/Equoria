/**
 * The rider Hall of Fame's rider of the month (Equoria-75ypl.1; Q-DESK-1275 A, Q-DESK-1287 A).
 *
 * Of the five-star riders who retired in an ended Eastern month, the one with the most show wins;
 * on a tie the one who needed fewer shows, then one by chance. The player it worked for on
 * retiring is recorded for the keepsake. A month with nobody stays empty for good.
 *
 * A month waits until no show that one of its retired riders rode is still to be settled, so
 * stars and wins are judged complete. A quarantined show, which the game no longer settles by
 * itself, is not waited for. A month that waits or fails does not hold back the others.
 *
 * Each case decides months far ahead of the game, so no other row is in the way. Real database,
 * no mocks. The two runs at once wait behind a row a second client holds, and the run that is paid
 * a win as it asks about shows waits behind that client's lock on the shows table.
 *
 * Game-wide suite lock exclusive: the choice reads every rider, and one case runs the weekly
 * retirement over every player's.
 *
 * @gameWideLock exclusive
 */

import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, it } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { executeClosedShows } from '../../competition/index.mjs';
import { chooseRidersOfTheMonth, processRiderRetirement } from '../index.mjs';
import { createRiderPayFixtures } from './helpers/riderPayFixtures.mjs';

const jobName = 'riderHallOfFame';
const suiteStartedAt = new Date(Date.now() - 1000);
const { cleanup, makePlayer, makeRider, assignHorse } = createRiderPayFixtures('TestFixture-riderHallOfFame');
// Run before `cleanup`: a show's rows name the players and horses that goes on to delete.
const showCleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
cleanup.add(
  () => prisma.riderHallOfFameEntry.deleteMany({ where: { chosenAt: { gte: suiteStartedAt } } }),
  'Hall rows',
);
cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: suiteStartedAt } } }), 'job runs');
afterAll(async () => {
  try {
    await showCleanup.run();
  } finally {
    await cleanup.run();
  }
}, 60000);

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

/** A show row holding `stagedOrdering`, as a run leaves it until every place is paid. */
async function makeShow(data) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-riderHallOfFame-${randomBytes(4).toString('hex')}`,
      discipline: 'Dressage',
      entryFee: 0,
      levelMin: 1,
      levelMax: 999,
      prize: 0,
      runDate: new Date(),
      ...data,
    },
  });
  const byShow = { where: { showId: show.id } };
  showCleanup.add(() => prisma.competitionResult.deleteMany(byShow), 'results');
  showCleanup.add(() => prisma.showEntry.deleteMany(byShow), 'entries');
  showCleanup.add(() => prisma.show.deleteMany({ where: { id: show.id } }), 'show');
  return show;
}

/** The saved ranking of a ridden show or Parade, with one horse, ridden by `riderId`. */
const ranking = riderId => [{ horseId: 1, userId: 'TestFixture', horseName: null, score: 1, placement: 1, riderId }];
/** What a held Parade saves: each entry as it stood, with the rider assigned that night. */
const heldParade = riderId => ({ kind: 'paradeHold', entries: [{ assignment: { riderId } }] });

/** Forty days on: past the end of the month `date` is in. */
const fortyDaysAfter = date => new Date(date.getTime() + 40 * 24 * 60 * 60 * 1000);

describe('a month waits for the shows its riders rode (Equoria-75ypl.1)', () => {
  it('and is then decided on the wins as they stand', async () => {
    const player = await makePlayer();
    const retiredAt = '2075-01-07T09:30:00-05:00';
    const winner = await makeRetiree(player, retiredAt);
    // As many wins so far, on fewer shows: taken now, this rider would have the month.
    await makeRetiree(player, retiredAt, { totalCompetitions: 40 });
    const horse = await assignHorse(player, winner);
    showCleanup.add(() => prisma.horseXpEvent.deleteMany({ where: { horseId: horse.id } }), 'horse points');
    // The show ran and `winner` came first, but paying that place failed.
    const show = await makeShow({
      status: 'completed',
      executedAt: new Date(Date.now() - 60 * 60 * 1000),
      stagedOrdering: [{ ...ranking(winner.id)[0], horseId: horse.id, userId: player.id }],
    });
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: player.id, feePaid: 0 },
    });
    const run = () => choose('2075-01-01T00:00:00-05:00', '2075-02-01T00:45:00-05:00');

    expect(await run()).toEqual({ chosen: 0, empty: 0 });
    expect(await entry('2075-01')).toBeNull();

    await executeClosedShows({ body: { showIds: [show.id] } }, null);

    expect(await run()).toEqual({ chosen: 1, empty: 0 });
    expect(await entry('2075-01')).toMatchObject({
      riderId: winner.id,
      totalWins: 11,
      totalCompetitions: 51,
    });
  }, 60000);

  it('and reads stars and wins only after that, so a win paid meanwhile counts', async () => {
    const player = await makePlayer();
    const retiredAt = '2078-01-07T09:30:00-05:00';
    const winner = await makeRetiree(player, retiredAt);
    // Ahead until `winner` is paid: as many wins, on fewer shows.
    await makeRetiree(player, retiredAt, { totalCompetitions: 40 });
    const show = await makeShow({ status: 'completed', stagedOrdering: ranking(winner.id) });
    // The run is held where it asks which shows are unsettled. The two writes a payment makes,
    // the rider's figures and the cleared ranking, commit while it is held there. A rider read
    // before that question would still be the one who was ahead.
    const [closed] = await raceBehindLock(
      barrierClient,
      async tx => {
        await tx.$executeRaw`LOCK TABLE "shows" IN ACCESS EXCLUSIVE MODE`;
        await tx.rider.update({
          where: { id: winner.id },
          data: { totalWins: { increment: 1 }, totalCompetitions: { increment: 1 } },
        });
        await tx.$executeRaw`UPDATE "shows" SET "stagedOrdering" = NULL WHERE "id" = ${show.id}`;
      },
      [() => choose('2078-01-01T00:00:00-05:00', '2078-02-01T00:45:00-05:00')],
    );
    expect(closed).toEqual({ chosen: 1, empty: 0 });
    expect(await entry('2078-01')).toMatchObject({
      riderId: winner.id,
      totalWins: 11,
      totalCompetitions: 51,
    });
  }, 60000);

  it('and holds back no later month while it waits', async () => {
    const player = await makePlayer();
    const january = await makeRetiree(player, '2079-01-08T09:30:00-05:00');
    const february = await makeRetiree(player, '2079-02-05T09:30:00-05:00');
    await makeShow({ status: 'completed', stagedOrdering: ranking(january.id) });
    expect(await choose('2079-01-01T00:00:00-05:00', '2079-03-01T00:45:00-05:00')).toEqual({ chosen: 1, empty: 0 });
    expect(await entry('2079-01')).toBeNull();
    expect(await riderOf('2079-02')).toBe(february.id);
  }, 60000);

  it.each([
    { month: '2076-01', what: 'claimed, not completed', status: 'executing', staged: ranking },
    { month: '2076-03', what: 'waiting to be replayed', status: 'open', staged: ranking },
    { month: '2076-05', what: 'still being paid', status: 'completed', staged: ranking },
    { month: '2076-07', what: 'a held Parade', status: 'closed', staged: heldParade },
  ])(
    'also for a rider short of five stars, while its show is $what',
    async ({ month, status, staged }) => {
      const player = await makePlayer();
      const retiredAt = new Date(`${month}-07T12:00:00Z`);
      await makeRetiree(player, retiredAt);
      // The places still to be paid can give this rider its fifth star, and the month.
      const rising = await makeRetiree(player, retiredAt, { starLevel: 'advanced' });
      await makeShow({
        status,
        stagedOrdering: staged(rising.id),
        ...(staged === heldParade ? { showType: 'parade' } : {}),
      });

      const run = () => choose(`${month}-01T00:00:00-05:00`, fortyDaysAfter(retiredAt));
      expect(await run()).toEqual({ chosen: 0, empty: 0 });
      expect(await entry(month)).toBeNull();
    },
    60000,
  );

  it.each([
    { month: '2077-01', what: 'a quarantined show', status: 'quarantined', ofTheMonth: true },
    { month: '2077-03', what: 'a cancelled show', status: 'cancelled', ofTheMonth: true },
    {
      month: '2077-05',
      what: 'the unpaid show of a rider who retired in another month',
      status: 'completed',
      ofTheMonth: false,
    },
  ])(
    'but not for $what',
    async ({ month, status, ofTheMonth }) => {
      const player = await makePlayer();
      const retiredAt = new Date(`${month}-07T12:00:00Z`);
      const rider = await makeRetiree(player, retiredAt);
      const inShow = ofTheMonth ? rider : await makeRetiree(player, '2070-01-07T12:00:00Z');
      await makeShow({ status, stagedOrdering: ranking(inShow.id) });
      await choose(`${month}-01T00:00:00-05:00`, fortyDaysAfter(retiredAt));
      expect(await riderOf(month)).toBe(rider.id);
    },
    60000,
  );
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

  it('decides the other months when one fails, records the failure and tries again', async () => {
    const player = await makePlayer();
    await prisma.riderHallOfFameEntry.deleteMany({ where: { monthKey: { lte: '2027-03' } } });
    // January's rider is already in the Hall, so January's row cannot be written.
    const january = await makeRetiree(player, '2027-01-11T09:30:00-05:00', { totalWins: 99 });
    const inTheWay = await prisma.riderHallOfFameEntry.create({
      data: { monthKey: '2026-12', riderId: january.id },
    });
    const february = await makeRetiree(player, '2027-02-08T09:30:00-05:00', { totalWins: 99 });
    const now = new Date('2027-04-01T00:45:00-04:00');
    const { applyLock, lockKey } = job;

    await expect(
      cronJobService.runWithHeartbeat(jobName, () => job.run({ now }), { applyLock, lockKey }),
    ).rejects.toThrow('2027-01');

    expect(await entry('2027-01')).toBeNull();
    expect(await riderOf('2027-02')).toBe(february.id);
    expect(await riderOf('2027-03')).toBeNull();
    const lastRun = await prisma.cronRunLog.findFirst({
      where: { jobName },
      orderBy: { id: 'desc' },
    });
    expect(lastRun.status).toBe('error');
    expect(lastRun.errorMessage).toContain('2027-01');

    await prisma.riderHallOfFameEntry.delete({ where: { id: inTheWay.id } });
    expect(await job.run({ now })).toEqual({ chosen: 1, empty: 0 });
    expect(await riderOf('2027-01')).toBe(january.id);
  }, 60000);

  it('runs as the scheduler runs it, and the run is recorded as finished', async () => {
    const { applyLock, lockKey } = job;
    await cronJobService.runWithHeartbeat(jobName, () => job.run(cronJobService), { applyLock, lockKey });
    const lastRun = await prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });
    expect(lastRun.status).toBe('success');
  }, 60000);
});
