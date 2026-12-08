/**
 * A result with no recorded entrant belongs to the same player on every
 * surface that asks "which results are this player's" (Equoria-jea5a).
 *
 * The defect: the hub's `check-results` nudge and the mark-viewed write both
 * credited a result whose `entrantUserId` is null to the horse's owner, but My
 * Results (`GET /competition/user-results`) listed only rows the player had
 * entered. The owner was told to check a result My Results never showed, and
 * since the results page marks viewed only the shows My Results lists, the
 * nudge never cleared.
 *
 * The one rule (owner ruling q256, Equoria-r9q06): a result is the player's who
 * entered the show, whoever owns the horse now; a row with no recorded entrant
 * falls back to the horse's owner, as the r9q06 backfill and the leaderboards
 * already do. A row WITH an entrant never reaches the horse's current owner.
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

describe('Results with no recorded entrant (Equoria-jea5a)', () => {
  const cleanup = createCleanupTracker();
  const resultIds = [];
  const showIds = [];
  const horseIds = [];
  const userIds = [];

  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { id: { in: resultIds } } }), 'competitionResults');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  let owner;
  let ownerToken;
  let ownerCsrf;
  let seller;
  let sellerToken;
  let noEntrantShow;
  let soldShow;

  async function makeUser(label) {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `jea5a-${label}-${rand()}@test.com`,
        username: `jea5a${label}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'No',
        lastName: 'Entrant',
        money: 5000,
      },
    });
    userIds.push(user.id);
    return user;
  }

  async function makeSettledShow(label, daysAgo) {
    const now = new Date();
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-jea5a-${label}-${rand()}`,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 999,
        entryFee: 100,
        prize: 1000,
        runDate: new Date(now.getTime() - daysAgo * msPerDay),
        status: 'completed',
        openDate: new Date(now.getTime() - (daysAgo + 7) * msPerDay),
        closeDate: new Date(now.getTime() - daysAgo * msPerDay),
      },
    });
    showIds.push(show.id);
    return show;
  }

  async function makeResult(show, horseId, entrantUserId) {
    const result = await prisma.competitionResult.create({
      data: {
        horseId,
        showId: show.id,
        entrantUserId,
        score: 88.5,
        placement: 1,
        discipline: show.discipline,
        runDate: show.runDate,
        showName: show.name,
        prizeWon: 500,
        viewedAt: null,
      },
    });
    resultIds.push(result.id);
    return result;
  }

  function getMyResults(token) {
    return request(app)
      .get('/api/v1/competition/user-results')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
  }

  function getNextActions(token) {
    return request(app).get('/api/v1/next-actions').set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);
  }

  const checkResultsOf = res => res.body.data.actions.find(a => a.type === 'check-results');
  const listedShowIds = res => res.body.results.map(summary => summary.competitionId);

  beforeAll(async () => {
    owner = await makeUser('owner');
    seller = await makeUser('seller');

    const now = new Date();
    const ownerHorse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-jea5a-ownerHorse-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: gameCalendarDate(now, -6 * 365),
        healthStatus: 'Excellent',
        userId: owner.id,
      },
      horseIds,
    );

    // A legacy row: no recorded entrant, on a horse the owner holds.
    noEntrantShow = await makeSettledShow('noEntrant', 2);
    await makeResult(noEntrantShow, ownerHorse.id, null);

    // The same horse's earlier result, entered by the seller before a sale:
    // q256 keeps it the seller's, so the fallback must never hand it to the owner.
    soldShow = await makeSettledShow('sold', 3);
    await makeResult(soldShow, ownerHorse.id, seller.id);

    ownerToken = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    sellerToken = generateTestToken({ id: seller.id, email: seller.email, role: 'user' });
    ownerCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${ownerToken}`] });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('lists in My Results exactly the results Next Actions tells the owner to check', async () => {
    const nudge = await getNextActions(ownerToken);
    expect(nudge.status).toBe(200);
    const card = checkResultsOf(nudge);
    expect(card).toBeDefined();
    expect(card.metadata).toMatchObject({ count: 1, showId: noEntrantShow.id });

    const mine = await getMyResults(ownerToken);
    expect(mine.status).toBe(200);
    expect(listedShowIds(mine)).toEqual([noEntrantShow.id]);
    expect(mine.body.results[0].userResults).toEqual([
      expect.objectContaining({ score: 88.5, prizeWon: 500, rank: 1, viewed: false }),
    ]);
  });

  it('keeps a result with a recorded entrant with that entrant, never the horse’s owner', async () => {
    const mine = await getMyResults(sellerToken);
    expect(mine.status).toBe(200);
    expect(listedShowIds(mine)).toEqual([soldShow.id]);

    const nudge = await getNextActions(sellerToken);
    expect(nudge.status).toBe(200);
    expect(checkResultsOf(nudge)?.metadata).toMatchObject({ count: 1, showId: soldShow.id });
  });

  it('clears the owner’s check-results card once the results page marks what My Results lists', async () => {
    // The results page's own flow: mark viewed every show My Results lists.
    const mine = await getMyResults(ownerToken);
    const shown = listedShowIds(mine);
    expect(shown).toContain(noEntrantShow.id);

    const marked = await request(app)
      .post('/api/v1/competition/results/viewed')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Origin', ORIGIN)
      .set('Cookie', ownerCsrf.cookieHeader)
      .set('X-CSRF-Token', ownerCsrf.csrfToken)
      .send({ showIds: shown });
    expect(marked.status).toBe(200);
    expect(marked.body.markedCount).toBe(1);

    const nudge = await getNextActions(ownerToken);
    expect(nudge.status).toBe(200);
    expect(checkResultsOf(nudge)).toBeUndefined();

    // The seller's own result on the horse stays unviewed for the seller.
    const sellerNudge = await getNextActions(sellerToken);
    expect(checkResultsOf(sellerNudge)?.metadata).toMatchObject({ count: 1, showId: soldShow.id });
  });
});
