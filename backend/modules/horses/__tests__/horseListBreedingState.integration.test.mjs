/**
 * Equoria-1sx3d.3: each horse in GET /api/v1/horses carries one breeding state for the
 * Horse Roster (rebuild plan section 4). The first that applies, in this order: inFoal,
 * tooYoung / retired, badHealth, resting, requestWaiting, atStud, breedable; null when
 * none does (the screen shows a dash). A mare is breedable exactly when GET /stable-home
 * lists her. The state is worked out from rows the list already reads.
 *
 * Real database, real app, real breeding rules. The shared client handle is pointed
 * (before the app loads, as in staffRetiredColumnsNeverInSql) at a REAL PrismaClient with
 * query-event logging, so the statements the list sends can be counted. No mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const { default: prisma, PrismaClient } = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { checkedInDeviceCookie } = await import('../../../tests/helpers/staffDeviceFixture.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { deleteUsersInLockOrder } = await import('../../../__tests__/helpers/deleteUsersInLockOrder.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { birthDateForAge } = await import('../../../utils/horseAge.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');

const PREFIX = `TestFixture-1sx3d3-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const breedIds = [];
let seq = 0;

cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { damId: { in: horseIds } } }), 'stud requests');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

async function makePlayer(role = 'user') {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${seq}@example.com`,
      username: `${PREFIX}-${seq}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Roster',
      lastName: 'State',
      emailVerified: true,
      role,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const get = (path, cookie) => {
    const req = request(app).get(path).set('Authorization', `Bearer ${token}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  return { ...user, get };
}

/** A fed, vetted horse of `age` game-years; a Mare unless told otherwise. */
async function makeHorse(owner, label, { age = 8, ...extra } = {}) {
  const now = new Date();
  seq += 1;
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${PREFIX}-${label}-${seq}`,
      sex: 'Mare',
      age,
      dateOfBirth: birthDateForAge(age, now),
      healthStatus: 'Excellent',
      lastFedDate: now,
      lastVettedDate: gameCalendarDate(now),
      userId: owner.id,
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

function studRequest(sire, dam, mareOwner, stallionOwner) {
  return prisma.breedingRecord.create({
    data: {
      kind: 'privateStud',
      status: 'PENDING',
      fee: 0,
      sireId: sire.id,
      damId: dam.id,
      mareOwnerId: mareOwner.id,
      stallionOwnerId: stallionOwner.id,
      sireName: sire.name,
      damName: dam.name,
      mareOwnerName: mareOwner.username,
      stallionOwnerName: stallionOwner.username,
    },
  });
}

async function listById(player, query = '', cookie) {
  const res = await player.get(`/api/v1/horses?limit=200${query}`, cookie);
  expect(res.status).toBe(200);
  return new Map(res.body.data.map(horse => [horse.id, horse]));
}

/** { label: breedingState } for the labelled horses, so a failure names the horse. */
function statesOf(byId, labelled) {
  return Object.fromEntries(
    Object.entries(labelled).map(([label, horse]) => [label, byId.get(horse.id)?.breedingState]),
  );
}

/** One player's herd with a horse for every state, and for ages 2, 3, 20 and 21. */
async function makeHerd() {
  const player = await makePlayer();
  const now = new Date();
  const profileless = await prisma.breed.create({ data: { name: `${PREFIX}-breed-${(seq += 1)}` } });
  breedIds.push(profileless.id);
  const mare = (label, extra) => makeHorse(player, label, extra);
  const stallion = (label, extra) => makeHorse(player, label, { sex: 'Stallion', ...extra });
  const badCare = { healthStatus: 'Injured' };

  const mares = {
    atTwo: await mare('atTwo', { age: 2 }),
    atThree: await mare('atThree', { age: 3 }),
    atTwenty: await mare('atTwenty', { age: 20 }),
    atTwentyOne: await mare('atTwentyOne', { age: 21 }),
    rested: await mare('rested', { lastBredDate: gameCalendarDate(now, -7) }),
    resting: await mare('resting', { lastBredDate: gameCalendarDate(now, -6) }),
    inFoal: await mare('inFoal', { inFoalSinceDate: now }),
    inFoalInBadHealth: await mare('inFoalInBadHealth', { inFoalSinceDate: now, ...badCare }),
    injured: await mare('injured', badCare),
    neverVetted: await mare('neverVetted', { lastVettedDate: null }),
    restingInBadHealth: await mare('restingInBadHealth', { lastBredDate: now, ...badCare }),
    youngInBadHealth: await mare('youngInBadHealth', { age: 2, ...badCare }),
    held: await mare('held'),
    breedless: await mare('breedless', { breedId: null }),
    profileless: await mare('profileless', { breedId: profileless.id }),
  };
  const stallions = {
    atTwo: await stallion('s-atTwo', { age: 2 }),
    atThree: await stallion('s-atThree', { age: 3 }),
    atTwenty: await stallion('s-atTwenty', { age: 20 }),
    atTwentyOne: await stallion('s-atTwentyOne', { age: 21 }),
    injured: await stallion('s-injured', badCare),
    publicStud: await stallion('s-publicStud', { studStatus: 'At Public Stud' }),
    privateStud: await stallion('s-privateStud', { studStatus: 'At Private Stud' }),
    retiredAtStud: await stallion('s-retiredAtStud', { age: 21, studStatus: 'At Public Stud' }),
    injuredAtStud: await stallion('s-injuredAtStud', { studStatus: 'At Public Stud', ...badCare }),
    breedless: await stallion('s-breedless', { breedId: null }),
    profileless: await stallion('s-profileless', { breedId: profileless.id }),
    recentlyBred: await stallion('s-recentlyBred', { lastBredDate: now }),
  };
  // Horses foaled in game are stored Colt or Filly until the nightly pass after they turn 3.
  const youngSexes = {
    colt: await makeHorse(player, 'colt', { sex: 'Colt', age: 2 }),
    filly: await makeHorse(player, 'filly', { sex: 'Filly', age: 2 }),
    oldFilly: await makeHorse(player, 'oldFilly', { sex: 'Filly', age: 21 }),
    grownColt: await makeHorse(player, 'grownColt', { sex: 'Colt', age: 5 }),
    grownFilly: await makeHorse(player, 'grownFilly', { sex: 'Filly', age: 5 }),
  };
  await studRequest(stallions.atThree, mares.held, player, player);
  return { player, mares, stallions, youngSexes };
}

describe('GET /api/v1/horses breedingState', () => {
  it('gives every mare and stallion the first state that applies, including ages 2, 3, 20 and 21', async () => {
    const { player, mares, stallions, youngSexes } = await makeHerd();

    const byId = await listById(player);

    expect(statesOf(byId, mares)).toEqual({
      atTwo: 'tooYoung',
      atThree: 'breedable',
      atTwenty: 'breedable',
      atTwentyOne: 'retired',
      rested: 'breedable',
      resting: 'resting',
      inFoal: 'inFoal',
      inFoalInBadHealth: 'inFoal',
      injured: 'badHealth',
      neverVetted: 'badHealth',
      restingInBadHealth: 'badHealth',
      youngInBadHealth: 'tooYoung',
      held: 'requestWaiting',
      breedless: null,
      profileless: null,
    });
    expect(statesOf(byId, stallions)).toEqual({
      atTwo: 'tooYoung',
      atThree: 'breedable',
      atTwenty: 'breedable',
      atTwentyOne: 'retired',
      injured: 'badHealth',
      publicStud: 'atStud',
      privateStud: 'atStud',
      retiredAtStud: 'retired',
      injuredAtStud: 'badHealth',
      breedless: null,
      profileless: null,
      recentlyBred: 'breedable',
    });
    // Owner ruling 2026-10-23: both sexes breed from 3 to 20. From 3 a colt is a stallion and a
    // filly a mare (Equoria-wa1ze); until then a grown Colt or Filly had no state (null).
    expect(statesOf(byId, youngSexes)).toEqual({
      colt: 'tooYoung',
      filly: 'tooYoung',
      oldFilly: 'retired',
      grownColt: 'breedable',
      grownFilly: 'breedable',
    });
  });

  it('calls breedable exactly the mares GET /stable-home lists', async () => {
    const { player, mares, youngSexes } = await makeHerd();

    const byId = await listById(player);
    const home = await player.get('/api/v1/stable-home');

    expect(home.status).toBe(200);
    const breedableInList = [...byId.values()]
      .filter(horse => horse.sex !== 'Stallion' && horse.breedingState === 'breedable')
      .map(horse => horse.id)
      .sort((a, b) => a - b);
    expect(breedableInList).toEqual(home.body.data.breedableMareIds);
    expect(breedableInList).toEqual(
      [mares.atThree, mares.atTwenty, mares.rested, youngSexes.grownFilly].map(horse => horse.id),
    );
  });

  it('sends the same state on the horse detail read', async () => {
    const { player, mares, stallions } = await makeHerd();

    for (const [horse, state] of [
      [mares.held, 'requestWaiting'],
      [mares.atThree, 'breedable'],
      [stallions.publicStud, 'atStud'],
    ]) {
      const res = await player.get(`/api/v1/horses/${horse.id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.breedingState).toBe(state);
    }
  });

  it('tells nobody but the owner that a request is waiting', async () => {
    const owner = await makePlayer();
    const studOwner = await makePlayer();
    const admin = await makePlayer('admin');
    const held = await makeHorse(owner, 'held');
    const resting = await makeHorse(owner, 'resting', { lastBredDate: new Date() });
    const stud = await makeHorse(studOwner, 'stud', { sex: 'Stallion', studStatus: 'At Private Stud' });
    await studRequest(stud, held, owner, studOwner);

    const cookie = await checkedInDeviceCookie(admin.id);
    const seenByAdmin = await listById(admin, `&userId=${owner.id}`, cookie);

    expect((await listById(owner)).get(held.id).breedingState).toBe('requestWaiting');
    // The admin's list cannot say whether a request holds her, so it says neither
    // 'requestWaiting' nor 'breedable'; what the horse's own row shows is unchanged.
    expect(seenByAdmin.get(held.id).breedingState).toBeNull();
    expect(seenByAdmin.get(held.id).pendingStudRequest).toBeNull();
    expect(seenByAdmin.get(resting.id).breedingState).toBe('resting');
    expect((await listById(studOwner, `&userId=${owner.id}`)).has(held.id)).toBe(false);
  });

  it('reads nothing more for the states: the same statements for 2 horses and for 40', async () => {
    const statementsFor = async size => {
      const player = await makePlayer();
      for (let i = 0; i < size; i += 1) {
        await makeHorse(player, `herd${i}`, { sex: i % 2 === 0 ? 'Mare' : 'Stallion' });
      }
      const { result, statements } = await recorder.measure(() => listById(player));
      expect([...result.values()].map(horse => horse.breedingState)).toEqual(Array(size).fill('breedable'));
      // Signing in also stamps user_presence without waiting for it (stampLastActive in
      // middleware/auth.mjs), so on a busy machine that one write can land inside or outside
      // this window. It is not part of the list; every other statement counts.
      return statements.filter(sql => !sql.startsWith('INSERT INTO "public"."user_presence"'));
    };

    const small = await statementsFor(2);
    const large = await statementsFor(40);

    const tablesRead = statements =>
      statements.flatMap(sql => sql.match(/FROM "public"\."(\w+)"/g) ?? []).map(from => from.split('"')[3]);
    expect(tablesRead(large)).toEqual(tablesRead(small));
    // The list's own reads: the horses with their breed and owner, their results, and the
    // pending stud requests. The breed profiles the rule asks about are already in memory.
    expect(tablesRead(large).filter(table => table === 'breeds')).toHaveLength(1);
    expect(tablesRead(large).filter(table => table === 'breeding_records')).toHaveLength(1);
    expect(tablesRead(large).filter(table => table === 'horses')).toHaveLength(1);
    expect(large).toHaveLength(small.length);
  }, 60_000);
});
