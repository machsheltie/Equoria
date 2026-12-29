/**
 * An open show's entry list names the player who entered the horse, not the
 * horse's current owner, when the horse is sold mid-window (Equoria-bm9ag;
 * owner ruling q256, Equoria-r9q06: the entrant keeps the result and prize).
 *
 * The defect: GET /competition/show/:showId/entries returned `ownerId` and
 * `ownerName` from `horse.user`, so once a horse entered by the seller was
 * bought during the 7-day window, the field named the buyer, although the
 * show still settles to the seller (ShowEntry.userId).
 *
 * Real DB, real HTTP. The show is created and entered through the production
 * controllers, the sale goes through POST /marketplace/buy, and the show
 * settles through the real executor. Scoped, fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { createFundedShowFixtures, moneyOf } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prize = 1000;
const entryFee = prize / 10;
const salePrice = 500;

const fx = createFundedShowFixtures('TestFixture-bm9ag');
const saleCleanup = createCleanupTracker();

let seller;
let buyer;
let observer;
let soldHorse;
let showId;

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

function getEntries(viewer) {
  return request(app)
    .get(`/api/v1/competition/show/${showId}/entries`)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(viewer)}`);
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

beforeAll(async () => {
  // Registered before seeding, so a failure mid-seed still removes the sale rows.
  const parties = () => ({ in: [seller?.id, buyer?.id].filter(Boolean) });
  saleCleanup.add(
    () => prisma.notification.deleteMany({ where: { userId: parties() } }),
    'sale and result notifications',
  );
  saleCleanup.add(() => soldHorse && prisma.horseSale.deleteMany({ where: { horseId: soldHorse.id } }), 'horse sale');

  // 1. The seller enters a horse while the show is open.
  const { showId: createdShowId } = await fx.createFundedShow({ prize, entryFee });
  showId = createdShowId;
  const entrant = await fx.makeEntrant(entryFee);
  seller = entrant.owner;
  soldHorse = entrant.horse;
  const entered = await fx.enter(showId, entrant);
  expect(entered.statusCode).toBe(201);

  // 2. Mid-window, the seller lists the horse and the buyer buys it.
  buyer = await fx.makeUser(salePrice, 'buyer');
  observer = await fx.makeUser(0, 'observer');
  await prisma.horse.update({ where: { id: soldHorse.id }, data: { forSale: true, salePrice } });
  const sale = await buy(buyer, soldHorse.id);
  expect(sale.status).toBe(200);
}, 120000);

afterAll(async () => {
  await saleCleanup.run();
  await fx.cleanup();
}, 60000);

describe('open-show entry list names the entrant after a mid-window sale (Equoria-bm9ag)', () => {
  it('the horse belongs to the buyer while its entry still records the seller', async () => {
    const horse = await prisma.horse.findUnique({
      where: { id: soldHorse.id },
      select: { userId: true },
    });
    expect(horse.userId).toBe(buyer.id);
    const entry = await prisma.showEntry.findFirst({
      where: { showId, horseId: soldHorse.id },
      select: { userId: true },
    });
    expect(entry.userId).toBe(seller.id);
  });

  it.each([
    ['an observer', () => observer],
    ['the buyer', () => buyer],
  ])('names the seller, not the buyer, when %s scouts the field', async (_label, viewer) => {
    const res = await getEntries(viewer());

    expect(res.status).toBe(200);
    expect(res.body.entryCount).toBe(1);
    const [row] = res.body.entries;
    expect(Object.keys(row).sort()).toEqual(
      ['breed', 'enteredAt', 'entryId', 'horseId', 'level', 'name', 'ownerId', 'ownerName', 'topStats'].sort(),
    );
    expect(row.horseId).toBe(soldHorse.id);
    expect(row.name).toBe(soldHorse.name);
    expect(row.ownerId).toBe(seller.id);
    expect(row.ownerName).toBe(seller.username);
    expect(JSON.stringify(res.body)).not.toContain(buyer.id);
    expect(JSON.stringify(res.body)).not.toContain(buyer.username);
  });

  it('the show settles to the seller the list names: result and prize go to the entrant', async () => {
    const sellerBefore = await moneyOf(seller.id);
    const buyerBefore = await moneyOf(buyer.id);

    await fx.close(showId);
    await executeClosedShows({ body: { showIds: [showId] } }, null);

    const result = await prisma.competitionResult.findFirst({
      where: { showId, horseId: soldHorse.id },
      select: { entrantUserId: true, placement: true, prizeWon: true },
    });
    expect(result).toMatchObject({ entrantUserId: seller.id, placement: 1 });
    // prizeWon is a Decimal column.
    const prizeWon = Number(result.prizeWon);
    expect(prizeWon).toBe(prize / 2);
    expect((await moneyOf(seller.id)) - sellerBefore).toBe(prizeWon);
    expect(await moneyOf(buyer.id)).toBe(buyerBefore);
  });
});
