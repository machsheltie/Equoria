/**
 * Every Monday (Eastern), new riders nobody has ever hired who have waited 7 days or more
 * move on and new ones arrive (Equoria-cs5sh.11; owner ruling Q-DESK-979 A).
 *
 * The riderPoolFill job does it. It runs every night, so a Monday it missed is made up the
 * next night. Real DB, the real job, real hire / let go routes. The dates are past Mondays
 * on each side of a daylight-saving change. The overlaps pause one side inside its own
 * transaction with a database trigger that waits for a lock the test holds.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): the job removes and counts riders in the
 * one pool every player shares.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { runRiderPoolFill } from '../../../services/jobs/riderPoolFillJob.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { newRidersPerPersonality, riderPersonalities } from '../config/riderConfig.mjs';
import { createNewcomerTx, riderNewcomerWhere } from '../services/riderPoolNewcomers.mjs';
import { createRiderPayFixtures, hire, letGo, moneyOf, riderRow } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider, assignHorse } = createRiderPayFixtures('TestFixture-riderRotation');
const barrierClient = createBarrierClient();
const deleteNewRiders = () => prisma.rider.deleteMany({ where: riderNewcomerWhere });
cleanup.add(deleteNewRiders, 'new riders');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
beforeEach(deleteNewRiders);
afterAll(() => cleanup.run(), 30000);

// Daylight saving began Sunday 2026-03-08. On Monday the 9th, "arrived last Monday or
// before" means before Tuesday 2026-03-03 00:00 EST (05:00 UTC).
const monday = new Date('2026-03-09T00:55:00-04:00');
const wednesday = new Date('2026-03-11T00:55:00-04:00');
const sundayBefore = new Date('2026-03-08T12:00:00-04:00');
const lastMondayLate = new Date('2026-03-02T23:30:00-05:00');
const lastTuesdayEarly = new Date('2026-03-03T00:30:00-05:00');

/** A rider nobody has hired, waiting since `since`. */
const makeNewRider = (since, data = {}) =>
  makeRider(null, {
    personality: 'daring',
    starLevel: 'rookie',
    hiredAt: null,
    startAge: 20,
    freeAgentSince: since,
    ...data,
  });
const run = now => runRiderPoolFill({ now });
const newRiders = () => prisma.rider.findMany({ where: riderNewcomerWhere, orderBy: { id: 'asc' } });
const idsOf = rows => rows.map(row => row.id);
/** Which of these riders still exist. */
const remaining = async riders =>
  idsOf(await prisma.rider.findMany({ where: { id: { in: idsOf(riders) } }, orderBy: { id: 'asc' } }));
const countByPersonality = rows =>
  Object.fromEntries(riderPersonalities.map(p => [p, rows.filter(row => row.personality === p).length]));
const fullPool = Object.fromEntries(riderPersonalities.map(p => [p, newRidersPerPersonality]));

/** `event` waits for a lock the returned barrier holds; `drop` takes the trigger away. */
async function pauseAt(event, when) {
  const name = `pauseRotation_${randomBytes(4).toString('hex')}`;
  const key = jobNameToLockKey(name);
  const drop = async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON ${event.table}`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
  };
  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION "${name}"() RETURNS trigger AS $$
    BEGIN PERFORM pg_advisory_xact_lock(${key}); RETURN NEW; END $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER "${name}" BEFORE INSERT ON ${event.table} FOR EACH ROW
    WHEN (${when}) EXECUTE FUNCTION "${name}"()`);
  const barrier = await holdLock(barrierClient, tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${key}::bigint)`);
  return { barrier, drop };
}

describe('the Monday change of new riders (Equoria-cs5sh.11)', () => {
  it('removes those who arrived last Monday or before, with their hidden rows, and fills up again', async () => {
    const made = [];
    for (const personality of riderPersonalities) {
      made.push(await prisma.$transaction(tx => createNewcomerTx(tx, { personality })));
    }
    await prisma.rider.updateMany({
      where: { id: { in: made } },
      data: { freeAgentSince: lastMondayLate },
    });
    const stays = await makeNewRider(lastTuesdayEarly, { personality: 'intuitive' });

    await run(monday);

    expect(await prisma.rider.count({ where: { id: { in: made } } })).toBe(0);
    expect(await prisma.riderRetirementSchedule.count({ where: { riderId: { in: made } } })).toBe(0);
    expect(await prisma.riderGrowthProfile.count({ where: { riderId: { in: made } } })).toBe(0);
    const pool = await newRiders();
    expect(countByPersonality(pool)).toEqual(fullPool);
    expect(idsOf(pool)).toContain(stays.id);
  }, 60000);

  it('counts the days on the Eastern clock when daylight saving ends', async () => {
    // Ended Sunday 2026-11-01: the line on Monday the 2nd is Tuesday 2026-10-27 00:00 EDT.
    const goes = await makeNewRider(new Date('2026-10-26T23:30:00-04:00'));
    const stays = await makeNewRider(new Date('2026-10-27T00:30:00-04:00'));

    await run(new Date('2026-11-02T00:55:00-05:00'));

    expect(await remaining([goes, stays])).toEqual([stays.id]);
  }, 60000);

  it('waits for Monday, makes up a missed Monday later in the week, and does it once', async () => {
    const goes = await makeNewRider(lastMondayLate);
    const stays = await makeNewRider(lastTuesdayEarly);

    await run(sundayBefore);
    expect(await remaining([goes, stays])).toEqual([goes.id, stays.id]);

    await run(wednesday);
    expect(await remaining([goes, stays])).toEqual([stays.id]);
    const pool = idsOf(await newRiders());

    expect(await run(wednesday)).toEqual({ added: 0 });
    expect(await run(monday)).toEqual({ added: 0 });
    expect(idsOf(await newRiders())).toEqual(pool);
  }, 60000);

  it('never removes a rider who was let go, is on a roster, has been paid for or has retired', async () => {
    const player = await makePlayer();
    const returned = await makeNewRider(lastMondayLate);
    expect((await hire(player, returned)).status).toBe(201);
    expect((await letGo(player, returned)).status).toBe(200);
    await prisma.rider.update({
      where: { id: returned.id },
      data: { freeAgentSince: lastMondayLate },
    });
    // Rows without a hire date, as only an older server during a deploy could leave them.
    const onRoster = await makeNewRider(lastMondayLate, { userId: player.id });
    const paidFor = await makeNewRider(lastMondayLate);
    await prisma.riderSalaryPayment.create({
      data: { riderId: paidFor.id, userId: player.id, amount: 100, weekKey: '2026-03-01' },
    });
    const retired = await makeNewRider(lastMondayLate, { retired: true });
    // A hire date and nothing else: saved by the hire date alone.
    const hiredOnce = await makeNewRider(lastMondayLate, { hiredAt: lastMondayLate });
    // An assignment row and nothing else: saved by the assignment alone.
    const assigned = await makeNewRider(lastMondayLate);
    await assignHorse(player, assigned);
    const kept = [returned, onRoster, paidFor, retired, hiredOnce, assigned];

    await run(monday);

    expect(await remaining(kept)).toEqual(idsOf(kept));
  }, 60000);

  it('a rider being hired as the change runs is kept, hired and charged once', async () => {
    const player = await makePlayer();
    const chosen = await makeNewRider(lastMondayLate);
    const other = await makeNewRider(lastMondayLate);
    // The hire has claimed the rider, not yet committed, and waits at its payment row.
    const { barrier, drop } = await pauseAt({ table: '"rider_salary_payments"' }, `NEW."riderId" = ${chosen.id}`);
    let hiring;
    let changing;
    try {
      hiring = Promise.resolve(hire(player, chosen));
      await barrier.waitForQueued(1);
      changing = run(monday);
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
      await Promise.allSettled([hiring, changing]);
      await drop();
    }

    expect((await hiring).status).toBe(201);
    await changing;
    expect((await riderRow(chosen)).userId).toBe(player.id);
    expect(await riderRow(other)).toBeNull();
    expect(await moneyOf(player)).toBe(900);
    expect(countByPersonality(await newRiders())).toMatchObject({ methodical: 5, competitive: 5 });
  }, 60000);

  it('a hire that arrives while the change is removing that rider is refused and costs nothing', async () => {
    const player = await makePlayer();
    const chosen = await makeNewRider(lastMondayLate);
    // The change has removed the rider, not yet committed, and waits at its first new one.
    const { barrier, drop } = await pauseAt({ table: '"riders"' }, 'NEW."hiredAt" IS NULL');
    let hiring;
    let changing;
    try {
      changing = run(monday);
      await barrier.waitForQueued(1);
      hiring = Promise.resolve(hire(player, chosen));
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
      await Promise.allSettled([hiring, changing]);
      await drop();
    }

    await changing;
    const answer = await hiring;
    expect(answer.status).toBe(404);
    expect(answer.body.message).toBe('That rider is not available for hire');
    expect(await moneyOf(player)).toBe(1000);
    expect(await riderRow(chosen)).toBeNull();
    expect(countByPersonality(await newRiders())).toEqual(fullPool);
  }, 60000);

  it('removes nobody when the new riders cannot be made', async () => {
    const waiting = await makeNewRider(lastMondayLate);
    const name = `refuseRotation_${randomBytes(4).toString('hex')}`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION "${name}"() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'new rider refused'; END $$ LANGUAGE plpgsql`);
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "${name}" BEFORE INSERT ON "riders" FOR EACH ROW
        WHEN (NEW."hiredAt" IS NULL) EXECUTE FUNCTION "${name}"()`);
      await expect(run(monday)).rejects.toMatchObject({
        message: expect.stringContaining('new rider refused'),
      });
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${name}" ON "riders"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
    }

    expect(idsOf(await newRiders())).toEqual([waiting.id]);
  }, 60000);
});
