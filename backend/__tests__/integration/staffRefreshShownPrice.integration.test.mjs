/**
 * A paid staff-marketplace refresh charges only the fee its button showed (Equoria-6ylxn.4).
 *
 * The request carries `price`, exactly what the pressed button showed. A missing, wrong or
 * text price is refused with 409 `priceChanged` and the fee now, and neither the coins nor
 * the list move. A free refresh charges nothing and looks at no price.
 *
 * Real routes, real database (the lane DB the run is given), id-scoped cleanup.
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
import { trainerMarketplaceConfig } from '../../modules/trainers/services/trainerMarketplace.mjs';

const ORIGIN = 'http://localhost:3000';

const fx = createFundedShowFixtures('TestFixture-6ylxn4');
const cleanup = createCleanupTracker();
const userIds = [];

const doors = [
  { staffType: 'groom', path: '/api/v1/groom-marketplace/refresh', fee: groomConfig.premiumRefreshCost },
  {
    staffType: 'trainer',
    path: '/api/v1/trainers/marketplace/refresh',
    fee: trainerMarketplaceConfig.premiumRefreshCost,
  },
];

const longAgo = new Date('2000-01-01T00:00:00Z');

/** A player whose list was last refreshed at `lastRefresh`: just now means the next one is paid. */
async function playerWithList(staffType, money, lastRefresh = new Date()) {
  const user = await fx.makeUser(money, staffType);
  userIds.push(user.id);
  await prisma.staffMarketplaceState.create({
    data: { userId: user.id, staffType, offers: [], lastRefresh, refreshCount: 1 },
  });
  return user;
}

async function press(user, path, body) {
  const csrf = await fetchCsrf(app);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

/** Everything a refresh may change: the coins, the list and the ledger. */
async function standing(user, staffType) {
  const { money } = await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } });
  const list = await prisma.staffMarketplaceState.findUnique({
    where: { userIdStaffType: { userId: user.id, staffType } },
    select: { offers: true, lastRefresh: true, refreshCount: true },
  });
  const ledgerRows = await prisma.userTransaction.count({ where: { userId: user.id } });
  return { money, list, ledgerRows };
}

describe.each(doors)('A $staffType list refresh and the fee on its button', ({ staffType, path, fee }) => {
  afterAll(async () => {
    await prisma.staffMarketplaceState
      .deleteMany({ where: { userId: { in: userIds } } })
      .catch(err => console.warn(`[cleanup] staffMarketplaceState: ${err.message}`));
  }, 60_000);

  it.each([
    ['no price, as a page opened before this sends', {}],
    ['a lower price', { price: fee - 1 }],
    ['a higher price', { price: fee + 1 }],
    ['a zero price, as an unread button would show', { price: 0 }],
    ['the fee as text', { price: String(fee) }],
  ])(
    'refuses a paid refresh with %s, and leaves coins and list alone',
    async (_name, extra) => {
      const player = await playerWithList(staffType, 5000);
      const before = await standing(player, staffType);

      const res = await press(player, path, { force: true, ...extra });

      expect(res.status).toBe(409);
      expect(res.body.data).toEqual({ code: 'priceChanged', currentPrice: fee });
      expect(await standing(player, staffType)).toEqual(before);
    },
    60_000,
  );

  it('answers a wrong price before the balance is looked at', async () => {
    const player = await playerWithList(staffType, 0);

    const res = await press(player, path, { force: true, price: fee - 1 });

    expect(res.status).toBe(409);
    expect(res.body.data).toEqual({ code: 'priceChanged', currentPrice: fee });
  }, 60_000);

  it('charges the fee once when the button showed it', async () => {
    const player = await playerWithList(staffType, 5000);

    const res = await press(player, path, { force: true, price: fee });

    expect(res.status).toBe(200);
    const after = await standing(player, staffType);
    expect(after.money).toBe(5000 - fee);
    expect(after.list.refreshCount).toBe(2);
  }, 60_000);

  it.each([
    ['a free button', { force: false }],
    ['a button still showing the fee', { force: true, price: fee }],
    ['a page that sends no price', { force: true }],
  ])(
    'charges nothing for a refresh that is free by now, pressed on %s',
    async (_name, body) => {
      const player = await playerWithList(staffType, 5000, longAgo);

      const res = await press(player, path, body);

      expect(res.status).toBe(200);
      const after = await standing(player, staffType);
      expect(after.money).toBe(5000);
      expect(after.list.refreshCount).toBe(2);
      expect(after.ledgerRows).toBe(0);
    },
    60_000,
  );
});

afterAll(async () => {
  await cleanup.run();
  await fx.cleanup();
}, 60_000);
