/**
 * Bank history never hides the only record of a real money move
 * (Equoria-qyhir fix round 1).
 *
 * A game-side ledger row with no player row of its own (a show prize funded
 * into escrow, a prize paid out) is the only record of that move. It must not
 * be hidden because some other player row happens to have the same amount in
 * the opposite direction at the same moment. Three real cases, all driven by
 * the real show, store and settlement code against the real database:
 *   S1  the host enters their own horse as the sole entrant of their own show
 *   S2  the host funds a 1000 prize and buys a 1000 Horse Trader horse at once
 *   S3  a player is paid a 500 prize and receives 500 host fees in one sweep
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { executeClosedShows } from '../../modules/competition/shows/showExecutionService.mjs';
import { createFundedShowFixtures } from '../../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const dir = dirname(fileURLToPath(import.meta.url));
const PRIZE = 1000;
const FEE = 100;

const fx = createFundedShowFixtures('TestFixture-qyhirf1');
const cleanup = createCleanupTracker();
const horseIds = [];

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });
const shape = rows => rows.map(t => `${t.category}:${t.type}:${t.amount}`).sort();

async function historyOf(user) {
  const res = await request(app)
    .get('/api/v1/users/transactions')
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .query({ pageSize: 100 });
  expect(res.status).toBe(200);
  return res.body.data;
}

/** An entrant whose horse and rider belong to `owner`, who can pay the fee. */
async function entrantFor(owner) {
  const made = await fx.makeEntrant(0);
  await prisma.horse.update({ where: { id: made.horse.id }, data: { userId: owner.id } });
  await prisma.rider.updateMany({ where: { userId: made.owner.id }, data: { userId: owner.id } });
  await prisma.user.update({ where: { id: owner.id }, data: { money: { increment: FEE } } });
  return { owner, horse: made.horse };
}

describe('Bank history keeps every real move (Equoria-qyhir fix round 1)', () => {
  let breedId;

  beforeAll(async () => {
    const names = Object.keys(JSON.parse(readFileSync(resolve(dir, '../../data/breedStarterStats.json'), 'utf8')));
    const [breed] = await prisma.$queryRaw`
      SELECT id FROM breeds
       WHERE name = ANY(${names})
         AND jsonb_typeof("breedGeneticProfile"->'ratingProfiles') = 'object'
       ORDER BY id LIMIT 1`;
    if (!breed) {
      throw new Error('bankHistoryNoHiddenMoves needs a seeded breed; refusing to skip silently.');
    }
    breedId = breed.id;
  }, 30_000);

  afterAll(async () => {
    await cleanup.run();
    await fx.cleanup();
  }, 60_000);

  it('S1: a host who enters their own horse as sole entrant sees the 500 prize AND the 500 refund', async () => {
    const { creator, showId } = await fx.createFundedShow({ prize: PRIZE, entryFee: FEE });
    const entrant = await entrantFor(creator);
    expect((await fx.enter(showId, entrant)).statusCode).toBe(201);
    await fx.close(showId);
    await executeClosedShows({ body: { showIds: [showId] } }, null);

    const history = await historyOf(creator);
    expect(shape(history.transactions)).toEqual(
      [
        `showCreatePrizeEscrow:debit:${PRIZE}`,
        `competitionEntry:debit:${FEE}`,
        'showPayoutPrize:credit:500',
        'showUnpaidPrizeRefund:credit:500',
        `showEntryFeesReceived:credit:${FEE}`,
      ].sort(),
    );
  }, 120_000);

  it('S2: funding a 1000 prize beside a 1000 Horse Trader buy shows both spends', async () => {
    const { creator } = await fx.createFundedShow({ prize: PRIZE, entryFee: FEE });
    await prisma.user.update({ where: { id: creator.id }, data: { money: { increment: PRIZE } } });
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${tokenFor(creator)}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ breedId, sex: 'Mare' });
    expect(res.status).toBe(201);
    horseIds.push(res.body.data.horse.id);

    const history = await historyOf(creator);
    expect(shape(history.transactions)).toEqual(
      [`showCreatePrizeEscrow:debit:${PRIZE}`, `horseTraderPurchase:debit:${PRIZE}`].sort(),
    );
  }, 120_000);

  it('S3: a 500 prize payout and 500 host fees in one sweep both show', async () => {
    // P hosts show B (5 entrants, 100 each = 500 fees) and is the sole entrant of show A (500 for 1st).
    const showB = await fx.buildClosedShow({ prize: PRIZE, entryFee: FEE, entrantCount: 5 });
    const player = showB.creator;
    const showA = await fx.createFundedShow({ prize: PRIZE, entryFee: FEE });
    expect((await fx.enter(showA.showId, await entrantFor(player))).statusCode).toBe(201);
    await fx.close(showA.showId);
    await executeClosedShows({ body: { showIds: [showA.showId, showB.showId] } }, null);

    const history = await historyOf(player);
    const seen = shape(history.transactions);
    expect(seen).toContain('showPayoutPrize:credit:500');
    expect(seen).toContain(`showEntryFeesReceived:credit:${FEE * 5}`);
    expect(seen).toContain(`showCreatePrizeEscrow:debit:${PRIZE}`);
    expect(seen).toContain(`competitionEntry:debit:${FEE}`);
  }, 120_000);
});
