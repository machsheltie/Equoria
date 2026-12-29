/**
 * buyHorseReturnedTackAuthoredName.integration.test.mjs (Equoria-g5mya)
 *
 * A sale takes the tack off the horse and gives it back to the seller. For an
 * item the seller holds no inventory record for, a record is derived, and the
 * Inventory page shows its name. That record used to be named with the raw item
 * id whenever the id was not a shop catalogue item (a crafted item, a retired
 * id). Players never see a code name (owner ruling 2026-10-23): the record
 * carries the item's authored name, the one the horse page Tack tab shows, or
 * "Unnamed <slot>" for an id the game no longer knows.
 *
 * Which items are returned does not change: each item on the horse still gives
 * exactly one record, off the horse.
 *
 * Real DB, real HTTP + CSRF, real marketplace endpoint, scoped fixtures.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { seedLegacyShopTack } from '../../../__tests__/helpers/tackShopBuy.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-g5mya-sale';
const uniq = () => randomBytes(6).toString('hex');

async function makeUser(role, money) {
  const suffix = uniq();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${role}-${suffix}`,
      email: `${fixturePrefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'ReturnedTack',
      lastName: role,
      money,
    },
  });
  return { id: user.id, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function sellerInventory(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
  return Array.isArray(row?.settings?.inventory) ? row.settings.inventory : [];
}

describe('tack returned to the seller on a sale carries its authored name (Equoria-g5mya)', () => {
  const cleanup = createCleanupTracker();
  let seller;
  let buyer;
  let horse;

  beforeEach(async () => {
    const userIds = () => [seller?.id, buyer?.id].filter(Boolean);
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds() } } }), 'notification');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds() } } }), 'userTransaction');
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: horse?.id ?? -1 } }), 'horseSale');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse?.id ?? -1 } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'user');

    seller = await makeUser('seller', 0);
    buyer = await makeUser('buyer', 10000);
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${uniq()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: seller.id,
        healthStatus: 'Excellent',
        forSale: true,
        salePrice: 400,
      }),
    });
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  async function sell() {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post(`/api/v1/marketplace/buy/${horse.id}`)
      .set('Authorization', `Bearer ${buyer.token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ price: 400 });
    expect(res.status).toBe(200);
    return sellerInventory(seller.id);
  }

  it('names crafted, catalogue and unknown items by their authored names, never the id', async () => {
    await seedLegacyShopTack(horse.id, { id: 'show-halter', category: 'halter' });
    await seedLegacyShopTack(horse.id, { id: 'crafted-precision-bridle', category: 'bridle' });
    await seedLegacyShopTack(horse.id, { id: 'forgottenTrailPad', category: 'saddlePad' });
    await seedLegacyShopTack(horse.id, { id: 'forgottenRibbon', category: 'decorative' });

    const inventory = await sell();

    // The returned set is unchanged: one record per item, all off the horse.
    expect(inventory).toHaveLength(4);
    const byItem = Object.fromEntries(inventory.map(record => [record.itemId, record]));
    expect(byItem['show-halter']).toMatchObject({
      id: `${horse.id}-show-halter`,
      category: 'halter',
      name: 'Show Halter',
      equippedToHorseId: null,
    });
    expect(byItem['crafted-precision-bridle']).toMatchObject({
      id: `${horse.id}-crafted-precision-bridle`,
      category: 'bridle',
      name: 'Artisan Precision Bridle',
      equippedToHorseId: null,
    });
    expect(byItem.forgottenTrailPad).toMatchObject({
      id: `${horse.id}-forgottenTrailPad`,
      category: 'saddlePad',
      name: 'Unnamed saddle pad',
      equippedToHorseId: null,
    });
    expect(byItem.forgottenRibbon).toMatchObject({
      id: `${horse.id}-forgottenRibbon`,
      category: 'decorative',
      name: 'Unnamed decorative',
      equippedToHorseId: null,
    });
    for (const record of inventory) {
      expect(record.name).not.toBe(record.itemId);
    }
  });
});
