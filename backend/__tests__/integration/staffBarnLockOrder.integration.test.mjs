/**
 * Staff, barn, daily care and Conformation results at the same moment (Equoria-83sgo).
 *
 * Each case is two things a player (or the nightly show job) can do at once that share rows.
 * Both must finish. Each overlap is forced, not timed: a second client holds a row, the first
 * side is seen queued on it with its own locks in hand, the second is seen queued as well
 * (pg_blocking_pids, this file's own sessions only), then the row is let go.
 *
 * Real app, real JWT and CSRF, real routes, real settlement, real DB. No mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import { executeConformationShow } from '../../modules/competition/services/conformationShowService.mjs';
import { createTestHorse } from '../helpers/createTestHorse.mjs';
import { competitionDateOfBirth } from '../helpers/eligibleCompetitor.mjs';
import { createEntryStaffLeaveFixtures, groomRow, riderRow } from '../helpers/entryStaffLeaveFixtures.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { appPoolSessionPids, horseRowLock } from '../helpers/rowLockBarrier.mjs';
import { giveStaffGrowthProfile } from '../helpers/staffGrowthFixture.mjs';

const prefix = 'TestFixture-83sgo';
const uid = () => randomBytes(4).toString('hex');
const longAgo = new Date('2026-03-01T12:00:00.000Z');
const rookieWeek = 100;
const caseTimeout = 90_000;

const fixtures = createEntryStaffLeaveFixtures(prefix);
const { makeSpareRider, makeSpareGroom, send, enter, overlap } = fixtures;
const userIds = [];
const extraHorseIds = [];

// Rows the shared fixtures do not know of go first: they point at its horses, grooms and players.
const own = createCleanupTracker();
const ours = { userId: { in: userIds } };
own.add(() => prisma.trainerAssignment.deleteMany({ where: ours }), 'trainer assignments');
own.add(() => prisma.trainer.deleteMany({ where: ours }), 'trainers');
own.add(() => prisma.staffMarketplaceState.deleteMany({ where: ours }), 'trainer offers');
own.add(() => prisma.riderAssignment.deleteMany({ where: ours }), 'rider assignments');
own.add(
  () => prisma.groomInteraction.deleteMany({ where: { groom: { name: { startsWith: 'TestFixture' } }, foal: ours } }),
  'care',
);
own.add(() => prisma.groomAssignment.deleteMany({ where: ours }), 'groom assignments');
own.add(() => prisma.horse.updateMany({ where: ours, data: { customBarnId: null } }), 'horses out of barns');
own.add(() => prisma.customBarn.deleteMany({ where: ours }), 'barns');
own.add(() => prisma.horse.deleteMany({ where: { id: { in: extraHorseIds } } }), 'extra horses');
afterAll(async () => {
  await own.run();
  await fixtures.cleanup.run();
}, 60_000);

async function makeCase(showType = 'ridden') {
  const c = await fixtures.makeCase(showType);
  userIds.push(c.player.id);
  return c;
}

/** `c`'s horse stands in a barn of its player's. */
async function putInBarn(c, ...horses) {
  await prisma.user.update({ where: { id: c.player.id }, data: { customBarnSlots: 1 } });
  const barn = await prisma.customBarn.create({ data: { userId: c.player.id, name: `Barn ${uid()}` } });
  await prisma.horse.updateMany({
    where: { id: { in: horses.map(horse => horse.id) } },
    data: { customBarnId: barn.id },
  });
  return barn;
}

const assignRider = (c, rider, horse = c.horse) =>
  send(c, 'post', '/api/v1/riders/assignments', { riderId: rider.id, horseId: horse.id });
const assignGroom = (c, groom, horse = c.horse) =>
  send(c, 'post', '/api/v1/groom-assignments', { groomId: groom.id, horseId: horse.id, replacePrimary: true });
const deleteBarn = (c, barn) => send(c, 'delete', `/api/v1/custom-barns/${barn.id}`);
const takeOutOfBarn = (c, horse) => send(c, 'delete', `/api/v1/custom-barns/horses/${horse.id}`);

const barnOf = async horse =>
  (await prisma.horse.findUnique({ where: { id: horse.id }, select: { customBarnId: true } })).customBarnId;
const activeRiders = horse =>
  prisma.riderAssignment
    .findMany({ where: { horseId: horse.id, isActive: true }, select: { riderId: true } })
    .then(rows => rows.map(row => row.riderId));
const activeGrooms = horse =>
  prisma.groomAssignment
    .findMany({ where: { foalId: horse.id, isActive: true }, select: { groomId: true } })
    .then(rows => rows.map(row => row.groomId));

describe('a barn and the staff of its horses', () => {
  it(
    'assigning a rider while the barn is deleted',
    async () => {
      const c = await makeCase();
      const barn = await putInBarn(c, c.horse);
      const rider = await makeSpareRider(c.player);

      const race = await overlap(
        riderRow(rider.id),
        () => assignRider(c, rider),
        () => deleteBarn(c, barn),
      );

      expect([race.first.status, race.second.status]).toEqual([201, 200]);
      expect(race.secondWhileHeld).toBe('queued');
      expect(await activeRiders(c.horse)).toEqual([rider.id]);
      expect(await prisma.customBarn.count({ where: { id: barn.id } })).toBe(0);
      expect(await barnOf(c.horse)).toBeNull();
    },
    caseTimeout,
  );

  it(
    'assigning a groom while the barn is deleted',
    async () => {
      const c = await makeCase();
      const barn = await putInBarn(c, c.horse);
      const groom = await makeSpareGroom(c.player);

      const race = await overlap(
        groomRow(groom.id),
        () => assignGroom(c, groom),
        () => deleteBarn(c, barn),
      );

      expect([race.first.status, race.second.status]).toEqual([201, 200]);
      expect(race.secondWhileHeld).toBe('queued');
      expect(await activeGrooms(c.horse)).toEqual([groom.id]);
      expect(await barnOf(c.horse)).toBeNull();
    },
    caseTimeout,
  );

  it(
    'assigning a rider while the horse is taken out of its barn',
    async () => {
      const c = await makeCase();
      const barn = await putInBarn(c, c.horse);
      const rider = await makeSpareRider(c.player);

      const race = await overlap(
        riderRow(rider.id),
        () => assignRider(c, rider),
        () => takeOutOfBarn(c, c.horse),
      );

      expect([race.first.status, race.second.status]).toEqual([201, 200]);
      expect(race.secondWhileHeld).toBe('queued');
      expect(await activeRiders(c.horse)).toEqual([rider.id]);
      expect(await barnOf(c.horse)).toBeNull();
      expect(await prisma.customBarn.count({ where: { id: barn.id } })).toBe(1);
    },
    caseTimeout,
  );

  it(
    'letting a rider of two horses go while their barn is deleted',
    async () => {
      const c = await makeCase();
      const second = await createTestHorse(
        prisma,
        {
          name: `${prefix}-${uid()}`,
          sex: 'Mare',
          dateOfBirth: competitionDateOfBirth(7),
          age: 7,
          userId: c.player.id,
        },
        extraHorseIds,
      );
      await prisma.riderAssignment.create({
        data: { riderId: c.rider.id, horseId: second.id, userId: c.player.id, isActive: true },
      });
      const [lower, higher] = [c.horse, second].sort((a, b) => a.id - b.id);
      const barn = await putInBarn(c, lower, higher);
      await storeAfter(lower, higher);

      const race = await inStoredOrder(async () => {
        // What the case stands on: asked for no order, the barn's horses come higher one first.
        const unordered = await prisma.$queryRaw`
          SELECT "id" FROM "horses" WHERE "userId" = ${c.player.id} AND "customBarnId" = ${barn.id}`;
        expect(unordered.map(row => row.id)).toEqual([higher.id, lower.id]);
        return overlap(
          horseRowLock(lower.id),
          () => send(c, 'delete', `/api/v1/riders/${c.rider.id}/dismiss`),
          () => deleteBarn(c, barn),
        );
      });

      expect([race.first.status, race.second.status]).toEqual([200, 200]);
      expect(race.secondWhileHeld).toBe('queued');
      expect(await prisma.riderAssignment.count({ where: { riderId: c.rider.id, isActive: true } })).toBe(0);
      expect([await barnOf(lower), await barnOf(higher)]).toEqual([null, null]);
    },
    caseTimeout,
  );

  it(
    'two barns built at once with one slot make one barn',
    async () => {
      const c = await makeCase();
      await prisma.user.update({ where: { id: c.player.id }, data: { customBarnSlots: 1 } });
      const build = () => send(c, 'post', '/api/v1/custom-barns', { name: `Barn ${uid()}` });

      const race = await overlap(
        tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${c.player.id} FOR UPDATE`,
        build,
        build,
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect([race.first.status, race.second.status].sort()).toEqual([201, 403]);
      expect(await prisma.customBarn.count({ where: { userId: c.player.id } })).toBe(1);
    },
    caseTimeout,
  );
});

/**
 * Runs `run` with the app's database sessions using no index, so a statement that asks for no
 * order meets rows in the order they are stored. With an index in use the planner picks the order,
 * and the case of the rider with two horses would pass by luck.
 */
async function inStoredOrder(run) {
  await setIndexUse('off');
  try {
    return await run();
  } finally {
    await setIndexUse('on');
  }
}

/** Sets `value` on every session of the app's pool: each is held until all of them have it. */
async function setIndexUse(value) {
  const size = (await appPoolSessionPids(prisma)).length;
  let waiting = size;
  let allSet;
  const everyoneSet = new Promise(resolve => {
    allSet = resolve;
  });
  const setOne = async tx => {
    await tx.$queryRaw`
      SELECT set_config('enable_indexscan', ${value}, false),
             set_config('enable_indexonlyscan', ${value}, false),
             set_config('enable_bitmapscan', ${value}, false),
             set_config('synchronize_seqscans', ${value}, false)`;
    waiting -= 1;
    if (waiting === 0) {
      allSet();
    }
    await everyoneSet;
  };
  await Promise.all(
    Array.from({ length: size }, () => prisma.$transaction(setOne, { maxWait: 10_000, timeout: 20_000 })),
  );
}

/** Rewrites `horse` until its row is stored after `other`'s. */
async function storeAfter(horse, other) {
  for (let tries = 0; tries < 50; tries += 1) {
    const [{ after }] = await prisma.$queryRaw`
      SELECT a."ctid" > b."ctid" AS "after" FROM "horses" a, "horses" b
      WHERE a."id" = ${horse.id} AND b."id" = ${other.id}`;
    if (after) {
      return;
    }
    await prisma.horse.update({ where: { id: horse.id }, data: { updatedAt: new Date() } });
  }
  throw new Error('The lower horse could not be stored after the higher one');
}

describe('hiring a trainer onto a horse', () => {
  it(
    'while another trainer is assigned to that horse',
    async () => {
      const c = await makeCase();
      const trainer = await prisma.trainer.create({
        data: {
          firstName: 'TestFixture',
          lastName: `83sgo-${uid()}`,
          personality: 'focused',
          speciality: 'Dressage',
          userId: c.player.id,
        },
      });
      const marketplaceId = `mid-${uid()}`;
      const offer = {
        marketplaceId,
        firstName: 'Offer',
        lastName: `83sgo-${uid()}`,
        personality: 'patient',
        skillLevel: 'expert',
        speciality: 'Dressage',
        sessionRate: 50,
        experience: 5,
        bio: 'fixture',
      };
      await prisma.staffMarketplaceState.create({
        data: { userId: c.player.id, staffType: 'trainer', offers: [offer], refreshCount: 0 },
      });

      const race = await overlap(
        tx => tx.$queryRaw`SELECT "id" FROM "trainers" WHERE "id" = ${trainer.id} FOR UPDATE`,
        () => send(c, 'post', '/api/v1/trainers/assignments', { trainerId: trainer.id, horseId: c.horse.id }),
        () => send(c, 'post', '/api/v1/trainers/marketplace/hire', { marketplaceId, horseId: c.horse.id }),
      );

      expect([race.first.status, race.second.status]).toEqual([201, 201]);
      expect(race.secondWhileHeld).toBe('queued');
      // The hire came second, so its trainer has the horse and the other stepped down.
      const active = await prisma.trainerAssignment.findMany({ where: { horseId: c.horse.id, isActive: true } });
      expect(active.map(row => row.trainerId)).toEqual([race.second.body.data.trainer.id]);
      expect(await prisma.trainer.count({ where: { userId: c.player.id, retired: false } })).toBe(2);
    },
    caseTimeout,
  );
});

describe('Conformation results and a groom who now works for another player', () => {
  /** `entrant`'s horse is entered with a groom who then left, and whom `keeper` hired. */
  async function groomChangedPlayer() {
    const entrant = await makeCase('conformation');
    const keeper = await makeCase();
    const { groom } = entrant;
    await giveStaffGrowthProfile(prisma, 'groom', groom.id, []);
    await prisma.groomEngagement.create({
      data: { groomId: groom.id, userId: entrant.player.id, startedAt: new Date() },
    });
    expect((await enter(entrant)).status).toBe(201);
    expect((await send(entrant, 'post', `/api/v1/grooms/${groom.id}/release`)).status).toBe(200);
    const hired = await send(keeper, 'post', '/api/v1/groom-marketplace/free-agents/hire', { groomId: groom.id });
    expect(hired.status).toBe(201);
    expect((await assignGroom(keeper, groom)).status).toBe(201);
    const settleAt = new Date(entrant.show.closeDate.getTime() + 1000);
    return {
      entrant,
      keeper,
      groom,
      /** The results, with a failure (a deadlock included) as an answer. */
      results: () =>
        executeConformationShow(entrant.show.id, { now: settleAt }).then(
          placings => placings.map(placing => placing.horseId),
          error => error.message,
        ),
    };
  }

  const growthOf = groom => tx =>
    tx.$queryRaw`SELECT "groomId" FROM "groom_growth_profiles" WHERE "groomId" = ${groom.id} FOR UPDATE`;
  const showsOf = async groom =>
    (await prisma.groomGrowthProfile.findUnique({ where: { groomId: groom.id } })).showsAtLevel;

  it(
    'the new player grooms a horse while the results come in',
    async () => {
      const { entrant, keeper, groom, results } = await groomChangedPlayer();

      const race = await overlap(
        growthOf(groom),
        () => send(keeper, 'post', `/api/v1/grooms/care/${keeper.horse.id}/groom`),
        results,
      );

      expect({ care: race.first.status, results: race.second }).toEqual({ care: 200, results: [entrant.horse.id] });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await prisma.groomInteraction.count({ where: { groomId: groom.id, foalId: keeper.horse.id } })).toBe(1);
      expect(await showsOf(groom)).toBe(1);
    },
    caseTimeout,
  );

  it(
    'the new player pays the groom while the results come in',
    async () => {
      const { entrant, keeper, groom, results } = await groomChangedPlayer();
      // On staff for longer than this week, so this week's pay is due.
      await prisma.groomEngagement.updateMany({
        where: { groomId: groom.id, endedAt: null },
        data: { startedAt: longAgo },
      });

      const race = await overlap(growthOf(groom), results, () =>
        send(keeper, 'post', `/api/v1/groom-salaries/grooms/${groom.id}/pay`, { price: rookieWeek }),
      );

      expect({ results: race.first, paid: race.second.status }).toEqual({ results: [entrant.horse.id], paid: 200 });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await showsOf(groom)).toBe(1);
      expect(
        await prisma.groomSalaryPayment.count({
          where: { groomId: groom.id, userId: keeper.player.id, status: 'paid', paymentType: 'weeklySalary' },
        }),
      ).toBe(1);
    },
    caseTimeout,
  );
});
