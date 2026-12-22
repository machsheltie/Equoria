/**
 * Equoria-7ho8q.3: GET /api/v1/stable-home (owner ruling Q-DESK-848 A). Last night's
 * standouts for the three stall openings, and tonight's breedable mares. Real database,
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
import { getStableHome, lastNightStart } from '../app/queries/stableHomeQuery.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
const breedIds = [];
const tag = () => randomBytes(5).toString('hex');

/** 10:00 PM Eastern on an ordinary evening, and the 3:00 AM show run before it. */
const evening = new Date('2027-01-21T03:00:00Z');
const showRun = new Date('2027-01-20T08:00:05Z');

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

async function makeResult(horse, entrant, placement, points, runDate = showRun, extra = {}) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-stablehome-${tag()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate,
      status: 'completed',
    },
  });
  showIds.push(show.id);
  return prisma.competitionResult.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      score: 50,
      placement,
      discipline: show.discipline,
      runDate,
      showName: show.name,
      prizeWon: 0,
      horsePointsAwarded: points,
      entrantUserId: entrant.id,
      ...extra,
    },
  });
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

const honors = ({ openings }) => openings.map(({ id, rank, points }) => [id, rank, points]);

beforeAll(() => {
  // Registered in order: results go with their shows; horses restrict their owner.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { damId: { in: horseIds } } }), 'stud requests');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
});

afterAll(() => cleanup.run(), 60_000);

describe("last night's standouts", () => {
  it('ranks by the total Horse Points of the night, so several seconds beat one first', async () => {
    const player = await makePlayer();
    const oneFirst = await makeHorse(player, 'oneFirst');
    const twoSeconds = await makeHorse(player, 'twoSeconds');
    const third = await makeHorse(player, 'third');
    const fourth = await makeHorse(player, 'fourth');
    await makeResult(oneFirst, player, 1, 30);
    await makeResult(twoSeconds, player, 2, 20);
    await makeResult(twoSeconds, player, 2, 20);
    await makeResult(third, player, 3, 10);
    await makeResult(fourth, player, 3, 5);

    const home = await getStableHome(player.id, evening);
    expect(honors(home)).toEqual([
      [twoSeconds.id, 1, 40],
      [oneFirst.id, 2, 30],
      [third.id, 3, 10],
    ]);
    expect(home.openings[0]).toEqual({
      id: twoSeconds.id,
      name: twoSeconds.name,
      sex: 'Mare',
      age: 8,
      breed: 'Thoroughbred',
      imageUrl: twoSeconds.imageUrl,
      rank: 1,
      points: 40,
    });
  });

  it('breaks a tie by the better best placing, then by name', async () => {
    const player = await makePlayer();
    const zinnia = await makeHorse(player, 'zinnia');
    const aster = await makeHorse(player, 'aster');
    const better = await makeHorse(player, 'zzBetter');
    await makeResult(zinnia, player, 3, 10);
    await makeResult(zinnia, player, 3, 10);
    await makeResult(aster, player, 3, 20);
    await makeResult(better, player, 5, 0);
    await makeResult(better, player, 2, 20);

    expect(honors(await getStableHome(player.id, evening))).toEqual([
      [better.id, 1, 20],
      [aster.id, 2, 20],
      [zinnia.id, 3, 20],
    ]);
  });

  it('lets the best finish lead, with its points, when nobody placed in the top three', async () => {
    const player = await makePlayer();
    const ninth = await makeHorse(player, 'ninth');
    const fifth = await makeHorse(player, 'fifth');
    await makeResult(ninth, player, 9, 0);
    await makeResult(fifth, player, 5, null);

    expect(honors(await getStableHome(player.id, evening))).toEqual([
      [fifth.id, 1, 0],
      [ninth.id, 2, 0],
    ]);
  });

  it('leaves out a withdrawn entry', async () => {
    const player = await makePlayer();
    const withdrawn = await makeHorse(player, 'withdrawn');
    await makeResult(withdrawn, player, null, 0, showRun, { scoreInputs: { withdrawn: true } });

    expect(honors(await getStableHome(player.id, evening))).toEqual([[withdrawn.id, null, null]]);
  });

  it('leaves out a sold horse, for the seller and for the buyer', async () => {
    const seller = await makePlayer();
    const buyer = await makePlayer();
    const sold = await makeHorse(seller, 'sold');
    const kept = await makeHorse(seller, 'kept');
    await makeResult(sold, seller, 1, 30);
    await makeResult(kept, seller, 3, 10);
    await prisma.horse.update({ where: { id: sold.id }, data: { userId: buyer.id } });

    expect(honors(await getStableHome(seller.id, evening))).toEqual([[kept.id, 1, 10]]);
    // The buyer did not enter her: a resident in the new stable, not a standout.
    expect(honors(await getStableHome(buyer.id, evening))).toEqual([[sold.id, null, null]]);
  });
});

describe('when last night begins', () => {
  it.each([
    // [night, just before 3:00 AM Eastern, that 3:00 AM, the 3:00 AM a day earlier]
    ['an ordinary night', '2027-01-20T07:59:59.999Z', '2027-01-20T08:00:00Z', '2027-01-19T08:00:00Z'],
    ['the night the clocks go forward', '2027-03-14T06:59:59.999Z', '2027-03-14T07:00:00Z', '2027-03-13T08:00:00Z'],
    ['the night the clocks go back', '2027-11-07T07:59:59.999Z', '2027-11-07T08:00:00Z', '2027-11-06T07:00:00Z'],
  ])('turns over at exactly 3:00 AM Eastern on %s', async (_night, before, atThree, dayEarlier) => {
    expect(lastNightStart(new Date(before))).toEqual(new Date(dayEarlier));
    expect(lastNightStart(new Date(atThree))).toEqual(new Date(atThree));

    const player = await makePlayer();
    const now = new Date(atThree);
    const nightBefore = await makeHorse(player, 'nightBefore', {}, now);
    const tonight = await makeHorse(player, 'tonight', {}, now);
    const tooOld = await makeHorse(player, 'tooOld', {}, now);
    await makeResult(nightBefore, player, 1, 30, new Date(dayEarlier));
    await makeResult(tonight, player, 2, 20, now);
    await makeResult(tooOld, player, 1, 40, new Date(new Date(dayEarlier).getTime() - 1));
    const ranked = async at => honors(await getStableHome(player.id, at)).filter(([, rank]) => rank !== null);

    expect(await ranked(new Date(before))).toEqual([[nightBefore.id, 1, 30]]);
    expect(await ranked(now)).toEqual([[tonight.id, 1, 20]]);
  });

  it('counts the repeated 1:00 AM hour as still the night before', () => {
    // 1:30 AM twice on 7 November 2027: first on summer time, then on winter time.
    for (const repeated of ['2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z']) {
      expect(lastNightStart(new Date(repeated))).toEqual(new Date('2027-11-06T07:00:00Z'));
    }
  });
});

describe('residents in the spare openings', () => {
  it('fills the openings after one standout, with no rank and no points', async () => {
    const player = await makePlayer();
    const star = await makeHorse(player, 'star');
    const others = [];
    for (let i = 0; i < 4; i += 1) {
      others.push((await makeHorse(player, `other${i}`)).id);
    }
    await makeResult(star, player, 2, 20);

    const { openings } = await getStableHome(player.id, evening);
    expect(openings).toHaveLength(3);
    expect(openings[0]).toMatchObject({ id: star.id, rank: 1, points: 20 });
    for (const resident of openings.slice(1)) {
      expect(others).toContain(resident.id);
      expect(resident).toMatchObject({ rank: null, points: null, age: 8 });
    }
    expect(new Set(openings.map(({ id }) => id)).size).toBe(3);
  });

  it('shows the same three all Eastern day when no shows ran, and others on other days', async () => {
    const player = await makePlayer();
    for (let i = 0; i < 8; i += 1) {
      await makeHorse(player, `resident${i}`);
    }
    const shownAt = async at => (await getStableHome(player.id, new Date(at))).openings.map(({ id }) => id).join();

    const firstMinute = await shownAt('2027-01-20T05:00:00Z');
    expect(firstMinute.split(',')).toHaveLength(3);
    expect(await shownAt('2027-01-20T18:00:00Z')).toBe(firstMinute);
    expect(await shownAt('2027-01-21T04:59:59Z')).toBe(firstMinute);

    const picks = new Set();
    for (let day = 10; day < 20; day += 1) {
      picks.add(await shownAt(`2027-02-${day}T18:00:00Z`));
    }
    expect(picks.size).toBeGreaterThan(1);
  });

  it('gives a stable of two horses two openings, and an empty stable none', async () => {
    const pair = await makePlayer();
    await makeHorse(pair, 'one');
    await makeHorse(pair, 'two');
    expect((await getStableHome(pair.id, evening)).openings).toHaveLength(2);

    const empty = await makePlayer();
    expect(await getStableHome(empty.id, evening)).toEqual({ openings: [], breedableMareIds: [] });
  });
});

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
    await makeResult(own, player, 2, 20, now, { scoreInputs: { base: 41.5 } });
    await makeResult(theirs, other, 1, 30, now);
    const get = await signIn(player);

    for (const path of ['', `?userId=${other.id}`, `?id=${other.id}&playerId=${other.id}`]) {
      const res = await get(`/api/v1/stable-home${path}`);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body.data).toEqual({
        openings: [
          {
            id: own.id,
            name: own.name,
            sex: 'Mare',
            age: 8,
            breed: 'Thoroughbred',
            imageUrl: own.imageUrl,
            rank: 1,
            points: 20,
          },
        ],
        breedableMareIds: [own.id],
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
      const statementsFor = async size => {
        const player = await makePlayer();
        for (let i = 0; i < size; i += 1) {
          await makeResult(await makeHorse(player, `herd${i}`), player, i + 1, 0);
        }
        const { result, statements } = await recorder.measure(() => getStableHome(player.id, evening, observed));
        expect(result.breedableMareIds).toHaveLength(size);
        return statements;
      };
      const small = await statementsFor(1);
      const large = await statementsFor(40);
      expect(large).toHaveLength(small.length);
      expect(small.length).toBeLessThanOrEqual(4);
      expect(small.length).toBeGreaterThan(0);
      expect([...small, ...large].join('\n')).not.toContain('scoreInputs');
    } finally {
      await observed.$disconnect();
    }
  }, 60_000);
});
