/**
 * Show results list names the player who entered the horse, not the current
 * owner after a sale (Equoria-6p8ql; owner ruling q256, Equoria-r9q06).
 *
 * The defect: `competitionResultRecord.toResultView` returned `ownerName` from
 * `horse.user.username` (the horse's current owner). When a horse was sold
 * after a show settled, the buyer's name replaced the seller's name beside the
 * seller's result.
 *
 * Contract:
 *   - `ownerName` comes from `CompetitionResult.entrantUserId` (`entrant.username`).
 *   - When `entrantUserId` is null (a legacy row or an erased entrant account),
 *     `ownerName` is `null` — never falls back to the horse's current owner.
 *   - No other result DTO field regresses.
 *
 * Equoria-j52zs splits the one viewer flag in two:
 *   - `isViewerEntry` (the viewer entered the horse, q256) drives the row
 *     highlight and the prize card, so after a sale the seller keeps them and
 *     the buyer gets neither. A null entrant reads as the horse owner's entry
 *     (Q-DESK-537 A, Equoria-rzuz7); `ownerName` stays null.
 *   - `isViewerHorse` (the viewer owns the horse now) gates `statGain` (R7),
 *     so the buyer sees the gain and the seller does not.
 *
 * Real DB, real Express route (`GET /api/v1/competition/show/:showId/results`),
 * real show creation/entry/settlement, scoped fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const ORIGIN = 'http://localhost:3000';
const PRIZE = 1000;
const entryFee = PRIZE / 10;
const winnerPrize = PRIZE / 2;
const uid = () => randomBytes(5).toString('hex');

const resultKeys = [
  'conformationAward',
  'horseId',
  'horseName',
  'horsePointsAwarded',
  'isViewerEntry',
  'isViewerHorse',
  'ownerName',
  'placement',
  'prizeWon',
  'runDate',
  'resultId',
  'score',
  'statGain',
].sort();

const fx = createFundedShowFixtures('TestFixture-6p8ql');
const legacyCleanup = createCleanupTracker();

let seller;
let buyer;
let observer;
let soldHorse;
let showId;
let recordedStatGains;
let legacyOwner;
let legacyHorse;
let legacyShow;

function getShowResults(targetShowId, viewer) {
  const token = generateTestToken({ id: viewer.id, email: viewer.email, role: 'user' });
  return request(app)
    .get(`/api/v1/competition/show/${targetShowId}/results`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`);
}

beforeAll(async () => {
  // 1. Player A (seller) enters a horse in a show, and the show settles.
  const show = await fx.buildClosedShow({ prize: PRIZE, entryFee, entrantCount: 1 });
  showId = show.showId;
  seller = show.entrants[0].owner;
  soldHorse = show.entrants[0].horse;
  // statGainRng 0 forces the winner's chance-gated stat roll, so the gain the
  // buyer may see (R7) and the seller may not is a real recorded value.
  await executeClosedShows({ body: { showIds: [showId] } }, null, { statGainRng: () => 0 });
  const settled = await prisma.competitionResult.findFirst({
    where: { showId, horseId: soldHorse.id },
    select: { statGains: true },
  });
  recordedStatGains = settled.statGains;

  // 2. The horse is transferred to player B (buyer).
  buyer = await fx.makeUser(0, 'buyer');
  observer = await fx.makeUser(0, 'observer');
  await prisma.horse.update({ where: { id: soldHorse.id }, data: { userId: buyer.id } });

  // 3. A legacy result row where entrantUserId is null, owned by a real player.
  const legacyEntrant = await fx.makeEntrant(0);
  legacyOwner = legacyEntrant.owner;
  legacyHorse = legacyEntrant.horse;
  const legacyRunDate = new Date('2026-10-10T07:00:00.000Z');
  legacyShow = await prisma.show.create({
    data: {
      name: `TestFixture-6p8ql-legacy-${uid()}`,
      discipline: 'Dressage',
      runDate: legacyRunDate,
      prize: 500,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
      status: 'completed',
      executedAt: legacyRunDate,
    },
  });
  legacyCleanup.add(
    () => prisma.competitionResult.deleteMany({ where: { showId: legacyShow.id } }),
    'legacyCompetitionResult',
  );
  legacyCleanup.add(() => prisma.show.deleteMany({ where: { id: legacyShow.id } }), 'legacyShow');
  await prisma.competitionResult.create({
    data: {
      showId: legacyShow.id,
      horseId: legacyHorse.id,
      entrantUserId: null,
      score: 71.25,
      placement: 1,
      discipline: 'Dressage',
      runDate: legacyRunDate,
      showName: legacyShow.name,
      prizeWon: 250,
    },
  });
}, 120000);

afterAll(async () => {
  await legacyCleanup.run();
  await fx.cleanup();
}, 60000);

describe('GET /api/v1/competition/show/:showId/results — entrant attribution after sale (Equoria-6p8ql)', () => {
  it('records the entering player (seller) on the settled result row', async () => {
    const row = await prisma.competitionResult.findFirst({
      where: { showId, horseId: soldHorse.id },
      select: { entrantUserId: true, placement: true },
    });
    expect(row).toEqual({ entrantUserId: seller.id, placement: 1 });
  });

  it('names the seller (entrant), not the buyer, after the horse is sold, with no DTO regression', async () => {
    const res = await getShowResults(showId, observer);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, showId, count: 1 });
    expect(res.body.results).toHaveLength(1);

    const [row] = res.body.results;
    expect(Object.keys(row).sort()).toEqual(resultKeys);
    expect(row.ownerName).toBe(seller.username);
    expect(row.ownerName).not.toBe(buyer.username);
    expect(row).toMatchObject({
      horseId: soldHorse.id,
      horseName: soldHorse.name,
      isViewerEntry: false,
      isViewerHorse: false,
      placement: 1,
      prizeWon: winnerPrize,
      statGain: null,
      conformationAward: null,
    });
    expect(Number.isFinite(row.score)).toBe(true);
    expect(typeof row.runDate).toBe('string');
    expect(Number.isInteger(row.horsePointsAwarded)).toBe(true);

    // Neither player's account id nor raw horse fields leak into the DTO.
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain(seller.id);
    expect(serialized).not.toContain(buyer.id);
    expect(serialized).not.toContain('"horse"');
  });

  it('still names the seller when the buyer views the show results', async () => {
    const res = await getShowResults(showId, buyer);

    expect(res.status).toBe(200);
    const [row] = res.body.results;
    expect(row.ownerName).toBe(seller.username);
    expect(row.ownerName).not.toBe(buyer.username);
  });

  it('records a real stat gain on the settled result, so the R7 checks below are not vacuous', () => {
    expect(recordedStatGains).toMatchObject({ stat: expect.any(String), gain: 1 });
  });

  it('gives the buyer no highlight or prize card (q256) but the stat gain of the horse she now owns (R7)', async () => {
    const res = await getShowResults(showId, buyer);

    expect(res.status).toBe(200);
    const [row] = res.body.results;
    expect(Object.keys(row).sort()).toEqual(resultKeys);
    expect(row).toMatchObject({
      isViewerEntry: false,
      isViewerHorse: true,
      statGain: { stat: recordedStatGains.stat, gain: 1 },
    });
  });

  it("keeps the seller's highlight and prize card (q256) without the stat gain of a horse she sold (R7)", async () => {
    const res = await getShowResults(showId, seller);

    expect(res.status).toBe(200);
    const [row] = res.body.results;
    expect(Object.keys(row).sort()).toEqual(resultKeys);
    expect(row).toMatchObject({
      ownerName: seller.username,
      isViewerEntry: true,
      isViewerHorse: false,
      placement: 1,
      prizeWon: winnerPrize,
      statGain: null,
    });
  });

  it('returns null ownerName when entrantUserId is absent (never falls back to current owner)', async () => {
    const res = await getShowResults(legacyShow.id, observer);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    const [row] = res.body.results;
    expect(Object.keys(row).sort()).toEqual(resultKeys);
    expect(row.ownerName).toBeNull();
    expect(row.ownerName).not.toBe(legacyOwner.username);
    expect(row).toMatchObject({
      horseId: legacyHorse.id,
      horseName: legacyHorse.name,
      placement: 1,
      score: 71.25,
      prizeWon: 250,
      isViewerEntry: false,
      isViewerHorse: false,
      horsePointsAwarded: null,
      statGain: null,
      conformationAward: null,
    });
  });

  // Equoria-rzuz7 (owner ruling Q-DESK-537 A, 2026-12-08): a result with no recorded
  // entrant is the horse owner's on this page, as on My Results and the leaderboards.
  it("gives the horse's owner the highlight and prize card for a result with no recorded entrant", async () => {
    const res = await getShowResults(legacyShow.id, legacyOwner);

    expect(res.status).toBe(200);
    const [row] = res.body.results;
    expect(row).toMatchObject({
      horseId: legacyHorse.id,
      prizeWon: 250,
      isViewerEntry: true,
      isViewerHorse: true,
      ownerName: null,
    });
  });

  it('gives another player no highlight or prize card for a result with no recorded entrant', async () => {
    const res = await getShowResults(legacyShow.id, buyer);

    const [row] = res.body.results;
    expect(row).toMatchObject({ isViewerEntry: false, isViewerHorse: false });
  });
});
