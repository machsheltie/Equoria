/**
 * displacedTackAuthoredName.integration.test.mjs (Equoria-6b1gi)
 *
 * Equipping an item over a piece of tack that has no inventory record gives
 * the pushed-off item a record (Equoria-063xk), so a paid-for item is not
 * destroyed. That record used to be named with the raw item id whenever the
 * id was not a shop catalogue item, and the Inventory and Equip pages show
 * that name. Players never see a code name (owner ruling 2026-10-23): the
 * record carries the item's authored name, the same one the horse page Tack
 * tab shows (Equoria-67wi8), or "Unnamed <slot>" for an id the game no longer
 * knows.
 *
 * Which items are displaced or returned does not change: each case still
 * produces exactly one record for the pushed-off item, off the horse.
 *
 * Real DB, real HTTP + CSRF, real inventory endpoint, scoped fixtures.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { authoredTackName } from '../../index.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { seedLegacyShopTack } from '../../../../__tests__/helpers/tackShopBuy.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-6b1gi-displaced';
const uniq = () => randomBytes(6).toString('hex');

async function post(endpoint, token, body) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(endpoint)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body ?? {});
}

async function readInventory(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
  return Array.isArray(row?.settings?.inventory) ? row.settings.inventory : [];
}

const inventoryRecord = (id, itemId, category, name) => ({
  id,
  itemId,
  category,
  name,
  quantity: 1,
  equippedToHorseId: null,
});

describe('tack pushed off a horse with no inventory record gets its authored name (Equoria-6b1gi)', () => {
  const cleanup = createCleanupTracker();
  let owner;
  let token;
  let horse;

  beforeEach(async () => {
    const tag = uniq();
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${tag}`,
        email: `${fixturePrefix}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Displaced',
        lastName: 'Tack',
        money: 0,
        settings: {},
      },
    });
    token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${tag}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: owner.id,
        healthStatus: 'Excellent',
      }),
    });
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  /**
   * Put `wornId` in `category` with no inventory record, equip `replacement`
   * from inventory over it, and return the one record the pushed-off item got.
   */
  async function displace({ wornId, category, replacement }) {
    await seedLegacyShopTack(horse.id, { id: wornId, category });
    await prisma.user.update({
      where: { id: owner.id },
      data: { settings: { inventory: [replacement] } },
    });

    const equipped = await post('/api/v1/inventory/equip', token, {
      inventoryItemId: replacement.id,
      horseId: horse.id,
    });
    expect(equipped.status).toBe(200);

    const inventory = await readInventory(owner.id);
    // Displacement itself is unchanged: the replacement plus one record for the worn item.
    expect(inventory).toHaveLength(2);
    const returned = inventory.filter(record => record.itemId === wornId);
    expect(returned).toEqual([
      expect.objectContaining({
        id: `${horse.id}-${wornId}`,
        category,
        equippedToHorseId: null,
      }),
    ]);
    // The client renders the equip response too.
    const listed = equipped.body.data.items.find(record => record.itemId === wornId);
    expect(listed?.name).toBe(returned[0].name);
    expect(returned[0].name).not.toBe(wornId);
    return returned[0];
  }

  it('a retired shared saddle is named as the saddle it now stands for', async () => {
    const returned = await displace({
      wornId: 'racing-exercise-saddle',
      category: 'saddle',
      replacement: inventoryRecord('inv-saddle', 'all-purpose-saddle', 'saddle', 'All Purpose Saddle'),
    });
    expect(returned.name).toBe('Racing Saddle');
  });

  it('a Leathersmith item is named by the recipe that made it', async () => {
    const returned = await displace({
      wornId: 'crafted-precision-bridle',
      category: 'bridle',
      replacement: inventoryRecord('inv-bridle', 'all-purpose-bridle', 'bridle', 'All Purpose Bridle'),
    });
    expect(returned.name).toBe('Artisan Precision Bridle');
  });

  it('an id the game no longer knows reads as an unnamed piece of its slot, never the id', async () => {
    const returned = await displace({
      wornId: 'forgottenTrailPad',
      category: 'saddlePad',
      replacement: inventoryRecord('inv-pad', 'basic-saddle-pad', 'saddlePad', 'Basic Saddle Pad'),
    });
    expect(returned.name).toBe('Unnamed saddle pad');
  });
});

describe('the authored tack name the displaced record and the Tack tab share (Equoria-6b1gi)', () => {
  it('names a monthly-theme item, a retired alias and a crafted item; an unknown id has none', () => {
    expect(authoredTackName('snowflake-parade-tack')).toBe('Snowflake Parade Tack');
    expect(authoredTackName('hackamore')).toBe('Western Pleasure Bridle');
    expect(authoredTackName('crafted-basic-halter')).toBe('Handcrafted Halter');
    expect(authoredTackName('forgottenTrailPad')).toBeUndefined();
    expect(authoredTackName(null)).toBeUndefined();
  });
});
