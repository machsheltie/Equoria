/**
 * A foal born in the game grows up to breed (Equoria-wa1ze).
 *
 * Foals are born Filly or Colt. Nothing ever changed that, while every breeding and stud rule
 * asks for a Mare or a Stallion, so no horse born in the game could breed. Owner rulings: both
 * sexes breed from 3 to 20 (2026-10-23), and game days are Eastern (2026-10-09).
 *
 * Real foals from the real foaling service, the real routes and the real nightly pass, on the
 * real database. A foal is born N Eastern days ago (the service's own `now`), never re-dated:
 * 21 days old is the day it turns 3, 20 days old is the day before. Each foal holds the age
 * last night's pass stored, and tonight's has not run unless a test runs it, so they are also
 * the state between midnight and the job.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from './helpers/rowLockBarrier.mjs';
import {
  ORIGIN,
  bookStud,
  breedOwnPair,
  makeHorse,
  makePlayer,
  seedPendingRequest,
  sharedBreed,
} from '../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { processHorseBirthdays } from '../utils/horseAgingSystem.mjs';
import { createFoalFromPregnancy } from '../modules/horses/services/foalingService.mjs';
import { writeGrownHorseSexes } from '../modules/horses/services/grownHorseSexes.mjs';
import { lookupHorses } from '../modules/staff/services/horseLookupService.mjs';

const prefix = 'TestFixture-wa1ze';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
let breed;
let player;
let visitor;
let sire;

/** Noon Eastern (or 13:00 / 11:00 across a clock change) `days` game days ago. */
const daysAgo = days => new Date(startOfGameDayIndex(gameDayIndex(new Date()) - days).getTime() + 12 * 60 * 60 * 1000);

async function newPlayer(role) {
  const made = await makePlayer(prefix, role, 100_000);
  userIds.push(made.user.id);
  return made;
}

async function newHorse(owner, sex, overrides = {}) {
  const horse = await makeHorse(prefix, { ownerId: owner.user.id, sex, breedId: breed.id, ...overrides });
  horseIds.push(horse.id);
  return horse;
}

/** A foal born to a real pregnancy `days` Eastern days ago. */
async function foalBorn(days, sex) {
  const dam = await newHorse(player, 'Mare', {
    inFoalSinceDate: daysAgo(days + 7),
    pregnancySireId: sire.id,
    pregnancyFeedingsByTier: {},
  });
  const { foal } = await createFoalFromPregnancy({
    damId: dam.id,
    sireId: sire.id,
    options: { userId: player.user.id, sex, now: daysAgo(days), name: `${prefix}-${sex}${days}` },
  });
  horseIds.push(foal.id);
  await prisma.horse.update({ where: { id: foal.id }, data: { age: Math.floor((days - 1) / 7) } });
  return foal.id;
}

/** The whole stored row, as Postgres holds it. */
async function storedRow(id) {
  const [{ row }] = await prisma.$queryRaw`SELECT to_jsonb(h) AS "row" FROM "horses" h WHERE "id" = ${id}`;
  return row;
}

async function listAtStud(token, horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(`/api/v1/horses/${horseId}/stud-listing`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ studFee: 100, mode: 'public' });
}

async function get(token, path) {
  const res = await request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).set('Origin', ORIGIN);
  expect([path, res.status]).toEqual([path, 200]);
  return res.body;
}

/** Every `sex` a response gives for this horse, wherever in the body it is. */
function sexesSaid(body, id) {
  if (!body || typeof body !== 'object') {
    return [];
  }
  const own = (body.id === id || body.horseId === id) && 'sex' in body ? [body.sex] : [];
  return [...own, ...Object.values(body).flatMap(value => sexesSaid(value, id))];
}

beforeAll(async () => {
  // Registered in order: breeding records and foals go before the horses and players they name.
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { damId: { in: horseIds } } }), 'breeding records');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds }, damId: { not: null } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  breed = await sharedBreed();
  player = await newPlayer('owner');
  visitor = await newPlayer('visitor');
  sire = await newHorse(player, 'Stallion');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('the day before it turns 3', () => {
  it('a filly cannot be bred, and she is still called a Filly', async () => {
    const filly = await foalBorn(20, 'Filly');
    const res = await breedOwnPair(player.token, sire.id, filly);
    expect(res.status).toBe(400);
    expect((await storedRow(filly)).inFoalSinceDate).toBeNull();
    expect(sexesSaid(await get(player.token, `/horses/${filly}`), filly)).toEqual(['Filly']);
  }, 60_000);

  it('a colt cannot sire a foal or be listed at stud, and he is still called a Colt', async () => {
    const colt = await foalBorn(20, 'Colt');
    const mare = await newHorse(player, 'Mare');
    expect((await breedOwnPair(player.token, colt, mare.id)).status).toBe(400);
    expect((await listAtStud(player.token, colt)).status).toBe(400);
    expect((await storedRow(colt)).studStatus).toBe('Not at Stud');
    expect(sexesSaid(await get(player.token, `/horses/${colt}`), colt)).toEqual(['Colt']);
  }, 60_000);
});

describe('the day it turns 3, before the nightly pass has run', () => {
  it('a filly is bred, and a visiting stallion can be booked for her', async () => {
    const own = await foalBorn(21, 'Filly');
    expect(await breedOwnPair(player.token, sire.id, own)).toMatchObject({ status: 200 });
    expect((await storedRow(own)).inFoalSinceDate).not.toBeNull();

    const booked = await foalBorn(21, 'Filly');
    const stud = await newHorse(visitor, 'Stallion', { studStatus: 'At Public Stud', studFee: 100 });
    const res = await bookStud(player.token, stud.id, { damId: booked, expectedStudFee: 100 });
    expect([res.status, res.body.message]).toEqual([200, res.body.message]);
    expect((await storedRow(booked)).pregnancySireId).toBe(stud.id);
  }, 60_000);

  it('a colt sires a foal, stands at stud and is found there', async () => {
    const colt = await foalBorn(21, 'Colt');
    const mare = await newHorse(player, 'Mare');
    expect(await breedOwnPair(player.token, colt, mare.id)).toMatchObject({ status: 200 });

    const listed = await listAtStud(player.token, colt);
    expect([listed.status, listed.body.message]).toEqual([200, listed.body.message]);
    expect(listed.body.data).toMatchObject({ sex: 'Stallion', studFee: 100 });

    const found = await get(visitor.token, `/marketplace/search?atStud=true&horseId=${colt}`);
    expect(sexesSaid(found, colt)).toEqual(['Stallion']);
    expect((await storedRow(colt)).sex).toBe('Colt'); // all of it before the nightly pass
  }, 60_000);

  it('a filly still cannot sire, and a colt still cannot carry', async () => {
    const filly = await foalBorn(21, 'Filly');
    const colt = await foalBorn(21, 'Colt');
    const res = await breedOwnPair(player.token, filly, colt);
    expect([res.status, res.body.message]).toEqual([
      400,
      expect.stringMatching(/^Sire must be a Stallion .* is Mare\)$/),
    ]);
    expect((await listAtStud(player.token, filly)).status).toBe(400);
  }, 60_000);

  it.each([
    ['Filly', 'Mare'],
    ['Colt', 'Stallion'],
  ])(
    'a %s reads %s on every page that says a horse’s sex',
    async (born, grown) => {
      const id = await foalBorn(21, born);
      await prisma.horse.update({ where: { id }, data: { forSale: true, salePrice: 100 } });
      const pages = {
        stable: await get(player.token, '/horses?limit=100'),
        horsePage: await get(player.token, `/horses/${id}`),
        visitedHorsePage: await get(visitor.token, `/horses/${id}/visit`),
        pedigree: await get(visitor.token, `/horses/${id}/pedigree`),
        marketplace: await get(visitor.token, `/marketplace/search?horseId=${id}&sex=${grown}`),
        leaderboardCard: await get(visitor.token, `/leaderboards/horse/${id}`),
        publicProfile: await get(visitor.token, `/users/public/${player.user.username}`),
        ownListings: await get(player.token, '/marketplace/my-listings'),
        trainingList: await get(player.token, `/training/trainable/${player.user.id}`),
        staffLookup: await lookupHorses({ id }, { includeHidden: false }),
      };
      for (const [page, body] of Object.entries(pages)) {
        const said = sexesSaid(body, id);
        expect([page, said.length > 0, [...new Set(said)]]).toEqual([page, true, [grown]]);
      }
    },
    60_000,
  );

  it('the stable page counts her among the mares ready to breed and calls her a Mare', async () => {
    const other = await newPlayer('home');
    const id = await foalBorn(21, 'Filly');
    await prisma.horse.update({ where: { id }, data: { userId: other.user.id } });
    const home = await get(other.token, '/stable-home');
    expect(home.data.breedableMareIds).toEqual([id]);
    // The page's cards take their words from the horse list.
    expect(sexesSaid(await get(other.token, '/horses'), id)).toEqual(['Mare']);
  }, 60_000);
});

describe('the nightly aging pass', () => {
  it('stores the grown sex once, and leaves younger foals and the genes alone', async () => {
    const filly = await foalBorn(21, 'Filly');
    const colt = await foalBorn(21, 'Colt');
    const young = await foalBorn(20, 'Colt');
    const ids = [filly, colt, young];
    const before = await Promise.all(ids.map(storedRow));
    expect(before.map(row => row.sex)).toEqual(['Filly', 'Colt', 'Colt']);
    // A visitor's grown colt outside the pass's horses stays as stored.
    const outside = await newHorse(visitor, 'Colt');

    await processHorseBirthdays({ horseIds: ids, dryRun: true });
    expect((await storedRow(filly)).sex).toBe('Filly');

    expect(await processHorseBirthdays({ horseIds: ids })).toMatchObject({ errors: 0 });
    const after = await Promise.all(ids.map(storedRow));
    expect(after.map(row => row.sex)).toEqual(['Mare', 'Stallion', 'Colt']);
    expect((await storedRow(outside.id)).sex).toBe('Colt');
    // Its birthday is the only other thing the pass writes.
    const rest = ({ sex: _sex, age: _age, updatedAt: _updatedAt, ...row }) => row;
    expect(after.map(rest)).toEqual(before.map(rest));
    expect(after.map(row => row.age)).toEqual([3, 3, 2]);

    await processHorseBirthdays({ horseIds: ids });
    expect(await Promise.all(ids.map(storedRow))).toEqual(after);
  }, 60_000);

  it('catches up a horse whose age was already stored when it was still a filly', async () => {
    const grown = await newHorse(player, 'Filly'); // 5 years old, age stored
    await processHorseBirthdays({ horseIds: [grown.id] });
    expect((await storedRow(grown.id)).sex).toBe('Mare');
  }, 60_000);

  // Staff made them younger on a server that did not change the word.
  it('corrects a horse under 3 still stored as a mare or stallion, and touches no other sex', async () => {
    const aged = (sex, days) =>
      newHorse(player, sex, { dateOfBirth: gameCalendarDate(new Date(), -days), age: Math.floor(days / 7) });
    const ids = [];
    for (const [sex, days] of [
      ['Mare', 20],
      ['Stallion', 20],
      ['Mare', 20],
      ['Mare', 21],
      ['Stallion', 21],
      ['Mare', 21],
    ]) {
      ids.push((await aged(sex, days)).id);
    }
    // The database client refuses any other word; an old row could still hold one.
    await prisma.$executeRaw`UPDATE "horses" SET "sex" = 'Gelding' WHERE "id" = ANY(${[ids[2], ids[5]]}::int[])`;
    const before = await Promise.all(ids.map(storedRow));

    expect(await writeGrownHorseSexes({ horseIds: ids })).toBe(2);
    const after = await Promise.all(ids.map(storedRow));
    const expected = ['Filly', 'Colt', 'Gelding', 'Mare', 'Stallion', 'Gelding'];
    expect(after).toEqual(before.map((row, i) => ({ ...row, sex: expected[i] })));

    expect(await writeGrownHorseSexes({ horseIds: ids })).toBe(0);
    expect(await Promise.all(ids.map(storedRow))).toEqual(after);
  }, 60_000);

  /** A listed stallion `days` old with a pending request from the visitor's own mare. */
  async function askedFor(days) {
    const stallion = await newHorse(player, 'Stallion', {
      dateOfBirth: gameCalendarDate(new Date(), -days),
      age: Math.floor(days / 7),
      studStatus: 'At Private Stud',
      studFee: 250,
    });
    const mare = await newHorse(visitor, 'Mare');
    const asked = await seedPendingRequest({
      sire: stallion,
      dam: mare,
      mareOwner: visitor.user,
      stallionOwner: player.user,
      fee: 250,
    });
    return { id: stallion.id, mareId: mare.id, requestId: asked.id };
  }
  const requestNow = id => prisma.breedingRecord.findUnique({ where: { id } });
  const toldOf = async requestId =>
    (await prisma.notification.findMany({ where: { userId: visitor.user.id, type: 'studRequestDeclined' } })).filter(
      note => note.payload.requestId === requestId,
    ).length;

  it('ends the stud listing of a horse under 3 and declines his requests, once; a 3-year-old keeps his', async () => {
    const young = await askedFor(20);
    const grown = await askedFor(21);
    const outside = await askedFor(20); // not one of the pass's horses
    const horseIdsOfPass = [young.id, grown.id];
    const listing = async id => {
      const { sex, studStatus, studFee } = await storedRow(id);
      return { sex, studStatus, studFee };
    };
    const listed = { sex: 'Stallion', studStatus: 'At Private Stud', studFee: 250 };

    await processHorseBirthdays({ horseIds: horseIdsOfPass, dryRun: true });
    expect(await listing(young.id)).toEqual(listed);

    expect(await processHorseBirthdays({ horseIds: horseIdsOfPass })).toMatchObject({ errors: 0 });
    expect(await listing(young.id)).toEqual({ sex: 'Colt', studStatus: 'Not at Stud', studFee: 0 });
    expect(await requestNow(young.requestId)).toMatchObject({ status: 'DECLINED', declineReason: 'listingChanged' });
    for (const other of [grown, outside]) {
      expect(await listing(other.id)).toEqual(listed);
      expect((await requestNow(other.requestId)).status).toBe('PENDING');
    }

    await processHorseBirthdays({ horseIds: horseIdsOfPass });
    expect(await Promise.all([young, grown, outside].map(row => toldOf(row.requestId)))).toEqual([1, 0, 0]);
  }, 60_000);

  it('waits for the mare owner’s account before it takes the stallion, so both finish', async () => {
    const young = await askedFor(20);
    const accountClient = createBarrierClient();
    try {
      const ownPids = await appPoolSessionPids(prisma);
      let held;
      // What a player's own action locks: their account, then a horse.
      const account = await holdLock(accountClient, async tx => {
        held = tx;
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${visitor.user.id} FOR UPDATE`;
      });
      let passing;
      try {
        passing = processHorseBirthdays({ horseIds: [young.id] });
        await waitForBlockedSessions(accountClient, account.pid, 1, 15_000, { among: ownPids });
        // Taken at once: the pass must not hold him yet.
        await held.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${young.id} FOR UPDATE NOWAIT`;
      } finally {
        await account.release();
      }
      expect(await passing).toMatchObject({ errors: 0 });
      expect((await storedRow(young.id)).studStatus).toBe('Not at Stud');
      expect((await requestNow(young.requestId)).status).toBe('DECLINED');
    } finally {
      await accountClient.$disconnect();
    }
  }, 60_000);
});

describe('the one-time correction of horses already grown', () => {
  it('changes only the sex of those 3 or older, and a second run changes nothing', async () => {
    const sql = readFileSync(
      new URL(
        '../../packages/database/prisma/migrations/20261222760000_grown_horse_sexes/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const grownFilly = await foalBorn(21, 'Filly');
    const oldColt = await newHorse(player, 'Colt');
    const youngFilly = await foalBorn(20, 'Filly');
    const ids = [grownFilly, oldColt.id, youngFilly, sire.id];

    // The real SQL against a private copy of these four rows: a temp "horses" table hides the
    // real one inside this transaction, so no other suite's horses are touched.
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "horses" ON COMMIT DROP AS
        SELECT * FROM "public"."horses" WHERE "id" = ANY(${ids}::int[])`;
      const rows = async () =>
        (await tx.$queryRaw`SELECT to_jsonb(h) AS "row" FROM "horses" h`)
          .map(({ row }) => row)
          .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      const before = await rows();
      expect(before.map(row => row.sex)).toEqual(['Filly', 'Colt', 'Filly', 'Stallion']);

      expect(await tx.$executeRawUnsafe(sql)).toBe(2);
      const after = await rows();
      const expected = ['Mare', 'Stallion', 'Filly', 'Stallion'];
      expect(after).toEqual(before.map((row, i) => ({ ...row, sex: expected[i] })));

      expect(await tx.$executeRawUnsafe(sql)).toBe(0);
      expect(await rows()).toEqual(after);
    });
  }, 60_000);
});
