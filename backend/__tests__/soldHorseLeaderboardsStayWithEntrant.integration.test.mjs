/**
 * A sold horse's results stay on the entrant's leaderboard figures
 * (Equoria-ltzro; owner ruling q256, Equoria-r9q06).
 *
 * The defect: Equoria-r9q06 moved player stats, prize history and My Results
 * onto CompetitionResult.entrantUserId, but three readers still credited the
 * horse's CURRENT owner, so selling a winning horse handed its record to the
 * buyer:
 *   - the Overall player boards (wins, win %, earnings) and "Your rankings"
 *     (GET /leaderboards/user-summary), which count them;
 *   - the conformation settlement, which wrote the Monthly player totals to
 *     the horse's owner on settlement day rather than the player who entered;
 *   - the monthly-totals backfill script.
 * A legacy result that never recorded its entrant (entrantUserId NULL) still
 * counts for the horse's owner.
 *
 * Real DB, real settlement services, real HTTP routes, scoped fixtures. The
 * sale is the ownership change itself (Horse.userId), as in Equoria-r9q06.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { executeConformationShow } from '../modules/competition/services/conformationShowService.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { loadPlayerStanding } from '../modules/leaderboards/services/boardService.mjs';
import { backfillLeaderboardMonthlyTotals } from '../scripts/backfillLeaderboardMonthlyTotals.mjs';
import { gameMonthKey } from '../utils/gameTime.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createTestUser, createTestHorse, createTestShow, cleanupTestData } from '../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const PRIZE = 1000;
const entryFee = PRIZE / 10;
// A lone entrant wins half the prize (50/30/20); the rest returns to the host.
const winnerPrize = PRIZE / 2;
const legacyPrize = 300;

const fx = createFundedShowFixtures('TestFixture-ltzro');
const groomIds = [];
const assignmentIds = [];

const month = gameMonthKey();
const playerTotals = async playerId =>
  Object.fromEntries(
    (await prisma.playerMonthlyTotal.findMany({ where: { playerId, month } })).map(r => [r.category, r.value]),
  );

async function rankSummary(userId) {
  const res = await request(app)
    .get(`/api/v1/leaderboards/user-summary/${userId}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${generateTestToken({ id: userId, role: 'user' })}`);
  expect(res.status).toBe(200);
  return Object.fromEntries(res.body.rankings.map(r => [r.category, r.primaryStat]));
}

// Ridden: the seller enters and wins, the show settles, then the horse is sold.
const ridden = {};
// Conformation: the seller enters, sells the horse, and only then does the show settle.
const conformation = {};
// Legacy: a result written before results recorded their entrant.
const legacy = {};

async function settleRiddenThenSell() {
  const show = await fx.buildClosedShow({ prize: PRIZE, entryFee, entrantCount: 1 });
  ridden.showId = show.showId;
  ridden.seller = show.entrants[0].owner;
  ridden.horse = show.entrants[0].horse;
  await executeClosedShows({ body: { showIds: [show.showId] } }, null);
  ridden.buyer = await fx.makeUser(0, 'buyer');
  await prisma.horse.update({ where: { id: ridden.horse.id }, data: { userId: ridden.buyer.id } });
}

async function enterConformationThenSellThenSettle() {
  const csrf = await fetchCsrf(app);
  const host = (await createTestUser()).user;
  const { user: seller, token } = await createTestUser({ money: 1000 });
  const buyer = (await createTestUser()).user;
  const now = new Date();
  const horse = await createTestHorse({
    name: 'TestFixture-ltzro-confHorse',
    userId: seller.id,
    healthStatus: 'Excellent',
    lastFedDate: now,
    lastVettedDate: now,
    horseXp: 0,
    titlePoints: 0,
    breedingValueBoost: 0,
  });
  const groom = await prisma.groom.create({
    data: {
      name: 'TestFixture-ltzro-confGroom',
      personality: 'gentle',
      user: { connect: { id: seller.id } },
    },
  });
  groomIds.push(groom.id);
  const assignment = await prisma.groomAssignment.create({
    data: {
      groom: { connect: { id: groom.id } },
      foal: { connect: { id: horse.id } },
      user: { connect: { id: seller.id } },
      isActive: true,
      createdAt: new Date(Date.now() - 5 * dayMs),
    },
  });
  assignmentIds.push(assignment.id);

  const openDate = new Date(Date.now() - 60 * 60 * 1000);
  const closeDate = new Date(openDate.getTime() + 7 * dayMs);
  const show = await createTestShow({
    name: 'TestFixture-ltzro-confShow',
    discipline: 'Conformation',
    showType: 'conformation',
    status: 'open',
    entryFee: 75,
    prize: 0,
    levelMin: 1,
    levelMax: 10,
    openDate,
    closeDate,
    runDate: closeDate,
    hostUserId: host.id,
    createdByUserId: host.id,
  });

  const entry = await request(app)
    .post('/api/v1/competition/conformation/enter')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId: horse.id, groomId: groom.id, showId: show.id, className: 'Mares' });
  expect(entry.status).toBe(201);

  // The sale, while the show is still open.
  await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });

  // The week passes; the nightly settlement runs.
  const closed = new Date(Date.now() - 60 * 60 * 1000);
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(closed.getTime() - 7 * dayMs), closeDate: closed, runDate: closed },
  });
  await executeConformationShow(show.id);
  Object.assign(conformation, { seller, buyer, horse, showId: show.id });
}

async function recordLegacyResult() {
  const owner = (await createTestUser()).user;
  const horse = await createTestHorse({
    name: 'TestFixture-ltzro-legacyHorse',
    userId: owner.id,
    totalEarnings: legacyPrize,
  });
  const show = await createTestShow({
    name: 'TestFixture-ltzro-legacyShow',
    discipline: 'Dressage',
    status: 'completed',
    runDate: new Date(),
  });
  await prisma.competitionResult.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      entrantUserId: null,
      score: 90,
      placement: 1,
      discipline: 'Dressage',
      runDate: new Date(),
      showName: show.name,
      prizeWon: legacyPrize,
    },
  });
  Object.assign(legacy, { owner, horse });
}

beforeAll(async () => {
  await settleRiddenThenSell();
  await enterConformationThenSellThenSettle();
  await recordLegacyResult();
}, 180000);

afterAll(async () => {
  await prisma.groomAssignment.deleteMany({ where: { id: { in: assignmentIds } } });
  await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  await fx.cleanup();
  await cleanupTestData();
}, 120000);

describe('Overall player boards and "Your rankings" credit the entrant (Equoria-ltzro)', () => {
  it('the seller keeps the win and the prize; the buyer gains neither', async () => {
    expect((await loadPlayerStanding('playerWins', ridden.seller.id))?.primaryStat).toBe(1);
    expect((await loadPlayerStanding('playerEarnings', ridden.seller.id))?.primaryStat).toBe(winnerPrize);
    expect(await loadPlayerStanding('playerWins', ridden.buyer.id)).toBeNull();
    expect(await loadPlayerStanding('playerEarnings', ridden.buyer.id)).toBeNull();
  });

  it('GET /leaderboards/user-summary shows the same: on the seller, not the buyer', async () => {
    const seller = await rankSummary(ridden.seller.id);
    expect(seller.playerWins).toBe(1);
    expect(seller.playerEarnings).toBe(winnerPrize);

    const buyer = await rankSummary(ridden.buyer.id);
    expect(buyer.playerWins).toBeUndefined();
    expect(buyer.playerEarnings).toBeUndefined();
  });

  it('a legacy result with no recorded entrant still counts for the horse owner', async () => {
    expect((await loadPlayerStanding('playerWins', legacy.owner.id))?.primaryStat).toBe(1);
    expect((await loadPlayerStanding('playerEarnings', legacy.owner.id))?.primaryStat).toBe(legacyPrize);
    const summary = await rankSummary(legacy.owner.id);
    expect(summary.playerWins).toBe(1);
    expect(summary.playerEarnings).toBe(legacyPrize);
  });
});

describe('conformation settlement writes the Monthly totals to the entrant (Equoria-ltzro)', () => {
  it('a horse sold between entry and settlement: the seller gets the show and the win', async () => {
    const result = await prisma.competitionResult.findFirst({
      where: { showId: conformation.showId, horseId: conformation.horse.id },
      select: { entrantUserId: true, placement: true },
    });
    expect(result).toEqual({ entrantUserId: conformation.seller.id, placement: 1 });

    const seller = await playerTotals(conformation.seller.id);
    expect(seller.shows).toBe(1);
    expect(seller.wins).toBe(1);
    const buyer = await playerTotals(conformation.buyer.id);
    expect(buyer.shows ?? 0).toBe(0);
    expect(buyer.wins ?? 0).toBe(0);
  });
});

describe('backfillLeaderboardMonthlyTotals credits the entrant (Equoria-ltzro)', () => {
  it('rebuilt totals keep a sold horse on the seller, and a legacy result on the owner', async () => {
    const userIds = [ridden.seller.id, ridden.buyer.id, legacy.owner.id];
    await prisma.playerMonthlyTotal.deleteMany({ where: { playerId: { in: userIds } } });

    const dry = await backfillLeaderboardMonthlyTotals({ userIds });
    expect(dry.dryRun).toBe(true);
    expect(dry.written).toEqual({ players: 0, horses: 0 });
    expect(await prisma.playerMonthlyTotal.count({ where: { playerId: { in: userIds } } })).toBe(0);

    await backfillLeaderboardMonthlyTotals({ dryRun: false, userIds });

    const seller = await playerTotals(ridden.seller.id);
    expect(seller.shows).toBe(1);
    expect(seller.wins).toBe(1);
    expect(seller.earnings).toBe(winnerPrize);
    const buyer = await playerTotals(ridden.buyer.id);
    expect(buyer.shows ?? 0).toBe(0);
    expect(buyer.wins ?? 0).toBe(0);
    expect(buyer.earnings ?? 0).toBe(0);
    const owner = await playerTotals(legacy.owner.id);
    expect(owner.shows).toBe(1);
    expect(owner.wins).toBe(1);
    expect(owner.earnings).toBe(legacyPrize);
  });
});
