/**
 * Equoria-e31ko.2: crest badges beside Hall of Fame horses (owner ruling Q-DESK-566; design
 * draft CR-15). Real routes, real Hall of Fame rounds (an inductee made by the real
 * runHallOfFameRounds), real database. Statement counts use a real Prisma client with
 * query-event logging (no mocks).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs runHallOfFameRounds over every
 * player's rows.
 *
 * @gameWideLock exclusive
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
import { getHallOfFameCrests } from '../app/queries/crestHallOfFameBadgesQuery.mjs';
import {
  castHallOfFameVote,
  nominateHorse,
  runHallOfFameRounds,
} from '../modules/community/services/hallOfFameService.mjs';
import { gameCalendarDate, sameGameClockDaysLater, startOfGameWeek } from '../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const HOUR = 3_600_000;
const cleanup = createCleanupTracker();
const horses = [];
const users = [];
let viewer;
let observed;
let recorder;
let inducted;
let nominee;
let unclaimed;
let crestOwner;
let plainOwner;
let buyer;

/** Sunday 00:00 Eastern of a random week in 2091 (never a real week). */
const syntheticWeek = () =>
  startOfGameWeek(new Date(Date.UTC(2091, 0, 10) + Math.floor(Math.random() * 2000) * 7 * 24 * HOUR), 0);

async function makePlayer(label, stableCrest) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-crestHof-${label}-${suffix}@test.com`,
      username: `TestFixture-crestHof-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Hall',
      lastName: label,
      emailVerified: true,
      ...(stableCrest ? { stableCrest } : {}),
    },
  });
  users.push(user);
  return user;
}

async function makeHorse(owner, at) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-crestHof-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(at, -(22 * 7 + 1)),
      age: 22,
      userId: owner.id,
    }),
  });
  horses.push(horse);
  return horse;
}

const get = path =>
  request(app)
    .get(`/api/v1/crest-badges/hall-of-fame${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`)
    .set('Cookie', viewer.csrf.cookieHeader)
    .set('X-CSRF-Token', viewer.csrf.csrfToken);

beforeAll(async () => {
  const viewerUser = await makePlayer('viewer', null);
  crestOwner = await makePlayer('crest', { ...testCrest(), grantRef: 'secret-ref' });
  plainOwner = await makePlayer('plain', null);
  buyer = await makePlayer('buyer', { ...testCrest(), shape: 'tshap2' });
  const voter = await makePlayer('voter', null);
  const token = generateTestToken({ id: viewerUser.id, email: viewerUser.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  viewer = { user: viewerUser, token, csrf };

  // An inductee, made by the real rounds: week N's nominations, voted in week N+1, closed at its end.
  const weekN = syntheticWeek();
  const weekN1 = sameGameClockDaysLater(weekN, 7);
  inducted = await makeHorse(crestOwner, weekN);
  const rival = await makeHorse(plainOwner, weekN);
  await nominateHorse(inducted.id, crestOwner.id, new Date(weekN.getTime() + HOUR));
  await nominateHorse(rival.id, plainOwner.id, new Date(weekN.getTime() + HOUR));
  await runHallOfFameRounds(new Date(weekN1.getTime() + HOUR));
  const round = await prisma.hallOfFameRound.findUnique({
    where: { weekStart: weekN1 },
    select: { candidates: { select: { id: true, nomination: { select: { horseId: true } } } } },
  });
  const candidate = round.candidates.find(c => c.nomination.horseId === inducted.id);
  await castHallOfFameVote(candidate.id, voter.id, new Date(weekN1.getTime() + 50 * HOUR));
  await runHallOfFameRounds(new Date(sameGameClockDaysLater(weekN1, 7).getTime() + 13 * 60_000));
  expect(await prisma.hallOfFameInduction.count({ where: { horseId: inducted.id } })).toBe(1);

  // A nominee in a round that is open now: owned by a player with no crest.
  nominee = await makeHorse(plainOwner, new Date());
  unclaimed = await makeHorse(crestOwner, new Date());
  const nominations = await Promise.all(
    [nominee, unclaimed].map(horse =>
      prisma.hallOfFameNomination.create({
        data: { horseId: horse.id, nominatedById: horse.userId, weekStart: syntheticWeek() },
      }),
    ),
  );
  const now = Date.now();
  await prisma.hallOfFameRound.create({
    data: {
      startsAt: new Date(now - HOUR),
      endsAt: new Date(now + 24 * HOUR),
      candidates: { create: nominations.map(n => ({ nominationId: n.id })) },
    },
  });

  cleanup.add(async () => {
    const horseIds = horses.map(horse => horse.id);
    await prisma.hallOfFameRound.deleteMany({
      where: { candidates: { some: { nomination: { horseId: { in: horseIds } } } } },
    });
    await prisma.hallOfFameInduction.deleteMany({ where: { horseId: { in: horseIds } } });
    await prisma.hallOfFameNomination.deleteMany({ where: { horseId: { in: horseIds } } });
    await prisma.horse.deleteMany({ where: { id: { in: horseIds } } });
    await prisma.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
  }, 'hall of fame crest fixtures');

  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);
}, 120_000);

afterAll(async () => {
  if (observed) {
    await observed.$disconnect();
  }
  await cleanup.run();
}, 30_000);

describe('GET /crest-badges/hall-of-fame', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get('/api/v1/crest-badges/hall-of-fame').set('Origin', ORIGIN);
    expect([401, 403]).toContain(res.status);
  });

  it("answers each of the page's horses with its owner's name and crest, keyed by horse id", async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    const { crests } = res.body.data;
    expect(crests[inducted.id]).toMatchObject({ ownerName: crestOwner.username });
    expect(crests[inducted.id].crest).toMatchObject({ version: 1, shape: 'tshap1' });
    expect(crests[unclaimed.id]).toMatchObject({ ownerName: crestOwner.username });
    expect(crests[nominee.id]).toEqual({ ownerName: plainOwner.username, crest: null });
    // Every key is a horse the Hall of Fame page itself lists.
    const page = await request(app)
      .get('/api/v1/hall-of-fame')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${viewer.token}`);
    const listed = new Set([
      ...page.body.data.rounds.flatMap(round => round.nominees.map(n => String(n.horseId))),
      ...page.body.data.inductees.map(i => String(i.horseId)),
    ]);
    expect(Object.keys(crests).every(id => listed.has(id))).toBe(true);
    expect(listed.has(String(inducted.id))).toBe(true);
  });

  it('carries only the public projection and the owner name: no ids, emails or stored extras', async () => {
    const body = JSON.stringify((await get('')).body);
    for (const secret of ['secret-ref', 'grantRef', crestOwner.id, plainOwner.id, crestOwner.email, 'stableCrest']) {
      expect(body).not.toContain(secret);
    }
  });

  it('follows the horse to its new owner, so the name and crest always agree', async () => {
    await prisma.horse.update({ where: { id: unclaimed.id }, data: { userId: buyer.id } });
    const res = await get('');
    expect(res.body.data.crests[unclaimed.id].ownerName).toBe(buyer.username);
    expect(res.body.data.crests[unclaimed.id].crest).toMatchObject({ shape: 'tshap2' });
  });

  it('refuses any query key', async () => {
    for (const query of ['?horseIds=1', '?x[]=1']) {
      const res = await get(query);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('badgeQueryShape');
    }
  });

  it('adds two crest statements (horses to owners, then one User read) beside the page read', async () => {
    const { result, statements } = await recorder.measure(() =>
      getHallOfFameCrests(viewer.user.id, { client: observed }),
    );
    expect(Object.keys(result).length).toBeGreaterThanOrEqual(3);
    expect(statements.filter(sql => /"horses"/.test(sql))).toHaveLength(1);
    expect(statements.filter(sql => /"User"/.test(sql))).toHaveLength(1);
    expect(statements).toHaveLength(2);
  });
  it('keeps the same two statements for 1 horse as for 100 more horses on the page', async () => {
    const measure = () => recorder.measure(() => getHallOfFameCrests(viewer.user.id, { client: observed }));
    const small = await measure();
    // 100 more nominees, each a horse with its own owner row, in the open round.
    const round = await prisma.hallOfFameRound.findFirst({
      where: { candidates: { some: { nomination: { horseId: nominee.id } } } },
      select: { id: true },
    });
    const extraHorses = [];
    for (let index = 0; index < 100; index += 1) {
      extraHorses.push(await makeHorse(index % 2 === 0 ? crestOwner : plainOwner, new Date()));
    }
    const nominations = await Promise.all(
      extraHorses.map(horse =>
        prisma.hallOfFameNomination.create({
          data: { horseId: horse.id, nominatedById: horse.userId, weekStart: syntheticWeek() },
        }),
      ),
    );
    await Promise.all(
      nominations.map(nomination =>
        prisma.hallOfFameCandidate.create({ data: { roundId: round.id, nominationId: nomination.id } }),
      ),
    );
    const large = await measure();
    expect(Object.keys(large.result).length).toBeGreaterThanOrEqual(Object.keys(small.result).length + 100);
    expect(small.statements).toHaveLength(2);
    expect(large.statements).toHaveLength(2);
  }, 120000);
});
