/**
 * A show's results are sent once the show has finished settling (Equoria-54vp8).
 *
 * A ridden show is written completed before it pays its placements, one at a time, and
 * its stagedOrdering is cleared when the last one is paid. Until then
 * GET /api/v1/competition/show/:showId/results answers as it does for a closed show
 * with no results yet. Real route, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { clearStagedOrdering } from '../shows/showSettlementRecovery.mjs';

const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-54vp8r-${uid()}`;
const runDate = new Date(Date.now() - 60 * 60 * 1000);
const cleanup = createCleanupTracker();
const showIds = [];
let player;
let token;
let horse;

async function makeShow(state, { withResult = false } = {}) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 500,
      runDate,
      closeDate: runDate,
      ...state,
    },
  });
  showIds.push(show.id);
  if (withResult) {
    await prisma.competitionResult.create({
      data: {
        horseId: horse.id,
        showId: show.id,
        entrantUserId: player.id,
        score: 71.5,
        placement: 1,
        discipline: 'Dressage',
        runDate,
        showName: show.name,
        prizeWon: 250,
      },
    });
  }
  return show;
}

const getResults = async showId => {
  const res = await request(app)
    .get(`/api/v1/competition/show/${showId}/results`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', 'http://localhost:3000');
  expect(res.status).toBe(200);
  return res.body;
};

/** What the route says about a closed show nobody has results for yet. */
const closedAnswer = show => ({
  success: true,
  showId: show.id,
  count: 0,
  results: [],
  show: {
    id: show.id,
    name: show.name,
    discipline: 'Dressage',
    showType: show.showType,
    status: 'closed',
    scheduledRunDate: runDate.toISOString(),
    executedAt: null,
    prize: 500,
  },
});

beforeAll(async () => {
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `settling-${uid()}@test.com`,
      username: `st${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Still',
      lastName: 'Settling',
    },
  });
  token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  horse = await createTestHorse(prisma, {
    name: `${prefix}-horse`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId: player.id,
  });
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: player.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/competition/show/:showId/results while a show settles', () => {
  it('a partly paid show answers as a closed one, and with its results once the last is paid', async () => {
    const show = await makeShow(
      { status: 'completed', executedAt: runDate, stagedOrdering: [{ horseId: horse.id, placement: 1 }] },
      { withResult: true },
    );
    expect(await getResults(show.id)).toEqual(closedAnswer(show));

    await clearStagedOrdering(show.id);

    const settled = await getResults(show.id);
    expect(settled.show).toMatchObject({ status: 'completed', executedAt: runDate.toISOString() });
    expect(settled.count).toBe(1);
    expect(settled.results[0]).toMatchObject({ horseId: horse.id, placement: 1, score: 71.5, prizeWon: 250 });
  });

  it('a running show answers as a closed one', async () => {
    const show = await makeShow({ status: 'executing', claimedAt: new Date() });
    expect(await getResults(show.id)).toEqual(closedAnswer(show));
  });

  it('a show held back for the owner sends no result, and still reads as results delayed', async () => {
    const show = await makeShow({ status: 'quarantined' }, { withResult: true });
    expect(await getResults(show.id)).toMatchObject({
      count: 0,
      results: [],
      show: { status: 'resultsDelayed', statusLabel: 'Results delayed', executedAt: null },
    });
  });

  it('a held class reads as before: closed, with no results', async () => {
    const show = await makeShow({
      status: 'closed',
      showType: 'conformation',
      stagedOrdering: { kind: 'conformationHold', entries: [] },
    });
    expect(await getResults(show.id)).toEqual(closedAnswer(show));
  });
});
