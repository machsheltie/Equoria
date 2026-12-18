/**
 * A paid staff-marketplace refresh shows once in Bank history, as spending
 * (Equoria-7rh8m, audit F2; the read rules are Equoria-qyhir).
 *
 * The groom refresh (100 coins) writes a player debit row and a game-side burn
 * row; the Bank history hides the game-side row as the mirror of the player row.
 * The rider refresh (50 coins) writes only the game-side burn row, which the
 * history shows once with its direction reversed, so the player still sees one
 * spending row. Each case here proves the fee appears exactly once.
 *
 * Every move is made by the real code: the paid refresh over HTTP, the history
 * read through the real GET /api/v1/users/transactions route. Real backend, real
 * database (the lane DB the run is given), id-scoped cleanup.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { createFundedShowFixtures } from '../../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { marketplaceConfig as groomConfig } from '../../modules/grooms/services/groomMarketplace.mjs';
import { riderMarketplaceConfig } from '../../modules/riders/services/riderMarketplace.mjs';
import { trainerMarketplaceConfig } from '../../modules/trainers/services/trainerMarketplace.mjs';

const ORIGIN = 'http://localhost:3000';

const fx = createFundedShowFixtures('TestFixture-7rh8m');
const cleanup = createCleanupTracker();
const userIds = [];

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

/** The history the page receives, as `category:type:amount` strings. */
async function historyOf(user) {
  const res = await request(app)
    .get('/api/v1/users/transactions')
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .query({ pageSize: 100 });
  expect(res.status).toBe(200);
  return res.body.data;
}

const shape = rows => rows.map(t => `${t.category}:${t.type}:${t.amount}`).sort();

/** A marketplace refreshed moments ago, so the next refresh is a paid one. */
async function seedPaidState(userId, staffType) {
  await prisma.staffMarketplaceState.upsert({
    where: { userIdStaffType: { userId, staffType } },
    create: { userId, staffType, offers: [], lastRefresh: new Date(), refreshCount: 1 },
    update: { lastRefresh: new Date(), refreshCount: 1 },
  });
}

/** Paid refresh over HTTP: force=true, as the one-click button sends it. */
async function paidRefresh(user, path) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ force: true });
}

describe('Bank history: a paid staff marketplace refresh shows once, as spending (Equoria-7rh8m)', () => {
  afterAll(async () => {
    await prisma.staffMarketplaceState
      .deleteMany({ where: { userId: { in: userIds } } })
      .catch(err => console.warn(`[cleanup] staffMarketplaceState: ${err.message}`));
    await cleanup.run();
    await fx.cleanup();
  }, 60_000);

  it('a groom refresh fee (100) is one spending row', async () => {
    const buyer = await fx.makeUser(5000, 'groomRefresh');
    userIds.push(buyer.id);
    await seedPaidState(buyer.id, 'groom');

    const res = await paidRefresh(buyer, '/api/v1/groom-marketplace/refresh');
    expect(res.status).toBe(200);

    const history = await historyOf(buyer);
    expect(shape(history.transactions)).toEqual([`groomMarketplaceRefresh:debit:${groomConfig.premiumRefreshCost}`]);
    expect(history.total).toBe(1);
  }, 60_000);

  it('a rider refresh fee (50) is one spending row', async () => {
    const buyer = await fx.makeUser(5000, 'riderRefresh');
    userIds.push(buyer.id);
    await seedPaidState(buyer.id, 'rider');

    const res = await paidRefresh(buyer, '/api/v1/riders/marketplace/refresh');
    expect(res.status).toBe(200);

    const history = await historyOf(buyer);
    expect(shape(history.transactions)).toEqual([
      `riderMarketplaceRefreshBurn:debit:${riderMarketplaceConfig.premiumRefreshCost}`,
    ]);
    expect(history.total).toBe(1);
  }, 60_000);

  it('a trainer refresh fee (50) is one spending row', async () => {
    const buyer = await fx.makeUser(5000, 'trainerRefresh');
    userIds.push(buyer.id);
    await seedPaidState(buyer.id, 'trainer');

    const res = await paidRefresh(buyer, '/api/v1/trainers/marketplace/refresh');
    expect(res.status).toBe(200);

    const history = await historyOf(buyer);
    expect(shape(history.transactions)).toEqual([
      `trainerMarketplaceRefreshBurn:debit:${trainerMarketplaceConfig.premiumRefreshCost}`,
    ]);
    expect(history.total).toBe(1);
  }, 60_000);
});
