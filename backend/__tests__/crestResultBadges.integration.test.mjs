/**
 * Equoria-e31ko.2: crest badges beside show results (owner ruling Q-DESK-566; design draft
 * CR-13). Real database, real auth and CSRF, real routes, real competition reads. The
 * statement counts use a real Prisma client with query-event logging (no mocks).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma, { PrismaClient } from '../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from './helpers/queryEventRecorder.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';
import { testCrest } from '../modules/users/__tests__/fixtures/crestTestCatalog.mjs';
import { getHorseHistoryCrests, getShowResultCrests } from '../app/queries/crestResultBadgesQuery.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();
const horseIds = [];
const showIds = [];
let viewer;
let entrantA;
let entrantB;
let noCrestEntrant;
let currentOwner;
let observed;
let recorder;
let settledShow;
let payingShow;
let openShow;
let resultOfA;
let resultOfNoCrest;
let resultOfUnknown;
let ownHorse;

async function makePlayer(label, stableCrest) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-crestres-${label}-${suffix}@test.com`,
      username: `TestFixture-crestres-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Badge',
      lastName: label,
      emailVerified: true,
      ...(stableCrest ? { stableCrest } : {}),
    },
  });
  return user;
}

async function makeHorse(owner, label) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-crestres-${label}-${randomBytes(3).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: new Date('2086-01-01T00:00:00Z'),
      age: 8,
      userId: owner.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

async function makeShow(label, extra = {}) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-crestres-${label}-${tag}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: new Date('2091-05-01T10:00:00Z'),
      status: 'completed',
      ...extra,
    },
  });
  showIds.push(show.id);
  return show;
}

const makeResult = (show, horse, placement, entrantUserId) =>
  prisma.competitionResult.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      score: 80 - placement,
      placement,
      discipline: show.discipline,
      runDate: show.runDate,
      showName: show.name,
      prizeWon: 0,
      entrantUserId,
    },
  });

const get = (path, token = viewer.token) =>
  request(app)
    .get(`/api/v1/crest-badges${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', viewer.csrf.cookieHeader)
    .set('X-CSRF-Token', viewer.csrf.csrfToken);

const crestStatements = (statements, tables) =>
  statements.filter(sql => tables.some(table => new RegExp(`"${table}"`).test(sql)));

beforeAll(async () => {
  const users = [];
  const player = async (label, crest) => {
    const user = await makePlayer(label, crest);
    users.push(user);
    return user;
  };
  const viewerUser = await player('viewer', null);
  entrantA = await player('entrantA', { ...testCrest(), grantRef: 'secret-ref', userId: 'secret-id' });
  entrantB = await player('entrantB', { ...testCrest(), shape: 'tshap2' });
  noCrestEntrant = await player('nocrest', null);
  currentOwner = await player('owner', { ...testCrest(), shape: 'tshap2', emblem: 'temb02' });

  const token = generateTestToken({ id: viewerUser.id, email: viewerUser.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  viewer = { user: viewerUser, token, csrf };

  // Horses belong to the current owner (the horse was sold), but the entrants keep the results.
  const soldHorse = await makeHorse(currentOwner, 'sold');
  const secondHorse = await makeHorse(currentOwner, 'second');
  const thirdHorse = await makeHorse(currentOwner, 'third');
  ownHorse = await makeHorse(viewerUser, 'own');

  settledShow = await makeShow('settled');
  payingShow = await makeShow('paying', { stagedOrdering: [{ horseId: soldHorse.id }] });
  openShow = await makeShow('open', { status: 'open' });
  resultOfA = await makeResult(settledShow, soldHorse, 1, entrantA.id);
  resultOfNoCrest = await makeResult(settledShow, secondHorse, 2, noCrestEntrant.id);
  resultOfUnknown = await makeResult(settledShow, thirdHorse, 3, null);
  await makeResult(payingShow, soldHorse, 1, entrantA.id);
  await makeResult(openShow, soldHorse, 1, entrantA.id);
  // The viewer's own horse: shows entered by an earlier owner (entrantB) and by the viewer.
  const earlierOwnerShow = await makeShow('earlier');
  const ownShow = await makeShow('ownshow');
  await makeResult(earlierOwnerShow, ownHorse, 1, entrantB.id);
  await makeResult(ownShow, ownHorse, 2, viewerUser.id);
  await makeResult(payingShow, ownHorse, 2, entrantB.id);
  ownHorse.shows = { earlier: earlierOwnerShow.id, own: ownShow.id };

  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);

  // Registered in order: results, shows, horses, users (horses restrict their owner).
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } }), 'users');
}, 60_000);

afterAll(async () => {
  if (observed) {
    await observed.$disconnect();
  }
  await cleanup.run();
}, 30_000);

describe('GET /crest-badges/show/:showId', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get(`/api/v1/crest-badges/show/${settledShow.id}`).set('Origin', ORIGIN);
    expect([401, 403]).toContain(res.status);
  });

  it("answers the entrant's name and crest, keyed by result id, never the current owner's", async () => {
    const res = await get(`/show/${settledShow.id}`);
    expect(res.status).toBe(200);
    const { crests } = res.body.data;
    expect(Object.keys(crests).sort()).toEqual(
      [resultOfA.id, resultOfNoCrest.id, resultOfUnknown.id].map(String).sort(),
    );
    expect(crests[resultOfA.id].entrantName).toBe(entrantA.username);
    expect(crests[resultOfA.id].crest).toMatchObject({ version: 1, shape: 'tshap1', emblem: 'temb01' });
    // The sold horse is owned by someone else with a different crest; it is not used.
    expect(crests[resultOfA.id].crest.emblem).not.toBe('temb02');
    expect(crests[resultOfNoCrest.id]).toEqual({ entrantName: noCrestEntrant.username, crest: null });
    expect(crests[resultOfUnknown.id]).toEqual({ entrantName: null, crest: null });
  });

  it('carries only the public projection and the entrant name: no ids, emails or stored extras', async () => {
    const res = await get(`/show/${settledShow.id}`);
    const body = JSON.stringify(res.body);
    for (const secret of [
      'secret-ref',
      'secret-id',
      'grantRef',
      entrantA.id,
      currentOwner.id,
      entrantA.email,
      'stableCrest',
    ]) {
      expect(body).not.toContain(secret);
    }
    const entry = res.body.data.crests[resultOfA.id];
    expect(Object.keys(entry).sort()).toEqual(['crest', 'entrantName']);
  });

  it.each([
    ['a show whose placements are still being paid', () => payingShow.id],
    ['a show that is not run yet', () => openShow.id],
    ['a show that does not exist', () => 2_000_000_000],
  ])('answers nothing for %s', async (_label, build) => {
    const res = await get(`/show/${build()}`);
    expect(res.status).toBe(200);
    expect(res.body.data.crests).toEqual({});
  });

  it.each([
    ['a non-numeric id', '/show/abc'],
    ['zero', '/show/0'],
    ['a negative id', '/show/-4'],
    ['an id past the Postgres Int range', '/show/2147483648'],
    ['a decimal', '/show/1.5'],
  ])('refuses %s with 400 badgeScopeInvalid', async (_label, path) => {
    const res = await get(path);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('badgeScopeInvalid');
    expect(res.body.data).toBeUndefined();
  });

  it.each([
    ['a result id the browser made up', () => `/show/${settledShow.id}?resultIds=${resultOfA.id}`],
    ['any other key', () => `/show/${settledShow.id}?page=1`],
    ['an array key', () => `/show/${settledShow.id}?x[]=1`],
  ])('refuses %s with 400 badgeQueryShape', async (_label, build) => {
    const res = await get(build());
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('badgeQueryShape');
  });

  it('runs two crest statements, the same for 1, 30 and 100 results, and for the 101-row cut', async () => {
    const entrants = [entrantA, entrantB, noCrestEntrant];
    // One horse can have one result per show, so a 101-entrant show needs 101 horses.
    const bulkHorses = [];
    for (let index = 0; index < 101; index += 1) {
      bulkHorses.push(await makeHorse(currentOwner, `bulk${index}`));
    }
    const measureShow = async rows => {
      const show = await makeShow(`bulk${rows}`);
      await prisma.competitionResult.createMany({
        data: Array.from({ length: rows }, (_unused, index) => ({
          horseId: bulkHorses[index].id,
          showId: show.id,
          score: 90 - index / 100,
          placement: index + 1,
          discipline: show.discipline,
          runDate: show.runDate,
          showName: show.name,
          prizeWon: 0,
          entrantUserId: entrants[index % entrants.length].id,
        })),
      });
      return recorder.measure(() => getShowResultCrests(show.id, viewer.user.id, { client: observed }));
    };
    const counts = [];
    for (const [rows, expected] of [
      [1, 1],
      [30, 30],
      [100, 100],
      [101, 100],
    ]) {
      const measured = await measureShow(rows);
      expect(Object.keys(measured.result)).toHaveLength(expected);
      counts.push(crestStatements(measured.statements, ['competition_results', 'User']).length);
    }
    // The statement count is fixed: two crest statements whatever the number of rows.
    expect(counts).toEqual([2, 2, 2, 2]);
    const one = await recorder.measure(() => getShowResultCrests(settledShow.id, viewer.user.id, { client: observed }));
    expect(Object.keys(one.result)).toHaveLength(3);
    expect(crestStatements(one.statements, ['competition_results', 'User'])).toHaveLength(2);
    const unsettled = await recorder.measure(() =>
      getShowResultCrests(payingShow.id, viewer.user.id, { client: observed }),
    );
    expect(unsettled.result).toEqual({});
    expect(unsettled.statements).toHaveLength(0);
  });
});

describe('GET /crest-badges/horse/:horseId', () => {
  it("answers each settled show of her own horse's history with that show's entrant, keyed by show id", async () => {
    const res = await get(`/horse/${ownHorse.id}`);
    expect(res.status).toBe(200);
    const { crests } = res.body.data;
    // The show whose placements are still being paid gets nothing.
    expect(Object.keys(crests).sort()).toEqual([ownHorse.shows.earlier, ownHorse.shows.own].map(String).sort());
    expect(crests[ownHorse.shows.earlier]).toMatchObject({ entrantName: entrantB.username });
    expect(crests[ownHorse.shows.earlier].crest).toMatchObject({ shape: 'tshap2' });
    expect(crests[ownHorse.shows.own]).toEqual({ entrantName: viewer.user.username, crest: null });
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(entrantB.id);
    expect(body).not.toContain(viewer.user.id);
  });

  it("is a 404 for another player's horse, the same as for a horse that does not exist", async () => {
    const other = await get(`/horse/${resultOfA.horseId}`);
    const missing = await get('/horse/2000000000');
    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
  });

  it('pages like the owner-only history, and an empty page answers nothing with no further statement', async () => {
    const first = await get(`/horse/${ownHorse.id}?page=1&limit=1`);
    expect(first.status).toBe(200);
    expect(Object.keys(first.body.data.crests).length).toBeLessThanOrEqual(1);
    const beyond = await get(`/horse/${ownHorse.id}?page=9&limit=50`);
    expect(beyond.status).toBe(200);
    expect(beyond.body.data.crests).toEqual({});
    const { result, statements } = await recorder.measure(() =>
      getHorseHistoryCrests(ownHorse.id, { skip: 5000, take: 50 }, { client: observed }),
    );
    expect(result).toEqual({});
    expect(statements).toHaveLength(0);
  });

  it('refuses a bad horse id and any unnamed query key', async () => {
    expect((await get('/horse/abc')).body.code).toBe('badgeScopeInvalid');
    const keyed = await get(`/horse/${ownHorse.id}?showIds=1,2`);
    expect(keyed.status).toBe(400);
    expect(keyed.body.code).toBe('badgeQueryShape');
  });

  it('runs two crest statements for a page', async () => {
    const { result, statements } = await recorder.measure(() =>
      getHorseHistoryCrests(ownHorse.id, { skip: 0, take: 50 }, { client: observed }),
    );
    expect(Object.keys(result)).toHaveLength(2);
    expect(crestStatements(statements, ['competition_results', 'User'])).toHaveLength(2);
  });
});
