/**
 * The check-results card must only count results My Results can clear
 * (Equoria-jea5a, Codex REVISE).
 *
 * My Results lists the player's latest 100 results and the results page marks
 * viewed only the shows it lists. An older unviewed result past that bound used
 * to keep the Next Actions card alive with nothing on the page to clear it.
 * The card now counts the same bounded set My Results lists.
 *
 * Real app, real auth and CSRF, real Prisma against equoria_test; cleanup is
 * registered before seeding and scoped to the ids created here.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const msPerDay = 24 * 60 * 60 * 1000;
const rand = () => randomBytes(6).toString('hex');
const newerResultCount = 100;

describe('Results older than My Results lists (Equoria-jea5a)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  const tag = `TestFixture-jea5aLimit-${rand()}`;

  cleanup.add(
    () => prisma.competitionResult.deleteMany({ where: { showName: { startsWith: tag } } }),
    'competitionResults',
  );
  cleanup.add(() => prisma.show.deleteMany({ where: { name: { startsWith: tag } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  let owner;
  let ownerToken;
  let ownerCsrf;
  let oldShowId;

  const get = (path, token) => request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);
  const checkResultsOf = res => res.body.data.actions.find(a => a.type === 'check-results');

  beforeAll(async () => {
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `jea5aLimit-${rand()}@test.com`,
        username: `jea5aLimit${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'Past',
        lastName: 'Limit',
        money: 5000,
      },
    });
    userIds.push(owner.id);

    const now = new Date();
    const horse = await createTestHorse(
      prisma,
      {
        name: `${tag}-horse`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: gameCalendarDate(now, -6 * 365),
        healthStatus: 'Excellent',
        userId: owner.id,
      },
      horseIds,
    );

    // One older show (200 days back) whose result has no recorded entrant, then
    // 100 newer shows (1..100 days back) whose results the owner entered.
    const dayOffsets = [200, ...Array.from({ length: newerResultCount }, (_, i) => i + 1)];
    await prisma.show.createMany({
      data: dayOffsets.map(daysAgo => ({
        name: `${tag}-${daysAgo}`,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 999,
        entryFee: 100,
        prize: 1000,
        runDate: new Date(now.getTime() - daysAgo * msPerDay),
        status: 'completed',
        openDate: new Date(now.getTime() - (daysAgo + 7) * msPerDay),
        closeDate: new Date(now.getTime() - daysAgo * msPerDay),
      })),
    });
    const shows = await prisma.show.findMany({ where: { name: { startsWith: tag } } });
    oldShowId = shows.find(s => s.name === `${tag}-200`).id;
    await prisma.competitionResult.createMany({
      data: shows.map(show => ({
        horseId: horse.id,
        showId: show.id,
        entrantUserId: show.id === oldShowId ? null : owner.id,
        score: 80,
        placement: 2,
        discipline: show.discipline,
        runDate: show.runDate,
        showName: show.name,
        prizeWon: 0,
        viewedAt: null,
      })),
    });

    ownerToken = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    ownerCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${ownerToken}`] });
  }, 120000);

  afterAll(() => cleanup.run(), 60000);

  it('clears the check-results card once the results page marks every show My Results lists', async () => {
    const mine = await get('/api/v1/competition/user-results', ownerToken);
    expect(mine.status).toBe(200);
    const shown = mine.body.results.map(summary => summary.competitionId);
    expect(shown).toHaveLength(newerResultCount);
    expect(shown).not.toContain(oldShowId);

    const before = checkResultsOf(await get('/api/v1/next-actions', ownerToken));
    expect(before?.metadata.count).toBe(newerResultCount);

    const marked = await request(app)
      .post('/api/v1/competition/results/viewed')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Origin', ORIGIN)
      .set('Cookie', ownerCsrf.cookieHeader)
      .set('X-CSRF-Token', ownerCsrf.csrfToken)
      .send({ showIds: shown });
    expect(marked.status).toBe(200);

    const after = await get('/api/v1/next-actions', ownerToken);
    expect(after.status).toBe(200);
    expect(checkResultsOf(after)).toBeUndefined();
  });
});
