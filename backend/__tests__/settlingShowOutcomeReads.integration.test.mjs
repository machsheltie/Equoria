/**
 * What players read about a show that is still paying its placements (Equoria-54vp8).
 *
 * A ridden show is written completed, then pays its placements one at a time, and its
 * stagedOrdering is cleared when the last one is paid. Until then the reads any
 * signed-in player can make of a named show's outcome leave that show's result out: a
 * horse's show list and show record, its Prestige record, its leaderboard profile, and the
 * Community news. The horse's own owner, who has been paid and told, keeps seeing it on
 * their own horse. Once the last placement is paid every read carries it. Real routes,
 * real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { clearStagedOrdering } from '../modules/competition/shows/showSettlementRecovery.mjs';
import { getHorsePrestigeRecord, recordHorsePrestigeTx } from '../modules/horses/services/horsePrestige.mjs';

const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-54vp8o-${uid()}`;
// Newer than any real result, so these wins lead the Community page's short list.
const runDate = new Date('2099-02-01T07:00:00.000Z');
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
let owner;
let visitor;

async function makeUser(label) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${label}-${uid()}@test.com`,
      username: `${label}${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Still',
      lastName: 'Settling',
    },
  });
  userIds.push(user.id);
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

/** A horse that won a show which is in `state`, with its result and Prestige row written. */
async function makeWinner(label, state) {
  const horse = await createTestHorse(prisma, {
    name: `${prefix}-${label}`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId: owner.id,
  });
  horseIds.push(horse.id);
  // What the payout added (30 Horse Points, 250 coins) on top of an earlier career.
  await prisma.horse.update({ where: { id: horse.id }, data: { horseXp: 130, totalEarnings: 1250 } });
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${label}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 500,
      runDate,
      closeDate: runDate,
      stagedOrdering: [{ horseId: horse.id, userId: owner.id, score: 71.5, placement: 1 }],
      ...state,
    },
  });
  showIds.push(show.id);
  await prisma.showEntry.create({
    data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 },
  });
  await prisma.competitionResult.create({
    data: {
      horseId: horse.id,
      showId: show.id,
      entrantUserId: owner.id,
      score: 71.5,
      placement: 1,
      discipline: 'Dressage',
      runDate,
      showName: show.name,
      prizeWon: 250,
      horsePointsAwarded: 30,
    },
  });
  const field = [1, 2, 3, 4, 5].map(place => ({
    horseId: place === 1 ? horse.id : 900000000 + place,
    ownerId: place === 1 ? owner.id : `${prefix}-owner-${place}`,
    placement: place,
  }));
  await prisma.$transaction(tx => recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt: runDate }));
  return { horse, show };
}

async function get(user, path) {
  const res = await request(app)
    .get(path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${user.token}`);
  expect(res.status).toBe(200);
  return res.body;
}

const visitorList = async horse => (await get(visitor, `/api/v1/horses/${horse.id}/visit/show-results`)).data;
const ownerList = async horse => (await get(owner, `/api/v1/competition/results/horse/${horse.id}`)).data;
const showRecord = async horse => (await get(visitor, `/api/v1/horses/${horse.id}/visit`)).data.showRecord;
const prestige = async (horse, user = visitor) => get(user, `/api/v1/horses/${horse.id}/prestige`);
const leaderboardProfile = async horse => (await get(visitor, `/api/v1/leaderboards/horse/${horse.id}`)).data;
const newsOf = async show => {
  const { data } = await get(visitor, '/api/v1/users/community/activity');
  return data.filter(item => item.description.includes(show.name));
};

beforeAll(async () => {
  cleanup.add(
    () => prisma.$executeRaw`DELETE FROM "horse_prestige_events" WHERE "horseId" = ANY(${horseIds})`,
    'prestige',
  );
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  owner = await makeUser('own');
  visitor = await makeUser('vis');
}, 60000);

afterAll(() => cleanup.run(), 30000);

const noOutcome = { placement: null, winnings: null, horsePointsAwarded: null, statGain: null };
const outcome = { status: 'completed', placement: 1, winnings: 250, horsePointsAwarded: 30 };

// Each case has a horse and show of its own, so no case depends on another.
describe.each([
  ['partly paid', { status: 'completed', executedAt: runDate }, { status: 'running' }],
  ['held for the owner', { status: 'quarantined' }, { status: 'resultsDelayed', statusLabel: 'Results delayed' }],
])('a show that is %s', (label, state, shown) => {
  let horse;
  let show;

  beforeAll(async () => {
    ({ horse, show } = await makeWinner(label.replaceAll(' ', '-'), state));
  }, 30000);

  it("a visitor's copy of the horse's show list names the show without its outcome", async () => {
    const rows = await visitorList(horse);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ showId: show.id, ...shown, ...noOutcome });
  });

  it("the owner's own list keeps the result they were paid for", async () => {
    const rows = await ownerList(horse);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ showId: show.id, ...outcome });
  });

  it("the horse's show record does not count it, its Horse Points included", async () => {
    expect(await showRecord(horse)).toEqual({ wins: 0, secondPlaces: 0, thirdPlaces: 0, winnings: 0, points: 100 });
  });

  it("the horse's leaderboard profile does not count it, its earnings included", async () => {
    expect(await leaderboardProfile(horse)).toMatchObject({
      competitionWins: 0,
      topThreeFinishes: 0,
      totalEarnings: 1000,
    });
  });

  it("the horse's Prestige record leaves it out of the shows and of every total", async () => {
    expect(await prestige(horse)).toMatchObject({ total: 0, byType: [], shows: [] });
  });

  it("the owner's own view of that Prestige record keeps it", async () => {
    expect(await prestige(horse, owner)).toMatchObject({
      total: 10,
      byType: [{ prestige: 10 }],
      shows: [{ showId: show.id, placement: 1, prestigeAwarded: 10 }],
    });
  });

  it('the Community news does not name its winner', async () => {
    expect(await newsOf(show)).toEqual([]);
  });
});

describe('once the last placement is paid', () => {
  it('every one of those reads carries the result', async () => {
    const { horse, show } = await makeWinner('settled', { status: 'completed', executedAt: runDate });
    await clearStagedOrdering(show.id);

    for (const rows of [await visitorList(horse), await ownerList(horse)]) {
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ showId: show.id, ...outcome });
    }
    expect(await showRecord(horse)).toMatchObject({ wins: 1, winnings: 250, points: 130 });
    expect(await leaderboardProfile(horse)).toMatchObject({
      competitionWins: 1,
      topThreeFinishes: 1,
      totalEarnings: 1250,
    });
    expect(await prestige(horse)).toMatchObject({
      total: 10,
      byType: [{ prestige: 10 }],
      shows: [{ showId: show.id, placement: 1, prestigeAwarded: 10 }],
    });
    expect(await newsOf(show)).toHaveLength(1);
  });
});

describe('a show finishes settling while its Prestige record is read', () => {
  it('the total and the shows listed agree', async () => {
    const { horse, show } = await makeWinner('prestige-race', { status: 'completed', executedAt: runDate });
    // The real client with one hook: once the first read is done, the last placement is
    // committed on another connection before the second read starts.
    let reads = 0;
    const client = prisma.$extends({
      query: {
        async $queryRaw({ args, query }) {
          const rows = await query(args);
          reads += 1;
          if (reads === 1) {
            await clearStagedOrdering(show.id);
          }
          return rows;
        },
      },
    });

    expect(await getHorsePrestigeRecord(horse.id, client)).toEqual({ total: 0, byType: [], shows: [] });
    expect(reads).toBe(2);
    expect(await getHorsePrestigeRecord(horse.id)).toMatchObject({ total: 10, shows: [{ showId: show.id }] });
  });
});
