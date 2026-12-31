/**
 * A show with more horses than its results list holds (Equoria-hzq6b).
 *
 * The list stops at the top 100, and the results window took its length for the size of the
 * field: a show of 234 horses read "100 participants", and the player's own horses placed
 * below 100th were nowhere on it. The answer now also carries the size of the field and the
 * viewer's own results outside the list. `count` and `results` are what they were
 * (resultListReadsBounded.integration.test.mjs).
 *
 * Real route, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { getShowResultCrests } from '../../../app/queries/crestResultBadgesQuery.mjs';

const prefix = `TestFixture-hzq6b-${randomBytes(4).toString('hex')}`;
const runDate = new Date(Date.now() - 60 * 60 * 1000);
const placed = 234;
const listed = 100;
const cleanup = createCleanupTracker();
const showIds = [];
let viewer;
let rival;
let bigShow;
let smallShow;
/** The field's horse at a place; the withdrawn horse is at null. */
let horseAt;

const makePlayer = async label => {
  const user = await prisma.user.create({
    data: {
      email: `${prefix}-${label}@test.local`,
      username: `${prefix}-${label}`.slice(-30),
      password: 'irrelevant-hash',
      firstName: 'Big',
      lastName: 'Field',
      emailVerified: true,
    },
  });
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
};

const makeShow = async label => {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${label}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 1000,
      runDate,
      executedAt: runDate,
      status: 'completed',
    },
  });
  showIds.push(show.id);
  return show;
};

const resultRow = (show, horse, placement, entrantUserId) => ({
  horseId: horse.id,
  showId: show.id,
  entrantUserId,
  score: placement === null ? 0 : 300 - placement,
  placement,
  discipline: 'Dressage',
  runDate,
  showName: show.name,
  prizeWon: 0,
  horsePointsAwarded: 5,
  statGains: { stat: 'focus', gain: 1 },
  scoreInputs: { hiddenLuck: 7 },
});

const read = async (player, show) => {
  const res = await request(app)
    .get(`/api/v1/competition/show/${show.id}/results`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${player.token}`);
  expect(res.status).toBe(200);
  return res.body;
};

// Who entered each horse, and who owns it now, where that is not the rival for both.
const special = {
  5: () => ({ entrant: viewer.id, owner: viewer.id }),
  112: () => ({ entrant: viewer.id, owner: viewer.id }),
  118: () => ({ entrant: viewer.id, owner: rival.id }), // sold since: the entry stays hers
  120: () => ({ entrant: rival.id, owner: viewer.id }), // bought since: the entry is the rival's
  125: () => ({ entrant: null, owner: viewer.id }), // no entrant on record: the owner's
  null: () => ({ entrant: viewer.id, owner: viewer.id }), // withdrawn
};

beforeAll(async () => {
  viewer = await makePlayer('viewer');
  rival = await makePlayer('rival');
  const players = [viewer.id, rival.id];
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: players } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: players } } }), 'users');

  const field = [...Array.from({ length: placed }, (_, i) => i + 1), null].map(placement => ({
    placement,
    ...(special[placement]?.() ?? { entrant: rival.id, owner: rival.id }),
  }));
  const template = await testHorseData(prisma, { sex: 'Mare', dateOfBirth: new Date('2018-01-01'), age: 7 });
  const horses = await prisma.horse.createManyAndReturn({
    data: field.map(({ placement, owner }) => ({ ...template, name: `${prefix}-${placement}`, userId: owner })),
    select: { id: true, name: true },
  });
  const byName = new Map(horses.map(horse => [horse.name, horse]));
  horseAt = placement => byName.get(`${prefix}-${placement}`);

  bigShow = await makeShow('big');
  await prisma.competitionResult.createMany({
    data: field.map(({ placement, entrant }) => resultRow(bigShow, horseAt(placement), placement, entrant)),
  });
  smallShow = await makeShow('small');
  await prisma.competitionResult.createMany({
    data: [
      resultRow(smallShow, horseAt(1), 1, rival.id),
      resultRow(smallShow, horseAt(112), 2, viewer.id),
      resultRow(smallShow, horseAt(null), null, viewer.id),
    ],
  });
}, 120000);

afterAll(() => cleanup.run(), 60000);

describe('GET /competition/show/:showId/results for a big field (Equoria-hzq6b)', () => {
  it('gives the size of the whole field, without the withdrawn horse, and keeps the list as it was', async () => {
    const body = await read(viewer, bigShow);
    expect(body.totalEntries).toBe(placed);
    expect(body.count).toBe(listed);
    expect(body.results.map(r => r.placement)).toEqual(Array.from({ length: listed }, (_, i) => i + 1));
  });

  it("gives the player's own results outside the list, by who entered the horse, withdrawn last", async () => {
    const { yourOtherResults } = await read(viewer, bigShow);
    expect(yourOtherResults.total).toBe(4);
    expect(yourOtherResults.results.map(r => [r.horseId, r.placement, r.isViewerEntry])).toEqual([
      [horseAt(112).id, 112, true],
      [horseAt(118).id, 118, true],
      [horseAt(125).id, 125, true],
      [horseAt(null).id, null, true],
    ]);
  });

  it('sends those rows in the shape of the listed ones: no score inputs, no stat gain of a horse she sold', async () => {
    const body = await read(viewer, bigShow);
    const [own, sold] = body.yourOtherResults.results;
    expect(Object.keys(own).sort()).toEqual(Object.keys(body.results[0]).sort());
    expect(own.statGain).toEqual({ stat: 'focus', gain: 1 });
    expect(sold).toMatchObject({ isViewerHorse: false, statGain: null });
    expect(JSON.stringify(body)).not.toMatch(/scoreInputs|hiddenLuck|statGains|entrantUserId/);
    expect(JSON.stringify(body)).not.toContain(rival.id);
  });

  it('bounds a player with more horses than that, and says how many there are', async () => {
    const { yourOtherResults } = await read(rival, bigShow);
    // 134 places below 100th, less the viewer's three.
    expect(yourOtherResults.total).toBe(131);
    expect(yourOtherResults.results).toHaveLength(listed);
    expect(yourOtherResults.results[0].placement).toBe(101);
    expect(yourOtherResults.results.map(r => r.horseId)).not.toContain(horseAt(112).id);
  });

  it('has nothing more to give for a show the list holds whole', async () => {
    const body = await read(viewer, smallShow);
    expect(body.count).toBe(3);
    expect(body.totalEntries).toBe(2);
    expect(body.yourOtherResults).toEqual({ results: [], total: 0 });
  });

  it("answers the crest badges for the player's other results too", async () => {
    const { results, yourOtherResults } = await read(viewer, bigShow);
    const crests = await getShowResultCrests(bigShow.id, viewer.id);
    const shown = [...results, ...yourOtherResults.results].map(r => String(r.resultId));
    expect(Object.keys(crests).sort()).toEqual(shown.sort());
  });

  it('tells neither the field nor her places while placings are still being paid', async () => {
    const setStaged = stagedOrdering => prisma.show.update({ where: { id: bigShow.id }, data: { stagedOrdering } });
    await setStaged([{ horseId: horseAt(234).id, placement: 234 }]);
    try {
      const body = await read(viewer, bigShow);
      expect(body).toMatchObject({ count: 0, results: [] });
      expect(body).not.toHaveProperty('totalEntries');
      expect(body).not.toHaveProperty('yourOtherResults');
    } finally {
      await setStaged(Prisma.DbNull);
    }
  });
});
