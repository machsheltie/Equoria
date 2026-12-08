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
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file runs
 * backfillLeaderboardMonthlyTotals, which takes LOCK TABLE on the
 * monthly-totals tables it rebuilds. A table-level lock beside another file
 * queues behind that file's held row lock and holds up its next write to the
 * table, which that file's row-lock barrier would count as queued.
 *
 * @gameWideLock exclusive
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

// Overall Earnings fixtures (review-1 of Equoria-ltzro). Horse.totalEarnings is the
// stored figure; results settled before Equoria-xal4m paid prizeWon without adding
// it there, so the rows below set both as the game holds them.
const unsold = {};
const shortSold = {};
const normalSold = {};

/**
 * A settled result row of `horse`, entered by `entrantUserId`, that paid `prizeWon`,
 * settled at `settledAt` (now unless given).
 */
async function settledResult(horse, entrantUserId, prizeWon, placement = 1, settledAt = new Date()) {
  const show = await createTestShow({
    name: 'TestFixture-ltzro-earningsShow',
    discipline: 'Dressage',
    status: 'completed',
    runDate: settledAt,
  });
  await prisma.competitionResult.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      entrantUserId,
      score: 90,
      placement,
      discipline: 'Dressage',
      runDate: settledAt,
      showName: show.name,
      prizeWon,
      createdAt: settledAt,
    },
  });
}

// Equoria-x0xlt fixtures. A settlement before Equoria-xal4m went live (2026-10-23)
// paid prizeWon but never added it to Horse.totalEarnings; one after it adds both.
const beforeEarningsTracked = new Date('2026-10-20T07:00:00Z');
const preTrackingSold = {};
const threeOwners = {};

async function recordSaleHistories() {
  // The seller entered a 500 prize before Equoria-xal4m (never added to the stored
  // figure) and a 200 prize after it (added): 100 earned before any result + 200 =
  // 300 stored. The sale, then a 400 prize the buyer entered: 700 stored.
  preTrackingSold.seller = (await createTestUser()).user;
  preTrackingSold.buyer = (await createTestUser()).user;
  preTrackingSold.horse = await createTestHorse({
    name: 'TestFixture-x0xlt-preTrackingHorse',
    userId: preTrackingSold.seller.id,
    totalEarnings: 300,
  });
  await settledResult(preTrackingSold.horse, preTrackingSold.seller.id, 500, 1, beforeEarningsTracked);
  await settledResult(preTrackingSold.horse, preTrackingSold.seller.id, 200);
  await prisma.horse.update({
    where: { id: preTrackingSold.horse.id },
    data: { userId: preTrackingSold.buyer.id, totalEarnings: 700 },
  });
  await settledResult(preTrackingSold.horse, preTrackingSold.buyer.id, 400);

  // Three owners in a row: 100 earned before any result; the first owner enters a
  // 500 prize (600 stored) and sells; the second enters 300 (900) and sells; the
  // third enters 200 (1100).
  threeOwners.first = (await createTestUser()).user;
  threeOwners.second = (await createTestUser()).user;
  threeOwners.third = (await createTestUser()).user;
  threeOwners.horse = await createTestHorse({
    name: 'TestFixture-x0xlt-threeOwnersHorse',
    userId: threeOwners.first.id,
    totalEarnings: 600,
  });
  await settledResult(threeOwners.horse, threeOwners.first.id, 500);
  await prisma.horse.update({
    where: { id: threeOwners.horse.id },
    data: { userId: threeOwners.second.id, totalEarnings: 900 },
  });
  await settledResult(threeOwners.horse, threeOwners.second.id, 300);
  await prisma.horse.update({
    where: { id: threeOwners.horse.id },
    data: { userId: threeOwners.third.id, totalEarnings: 1100 },
  });
  await settledResult(threeOwners.horse, threeOwners.third.id, 200);
}

async function recordEarningsHistories() {
  // Never sold: an older prize (500) the stored figure never got, beside 200 the
  // stored figure holds, and a legacy row (no recorded entrant) also outside it.
  unsold.owner = (await createTestUser()).user;
  unsold.horse = await createTestHorse({
    name: 'TestFixture-ltzro-unsoldHorse',
    userId: unsold.owner.id,
    totalEarnings: 200,
  });
  await settledResult(unsold.horse, unsold.owner.id, 500);
  await settledResult(unsold.horse, null, 100, 2);

  // Sold, and the stored figure (200, pre-result earnings) is smaller than the
  // prize the seller entered before Equoria-xal4m (500, never added to it). The
  // buyer also owns a never-sold horse with 1000 stored.
  shortSold.seller = (await createTestUser()).user;
  shortSold.buyer = (await createTestUser()).user;
  shortSold.horse = await createTestHorse({
    name: 'TestFixture-ltzro-shortSoldHorse',
    userId: shortSold.seller.id,
    totalEarnings: 200,
  });
  await settledResult(shortSold.horse, shortSold.seller.id, 500);
  await prisma.horse.update({ where: { id: shortSold.horse.id }, data: { userId: shortSold.buyer.id } });
  await createTestHorse({
    name: 'TestFixture-ltzro-buyerOtherHorse',
    userId: shortSold.buyer.id,
    totalEarnings: 1000,
  });

  // Sold, normal case: 300 earned before any result, then a 500 prize the seller
  // entered (added to the stored figure, 800), the sale, and a 200 prize the buyer
  // entered (1000 stored).
  normalSold.seller = (await createTestUser()).user;
  normalSold.buyer = (await createTestUser()).user;
  normalSold.horse = await createTestHorse({
    name: 'TestFixture-ltzro-normalSoldHorse',
    userId: normalSold.seller.id,
    totalEarnings: 800,
  });
  await settledResult(normalSold.horse, normalSold.seller.id, 500);
  await prisma.horse.update({
    where: { id: normalSold.horse.id },
    data: { userId: normalSold.buyer.id, totalEarnings: 1000 },
  });
  await settledResult(normalSold.horse, normalSold.buyer.id, 200);
}

beforeAll(async () => {
  await settleRiddenThenSell();
  await enterConformationThenSellThenSettle();
  await recordLegacyResult();
  await recordEarningsHistories();
  await recordSaleHistories();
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

describe('Overall Earnings moves only what a sale moves (Equoria-ltzro review-1)', () => {
  const earnings = async userId => (await loadPlayerStanding('playerEarnings', userId))?.primaryStat ?? null;

  it('a horse never sold counts exactly its stored totalEarnings, as before, even when older prizes are missing from it', async () => {
    // Today's board: SUM(Horse.totalEarnings) of the owner's horses = 200. The
    // 500 prize from before Equoria-xal4m and the legacy 100 are not added on top.
    expect(await earnings(unsold.owner.id)).toBe(200);
  });

  it('a sold horse whose stored figure is smaller than the prize the seller entered: no negative share, no double count', async () => {
    // The seller is credited exactly the prize they entered.
    expect(await earnings(shortSold.seller.id)).toBe(500);
    // The buyer's share of the sold horse is 200 - 500, clamped at 0: their
    // figure is their other horse's 1000, neither reduced (700) nor increased.
    expect(await earnings(shortSold.buyer.id)).toBe(1000);
    const summary = await rankSummary(shortSold.buyer.id);
    expect(summary.playerEarnings).toBe(1000);
  });

  it('a sold horse, normal case: the seller keeps their prize, the buyer keeps the rest of the stored figure', async () => {
    expect(await earnings(normalSold.seller.id)).toBe(500);
    // 1000 stored - 500 the seller entered = the 300 earned before any result
    // plus the 200 the buyer entered.
    expect(await earnings(normalSold.buyer.id)).toBe(500);
    const seller = await rankSummary(normalSold.seller.id);
    expect(seller.playerEarnings).toBe(500);
  });
});

describe('Overall Earnings after a sale takes from the buyer only prizes the stored figure holds (Equoria-x0xlt)', () => {
  const earnings = async userId => (await loadPlayerStanding('playerEarnings', userId))?.primaryStat ?? null;

  it('a prize the seller entered before Equoria-xal4m is credited to the seller and not taken from the buyer', async () => {
    // The seller: both prizes they entered, 500 + 200.
    expect(await earnings(preTrackingSold.seller.id)).toBe(700);
    // The buyer: 700 stored minus only the 200 the stored figure holds = the 100
    // earned before any result plus the 400 they entered. The 500 was never in it.
    expect(await earnings(preTrackingSold.buyer.id)).toBe(500);
    const buyer = await rankSummary(preTrackingSold.buyer.id);
    expect(buyer.playerEarnings).toBe(500);
  });

  it('three owners in a row: each earlier owner keeps exactly their prizes, the current owner the rest', async () => {
    expect(await earnings(threeOwners.first.id)).toBe(500);
    expect(await earnings(threeOwners.second.id)).toBe(300);
    // 1100 stored - 500 - 300 = the 100 earned before any result + the 200 entered.
    expect(await earnings(threeOwners.third.id)).toBe(300);
    const summaries = await Promise.all(
      [threeOwners.first, threeOwners.second, threeOwners.third].map(u => rankSummary(u.id)),
    );
    expect(summaries.map(s => s.playerEarnings)).toEqual([500, 300, 300]);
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
