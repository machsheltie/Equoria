/**
 * After a horse is sold, the notices about its past results follow the player
 * who entered them (Equoria-snjio; owner ruling q256, Equoria-r9q06).
 *
 * The defect: three surfaces still read results through the horse's CURRENT
 * owner after r9q06 moved player records onto the entrant:
 *   - Next Actions' `check-results` counted unviewed results on the player's
 *     horses, so the buyer was told to check the seller's results and the
 *     seller was never told;
 *   - POST /competition/results/viewed marked results on the player's horses,
 *     so the buyer could clear the seller's notice and the seller could not;
 *   - the Community hub's news named the horse's current owner beside a win
 *     the seller earned.
 *
 * Real DB, real HTTP. The show is created, entered and settled through the
 * production paths, and the sale goes through POST /marketplace/buy. Scoped,
 * fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prize = 1000;
const entryFee = prize / 10;
const salePrice = 500;
// Newer than any real result, so the win leads the hub's short list of wins.
const frontOfList = new Date('2099-01-01T00:00:00Z');

const fx = createFundedShowFixtures('TestFixture-snjio');
const saleCleanup = createCleanupTracker();

let seller;
let buyer;
let soldHorse;
let showId;

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function checkResultsFor(user) {
  const res = await request(app)
    .get('/api/v1/next-actions')
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);
  expect(res.status).toBe(200);
  return res.body.data.actions.filter(a => a.type === 'check-results');
}

async function markViewed(user, showIds) {
  const token = tokenFor(user);
  // The CSRF token is minted under the session the POST resolves (Equoria-plw0h).
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/competition/results/viewed')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ showIds });
}

async function buy(user, horseId) {
  const token = tokenFor(user);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(`/api/v1/marketplace/buy/${horseId}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ price: salePrice });
}

const resultRow = () =>
  prisma.competitionResult.findFirst({
    where: { showId, horseId: soldHorse.id },
    select: { id: true, entrantUserId: true, placement: true, viewedAt: true },
  });

beforeAll(async () => {
  // Registered before seeding, so a failure mid-seed still removes the sale rows.
  const parties = () => ({ in: [seller?.id, buyer?.id].filter(Boolean) });
  saleCleanup.add(() => prisma.notification.deleteMany({ where: { userId: parties() } }), 'sale notifications');
  saleCleanup.add(() => soldHorse && prisma.horseSale.deleteMany({ where: { horseId: soldHorse.id } }), 'horse sale');

  const show = await fx.buildClosedShow({ prize, entryFee, entrantCount: 1 });
  showId = show.showId;
  seller = show.entrants[0].owner;
  soldHorse = show.entrants[0].horse;
  await executeClosedShows({ body: { showIds: [showId] } }, null);

  // The sale: the seller lists the settled horse and the buyer buys it.
  buyer = await fx.makeUser(salePrice, 'buyer');
  await prisma.horse.update({
    where: { id: soldHorse.id },
    data: { forSale: true, salePrice },
  });
  const sale = await buy(buyer, soldHorse.id);
  expect(sale.status).toBe(200);
}, 120000);

afterAll(async () => {
  await saleCleanup.run();
  await fx.cleanup();
}, 60000);

describe('a sold horse’s result notices follow the entrant (Equoria-snjio)', () => {
  it('the horse now belongs to the buyer and its unviewed win names the seller as entrant', async () => {
    const horse = await prisma.horse.findUnique({
      where: { id: soldHorse.id },
      select: { userId: true },
    });
    expect(horse.userId).toBe(buyer.id);
    expect(await resultRow()).toMatchObject({
      entrantUserId: seller.id,
      placement: 1,
      viewedAt: null,
    });
  });

  it('Next Actions tells the seller to check the result and tells the buyer nothing', async () => {
    const sellerCards = await checkResultsFor(seller);
    expect(sellerCards).toHaveLength(1);
    expect(sellerCards[0].metadata).toMatchObject({ count: 1, showId });

    expect(await checkResultsFor(buyer)).toEqual([]);
  });

  it('only the seller can mark the result viewed, and that clears the seller’s notice', async () => {
    const byBuyer = await markViewed(buyer, [showId]);
    expect(byBuyer.status).toBe(200);
    expect(byBuyer.body.markedCount).toBe(0);
    expect((await resultRow()).viewedAt).toBeNull();

    const bySeller = await markViewed(seller, [showId]);
    expect(bySeller.status).toBe(200);
    expect(bySeller.body.markedCount).toBe(1);
    expect((await resultRow()).viewedAt).not.toBeNull();

    expect(await checkResultsFor(seller)).toEqual([]);
  });

  it('the Community hub names the seller beside the win, not the buyer', async () => {
    const row = await resultRow();
    await prisma.competitionResult.update({ where: { id: row.id }, data: { runDate: frontOfList } });

    const res = await request(app)
      .get('/api/v1/users/community/activity')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${tokenFor(buyer)}`);
    expect(res.status).toBe(200);

    const win = res.body.data.find(item => item.id === `win-${row.id}`);
    expect(win).toBeDefined();
    expect(win.description).toContain(`${seller.username}'s horse ${soldHorse.name} won`);
    expect(win.description).not.toContain(buyer.username);
  });
});
