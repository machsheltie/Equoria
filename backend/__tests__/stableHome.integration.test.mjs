/**
 * Equoria-7ho8q.3: GET /api/v1/stable-home. Tonight's breedable mares, and the shows her
 * horses are entered in (Equoria-7ho8q.6.2; the Almanac, Q-DESK-1108 A). Real database,
 * real auth and CSRF, real breeding rules. The statement counts use a real Prisma client
 * with query-event logging (no mocks).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma, { PrismaClient } from '../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from './helpers/queryEventRecorder.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { validateBreedingPair } from '../modules/horses/index.mjs';
import { getStableHome } from '../app/queries/stableHomeQuery.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
const breedIds = [];
const tag = () => randomBytes(5).toString('hex');

/** 10:00 PM Eastern on an ordinary evening. */
const evening = new Date('2027-01-21T03:00:00Z');

async function makePlayer() {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      email: `testfixture-stablehome-${suffix}@test.com`,
      username: `TestFixture-stablehome-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Stable',
      lastName: 'Home',
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return user;
}

/** A fed, vetted mare of 8, unless told otherwise. */
async function makeHorse(owner, label, extra = {}, now = evening) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-${label}-${tag()}`,
      sex: 'Mare',
      age: 8,
      dateOfBirth: birthDateForAge(8, now),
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

async function signIn(user) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return path =>
    request(app)
      .get(path)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
}

/** A show that has not run, with one entry for each [horse, entrant]. */
async function makeShow(entries, extra = {}) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-stablehome-${tag()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: new Date('2027-01-24T03:00:00Z'),
      status: 'open',
      ...extra,
    },
  });
  showIds.push(show.id);
  await prisma.showEntry.createMany({
    data: entries.map(([horse, entrant]) => ({
      showId: show.id,
      horseId: horse.id,
      userId: entrant.id,
      feePaid: 7,
    })),
  });
  return show;
}

/** The line the read sends for `show`. */
const showLine = (show, horseCount, discipline = show.discipline) => ({
  showId: show.id,
  name: show.name,
  discipline,
  showType: show.showType,
  runDate: show.runDate,
  horseCount,
});

beforeAll(() => {
  // Registered in order: results go with their shows; horses restrict their owner.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { damId: { in: horseIds } } }), 'stud requests');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
});

afterAll(() => cleanup.run(), 60_000);

describe("tonight's breedable mares", () => {
  it('lists exactly the mares the breeding rules accept and no stud request holds', async () => {
    const now = new Date();
    const player = await makePlayer();
    const mare = (label, extra) => makeHorse(player, label, extra, now);
    const profileless = await prisma.breed.create({
      data: { name: `TestFixture-breed-${tag()}` },
    });
    breedIds.push(profileless.id);

    const breedable = {
      grown: await mare('grown'),
      justThree: await mare('justThree', { age: 3, dateOfBirth: birthDateForAge(3, now) }),
      twenty: await mare('twenty', { age: 20, dateOfBirth: birthDateForAge(20, now) }),
      rested: await mare('rested', { lastBredDate: gameCalendarDate(now, -7) }),
    };
    const refused = {
      two: await mare('two', { age: 2, dateOfBirth: birthDateForAge(2, now) }),
      retired: await mare('retired', { age: 21, dateOfBirth: birthDateForAge(21, now) }),
      injured: await mare('injured', { healthStatus: 'Injured' }),
      inFoal: await mare('inFoal', { inFoalSinceDate: now }),
      resting: await mare('resting', { lastBredDate: gameCalendarDate(now, -6) }),
      breedless: await mare('breedless', { breedId: null }),
      profileless: await mare('profileless', { breedId: profileless.id }),
      otherStallion: await mare('otherStallion', { sex: 'Stallion' }),
    };
    const held = await mare('held');
    const released = await mare('released');
    const stallion = await mare('stallion', { sex: 'Stallion' });
    const studRequest = (dam, status) =>
      prisma.breedingRecord.create({
        data: {
          kind: 'privateStud',
          status,
          fee: 0,
          sireId: stallion.id,
          damId: dam.id,
          mareOwnerId: player.id,
          stallionOwnerId: player.id,
          sireName: stallion.name,
          damName: dam.name,
          mareOwnerName: player.username,
          stallionOwnerName: player.username,
        },
      });
    await studRequest(held, 'PENDING');
    await studRequest(released, 'DECLINED');

    const { breedableMareIds } = await getStableHome(player.id);
    expect(breedableMareIds).toEqual([...Object.values(breedable), released].map(({ id }) => id).sort((a, b) => a - b));

    // The same answer as the check every breeding path makes, mare by mare.
    for (const dam of [...Object.values(breedable), released, held]) {
      expect(await validateBreedingPair({ sire: stallion, dam })).toEqual({ ok: true });
    }
    for (const dam of Object.values(refused)) {
      const sire = { ...stallion, breedId: dam.breedId };
      expect(await validateBreedingPair({ sire, dam })).toMatchObject({ ok: false });
    }
  });

  it("lists a sold mare for the buyer and no longer for the seller, and nobody else's", async () => {
    const seller = await makePlayer();
    const buyer = await makePlayer();
    const sold = await makeHorse(seller, 'sold');
    const kept = await makeHorse(seller, 'kept');
    const bought = await makeHorse(buyer, 'bought');
    const maresOf = async player => (await getStableHome(player.id, evening)).breedableMareIds;
    expect(await maresOf(seller)).toEqual([sold.id, kept.id]);

    await prisma.horse.update({ where: { id: sold.id }, data: { userId: buyer.id } });

    expect(await maresOf(seller)).toEqual([kept.id]);
    expect(await maresOf(buyer)).toEqual([sold.id, bought.id]);
  });
});

it('answers a player with no horses with two empty lists, and nothing else', async () => {
  const player = await makePlayer();
  expect(await getStableHome(player.id, evening)).toEqual({ breedableMareIds: [], enteredShows: [] });
});

describe('the shows her horses are entered in', () => {
  it('counts two horses in one show in one line, soonest first', async () => {
    const player = await makePlayer();
    const first = await makeHorse(player, 'first');
    const second = await makeHorse(player, 'second');
    const later = await makeShow([[first, player]], { runDate: new Date('2027-01-26T03:00:00Z') });
    const sooner = await makeShow([
      [first, player],
      [second, player],
    ]);

    const { enteredShows } = await getStableHome(player.id, evening);
    expect(enteredShows).toEqual([showLine(sooner, 2), showLine(later, 1)]);
  });

  it('lists only shows still open, an open one past its close among them', async () => {
    const player = await makePlayer();
    const horse = await makeHorse(player, 'entrant');
    // Closed yesterday and waiting for the 3:00 AM run: not run yet.
    const waiting = await makeShow([[horse, player]], {
      runDate: new Date('2027-01-20T23:00:00Z'),
      closeDate: new Date('2027-01-20T23:00:00Z'),
    });
    // closed is how a Parade or Conformation Show held for broken data is stored.
    for (const status of ['closed', 'executing', 'completed', 'quarantined', 'cancelled']) {
      await makeShow([[horse, player]], { status });
    }

    expect((await getStableHome(player.id, evening)).enteredShows).toEqual([showLine(waiting, 1)]);
  });

  it('counts her own entries only, and lists no show that only others entered', async () => {
    const player = await makePlayer();
    const other = await makePlayer();
    const own = await makeHorse(player, 'own');
    const theirs = await makeHorse(other, 'theirs');
    const shared = await makeShow([
      [own, player],
      [theirs, other],
    ]);
    await makeShow([[theirs, other]]);

    expect((await getStableHome(player.id, evening)).enteredShows).toEqual([showLine(shared, 1)]);
  });

  it('keeps the entry of a horse since sold with the player who entered it, and drops a gone horse', async () => {
    const seller = await makePlayer();
    const buyer = await makePlayer();
    const sold = await makeHorse(seller, 'sold');
    const gone = await makeHorse(seller, 'gone');
    const show = await makeShow([
      [sold, seller],
      [gone, seller],
    ]);
    await prisma.horse.update({ where: { id: sold.id }, data: { userId: buyer.id } });

    expect((await getStableHome(seller.id, evening)).enteredShows).toEqual([showLine(show, 2)]);
    expect((await getStableHome(buyer.id, evening)).enteredShows).toEqual([]);

    await prisma.horse.delete({ where: { id: gone.id } });
    expect((await getStableHome(seller.id, evening)).enteredShows).toEqual([showLine(show, 1)]);
  });

  it('names the discipline as the player reads it, and the two show types by their names', async () => {
    const player = await makePlayer();
    const horse = await makeHorse(player, 'entrant');
    const on = day => ({ runDate: new Date(`2027-01-${day}T03:00:00Z`) });
    const entered = [[horse, player]];
    const spelledAsCode = await makeShow(entered, { ...on(22), discipline: 'show-jumping' });
    const unknown = await makeShow(entered, { ...on(23), discipline: 'retiredCodeName' });
    const conformation = await makeShow(entered, {
      ...on(24),
      discipline: 'Conformation',
      showType: 'conformation',
    });
    const parade = await makeShow(entered, { ...on(25), showType: 'parade' });

    expect((await getStableHome(player.id, evening)).enteredShows).toEqual([
      showLine(spelledAsCode, 1, 'Show Jumping'),
      showLine(unknown, 1, 'Another Discipline'),
      showLine(conformation, 1, 'Conformation Show'),
      showLine(parade, 1, 'Parade'),
    ]);
  });
});

describe('GET /api/v1/stable-home', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get('/api/v1/stable-home').set('Origin', ORIGIN);
    expect(res.status).toBe(401);
  });

  it("answers the signed-in player's own horses only, whatever player the request names", async () => {
    const now = new Date();
    const player = await makePlayer();
    const other = await makePlayer();
    const own = await makeHorse(player, 'own', {}, now);
    const theirs = await makeHorse(other, 'theirs', {}, now);
    const show = await makeShow(
      [
        [own, player],
        [theirs, other],
      ],
      { stagedOrdering: [{ horseId: own.id, score: 41.5 }] },
    );
    const get = await signIn(player);

    for (const path of ['', `?userId=${other.id}`, `?id=${other.id}&playerId=${other.id}`]) {
      const res = await get(`/api/v1/stable-home${path}`);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body.data).toEqual({
        breedableMareIds: [own.id],
        enteredShows: [{ ...showLine(show, 1), runDate: show.runDate.toISOString() }],
      });
      expect(JSON.stringify(res.body)).not.toContain('scoreInputs');
    }
  });
});

describe('database reads', () => {
  it('runs the same statements for 1 horse and for 40, and never reads scoreInputs', async () => {
    const observed = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
      log: [{ emit: 'event', level: 'query' }],
      errorFormat: 'minimal',
    });
    try {
      const recorder = createQueryEventRecorder(observed);
      const statementsFor = async (size, shows) => {
        const player = await makePlayer();
        const herd = [];
        for (let i = 0; i < size; i += 1) {
          herd.push(await makeHorse(player, `herd${i}`));
        }
        for (let s = 0; s < shows; s += 1) {
          await makeShow(herd.filter((_, i) => i % shows === s).map(horse => [horse, player]));
        }
        const { result, statements } = await recorder.measure(() => getStableHome(player.id, evening, observed));
        expect(result.breedableMareIds).toHaveLength(size);
        expect(result.enteredShows).toHaveLength(shows);
        return statements;
      };
      const small = await statementsFor(1, 1);
      const large = await statementsFor(40, 8);
      expect(large).toHaveLength(small.length);
      expect(small).toHaveLength(4);
      expect([...small, ...large].join('\n')).not.toContain('scoreInputs');
    } finally {
      await observed.$disconnect();
    }
  }, 60_000);
});
