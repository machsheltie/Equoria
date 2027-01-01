/**
 * equipHoldsNothing.integration.test.mjs (Equoria-codgg)
 *
 * A tack record whose quantity says it holds nothing (the shared `usableUnits` rule) cannot be
 * put on a horse: POST /inventory/equip answers as for an unknown item, with nothing written,
 * and GET /horses/:id/equippable leaves it out, unless this horse already wears it, so that it
 * can still be taken off. A record with no quantity field is one unit.
 *
 * Real DB, real routes via supertest, scoped fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();

let user;
let token;
let horse;

const record = (id, itemId, category, extra) => ({
  id,
  itemId,
  category,
  name: `Fixture ${id}`,
  bonus: '',
  origin: 'shop',
  equippedToHorseId: null,
  equippedToHorseName: null,
  ...extra,
});

const emptyRecords = [
  record('zero-a', 'training-saddle', 'saddle', { quantity: 0 }),
  record('text-a', 'training-saddle', 'saddle', { quantity: '2' }),
  record('null-a', 'training-saddle', 'saddle', { quantity: null }),
];
const usableRecords = [
  record('missing-a', 'training-saddle', 'saddle', {}),
  record('one-a', 'training-saddle', 'saddle', { quantity: 1 }),
  record('two-a', 'turnout-blanket', 'blanket', { quantity: 2 }),
];
const allRecords = [...emptyRecords, ...usableRecords];

async function post(path, body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const readInventory = async () =>
  (await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } })).settings.inventory;
const readTack = async () => (await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } })).tack;

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { userId: user.id } });
    await prisma.user.deleteMany({ where: { id: user.id } });
  }, 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `equipnothing-${tag}@test.com`,
      username: `equipnothing${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Equip',
      lastName: 'Nothing',
      money: 0,
      settings: { inventory: allRecords },
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-codgg-${tag}`,
      sex: 'Filly',
      age: 5,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

const listedTackIds = async () => {
  const res = await request(app).get(`/api/v1/horses/${horse.id}/equippable`).set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data.tack.map(entry => entry.id).sort();
};

describe('a tack record that holds nothing cannot be put on a horse', () => {
  it.each(emptyRecords.map(entry => [entry.id, entry.quantity]))(
    '%s (quantity %p) is refused and nothing changes',
    async id => {
      const inventoryBefore = await readInventory();
      const tackBefore = await readTack();
      const res = await post('/api/v1/inventory/equip', { inventoryItemId: id, horseId: horse.id });
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Inventory item not found');
      expect(await readInventory()).toEqual(inventoryBefore);
      expect(await readTack()).toEqual(tackBefore);
    },
  );

  it('the equip list offers only the records that hold something', async () => {
    expect(await listedTackIds()).toEqual(['missing-a', 'one-a', 'two-a']);
  });

  it.each(usableRecords.map(entry => [entry.id, entry.category, entry.itemId]))(
    '%s still goes on',
    async (id, category, itemId) => {
      const res = await post('/api/v1/inventory/equip', { inventoryItemId: id, horseId: horse.id });
      expect(res.status).toBe(200);
      expect((await readTack())[category]).toBe(itemId);
    },
  );

  it('one this horse already wears stays listed and can be taken off', async () => {
    const inventory = await readInventory();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        settings: {
          inventory: inventory.map(entry =>
            entry.id === 'zero-a' ? { ...entry, equippedToHorseId: horse.id } : entry,
          ),
        },
      },
    });
    expect(await listedTackIds()).toContain('zero-a');

    const res = await post('/api/v1/inventory/unequip', { inventoryItemId: 'zero-a' });
    expect(res.status).toBe(200);
    expect((await readInventory()).find(entry => entry.id === 'zero-a').equippedToHorseId).toBeNull();
    expect(await listedTackIds()).not.toContain('zero-a');
  });
});
