/**
 * The size of a field some of whose horses have no result row (Equoria-hzq6b).
 *
 * A horse deleted while a show was held keeps its place, but no result row can name it, and one
 * deleted afterwards takes its row with it. Counting the surviving rows then gave a field smaller
 * than the places listed in it: "101st of 100". The field is the horses that were placed,
 * withdrawn ones left out, on the show's results and on My Results alike.
 *
 * Real entry, real settlement, real HTTP reads, real database. The luck source is the only seam.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { gameDayIndex } from '../../../utils/gameTime.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { createConformationPayoutFixtures, evenLuck, regions } from './helpers/conformationPayoutFixtures.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const fee = 100;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const fixtures = createConformationPayoutFixtures('TestFixture-hzq6bgone');
const today = gameDayIndex(new Date());
const aged = years => ({ dateOfBirth: new Date((today - years * 7) * dayMs), age: years });
const [adult, veteran] = [8, 16].map(aged);

const get = async (player, path) => {
  const res = await request(app)
    .get(`/api/v1${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email })}`);
  expect(res.status).toBe(200);
  return res.body;
};

/** What a player reads of one show: its results, their My Results, their recent competitions. */
async function fieldsSeenBy(player, show) {
  const results = await get(player, `/competition/show/${show.id}/results`);
  const mine = await get(player, '/competition/user-results');
  const stats = await get(player, `/users/${player.id}/competition-stats`);
  const summary = mine.results.find(r => r.competitionId === show.id);
  return {
    totalEntries: results.totalEntries,
    myResults: summary.totalParticipants,
    myHorses: summary.userResults.map(u => [u.rank, u.fieldSize]),
    recent: stats.recentCompetitions.map(r => [r.placement, r.totalParticipants]),
  };
}

/**
 * A Conformation Show of two veterans and one adult, held for the adult's broken data; the
 * veteran at `goneIndex` is deleted during the hold, and the show then settles.
 */
async function settleWithHorseGone(goneIndex) {
  const show = await fixtures.makeShow(fee);
  const entrants = [];
  for (const spec of [
    { horse: veteran, score: 95 },
    { horse: veteran, score: 80 },
    { horse: adult, score: 95 },
  ]) {
    const entrant = await fixtures.makeEntrant(spec);
    await fixtures.enter(show, entrant);
    entrants.push(entrant);
  }
  await fixtures.close(show);
  const broken = { id: entrants[2].horse.id };
  await prisma.horse.update({ where: broken, data: { conformationScores: { head: 60 } } });
  const runNight = new Date();
  await executeConformationShow(show.id, { now: runNight, rng: evenLuck });
  await prisma.horse.delete({ where: { id: entrants[goneIndex].horse.id } });
  await prisma.horse.update({ where: broken, data: { conformationScores: regions(95) } });
  await executeConformationShow(show.id, { now: new Date(runNight.getTime() + dayMs), rng: evenLuck });
  return { show, entrants };
}

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(() => fixtures.cleanup(), 60000);

describe('the size of the field when a horse has no result row (Equoria-hzq6b)', () => {
  it('counts a winner deleted while the show was held, so 2nd is 2nd of 2', async () => {
    const { show, entrants } = await settleWithHorseGone(0);

    expect(await fieldsSeenBy(entrants[1].owner, show)).toEqual({
      totalEntries: 3,
      myResults: 3,
      myHorses: [[2, 2]],
      recent: [[2, 2]],
    });
  }, 120000);

  it('counts a last-placed horse deleted while the show was held', async () => {
    const { show, entrants } = await settleWithHorseGone(1);

    expect(await fieldsSeenBy(entrants[0].owner, show)).toEqual({
      totalEntries: 3,
      myResults: 3,
      myHorses: [[1, 2]],
      recent: [[1, 2]],
    });
  }, 120000);

  // Shows settled before the Prestige ledger have only their result rows: the places still
  // reach as far as the field did.
  it.each([
    ['ridden', 'Dressage'],
    ['parade', 'Parade'],
    ['conformation', 'Conformation'],
  ])(
    'reads an old %s show as far as its lowest place when the winner is gone',
    async (showType, discipline) => {
      const show = await fixtures.makeShow(0, { showType, discipline });
      const { owner, horse } = await fixtures.makeEntrant();
      const other = await fixtures.makeEntrant();
      await prisma.competitionResult.createMany({
        data: [
          [owner, horse, 2],
          [other.owner, other.horse, 3],
        ].map(([player, entry, placement]) => ({
          horseId: entry.id,
          showId: show.id,
          entrantUserId: player.id,
          score: 90 - placement,
          placement,
          discipline: showType === 'conformation' ? 'conformation' : discipline,
          runDate: new Date(),
          showName: show.name,
        })),
      });
      await prisma.show.update({ where: { id: show.id }, data: { status: 'completed', executedAt: new Date() } });

      expect(await fieldsSeenBy(owner, show)).toEqual({
        totalEntries: 3,
        myResults: 3,
        myHorses: [[2, 3]],
        recent: [[2, 3]],
      });
    },
    120000,
  );
});
