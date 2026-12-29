/**
 * The open shows list's "unentered only" filter follows the horse after a
 * mid-window sale (Equoria-62nke; owner ruling Q-DESK-512 B, 2026-12-07):
 * hide any show the player's horse is already entered in, whoever entered
 * it. After a sale the buyer does not see a show the seller entered that
 * horse in. The seller still does not see it either, because the entry and
 * its result stay the seller's (owner ruling q256).
 *
 * Guards openShowsController.mjs `entries.none` matching both the entrant
 * (ShowEntry.userId) and the horse's current owner (horse.userId); an
 * entrant-only condition makes the buyer case fail.
 *
 * Real DB, real HTTP, real marketplace sale. Scoped, fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prize = 1000;
const entryFee = prize / 10;
const salePrice = 500;
const filterQuery = 'discipline=dressage&level=1&showType=ridden';

const fx = createFundedShowFixtures('TestFixture-62nkeFollowsHorse');
const saleCleanup = createCleanupTracker();

let seller;
let buyer;
let bystander;
let soldHorse;
let showId;

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function collectOpenShowIds(viewer, query) {
  const ids = new Set();
  const token = tokenFor(viewer);
  for (let page = 1; page <= 200; page += 1) {
    const res = await request(app)
      .get(`/api/v1/competition?${query}&limit=100&page=${page}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    for (const item of res.body.data) {
      ids.add(item.id);
    }
    if (!res.body.pagination.hasNextPage) {
      break;
    }
  }
  return ids;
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
  const parties = () => ({ in: [seller?.id, buyer?.id].filter(Boolean) });
  saleCleanup.add(() => prisma.notification.deleteMany({ where: { userId: parties() } }), 'sale notifications');
  saleCleanup.add(
    () => (soldHorse ? prisma.horseSale.deleteMany({ where: { horseId: soldHorse.id } }) : Promise.resolve()),
    'horse sale',
  );

  // The seller enters a horse in an open Dressage level 1 show.
  const created = await fx.createFundedShow({ prize, entryFee });
  showId = created.showId;
  const sellerEntrant = await fx.makeEntrant(entryFee);
  seller = sellerEntrant.owner;
  soldHorse = sellerEntrant.horse;
  const entered = await fx.enter(showId, sellerEntrant);
  expect(entered.statusCode).toBe(201);

  // The buyer has their own eligible horse, so the show is one they could enter.
  const buyerEntrant = await fx.makeEntrant(salePrice + entryFee);
  buyer = buyerEntrant.owner;

  // A third player with an eligible horse and no part in the sale.
  const bystanderEntrant = await fx.makeEntrant(entryFee);
  bystander = bystanderEntrant.owner;

  // The seller lists the entered horse and the buyer buys it through the real marketplace route.
  await prisma.horse.update({ where: { id: soldHorse.id }, data: { forSale: true, salePrice } });
  const sale = await buy(buyer, soldHorse.id);
  expect(sale.status).toBe(200);
  const after = await prisma.horse.findUnique({ where: { id: soldHorse.id }, select: { userId: true } });
  expect(after.userId).toBe(buyer.id);
  const entry = await prisma.showEntry.findFirst({
    where: { showId, horseId: soldHorse.id },
    select: { userId: true },
  });
  expect(entry.userId).toBe(seller.id);
}, 120000);

afterAll(async () => {
  await saleCleanup.run();
  await fx.cleanup();
}, 60000);

describe('open shows unenteredOnly filter follows the horse after a mid-window sale (Equoria-62nke, Q-DESK-512 B)', () => {
  it('hides the show from the buyer, whose horse the seller entered in it', async () => {
    const buyerUnentered = await collectOpenShowIds(buyer, `unenteredOnly=true&${filterQuery}`);
    expect(buyerUnentered.has(showId)).toBe(false);

    const buyerAll = await collectOpenShowIds(buyer, `unenteredOnly=false&${filterQuery}`);
    expect(buyerAll.has(showId)).toBe(true);
  });

  it('still hides the show from the seller, who keeps the entry', async () => {
    const sellerUnentered = await collectOpenShowIds(seller, `unenteredOnly=true&${filterQuery}`);
    expect(sellerUnentered.has(showId)).toBe(false);
  });

  it('shows it to a player with no entry and no horse in it', async () => {
    const bystanderUnentered = await collectOpenShowIds(bystander, `unenteredOnly=true&${filterQuery}`);
    expect(bystanderUnentered.has(showId)).toBe(true);
  });
});
