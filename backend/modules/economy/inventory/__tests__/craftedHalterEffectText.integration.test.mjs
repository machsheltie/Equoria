/**
 * craftedHalterEffectText.integration.test.mjs (Equoria-szhht)
 *
 * A Handcrafted Halter crafted before 2026-12-08 was stored marked Coming soon.
 * Since owner ruling Q-DESK-530 it is a Basic Halter, +2 in Conformation Shows,
 * and the crafting recipe says so. The Inventory page and the horse's Equip
 * page read the item's effect text from its definition, crafted items
 * included, so the stored "Coming soon" never reaches the player.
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
const currentEffect = '+2 presentation in Conformation Shows';

let user;
let token;
let horse;

// The record craftItem wrote before 2026-12-08 (recipe marked comingSoon).
const staleCraftedHalter = {
  id: 'crafted-before-rulings-crafted-basic-halter',
  itemId: 'crafted-basic-halter',
  category: 'halter',
  name: 'Handcrafted Halter',
  comingSoon: true,
  isCosmetic: true,
  quantity: 1,
  origin: 'crafted',
  craftedAt: '2026-11-20T12:00:00.000Z',
  equippedToHorseId: null,
  equippedToHorseName: null,
};

const get = path => request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `craftedhalter-${tag}@test.com`,
      username: `craftedhalter${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Crafted',
      lastName: 'Halter',
      money: 0,
      settings: { inventory: [staleCraftedHalter] },
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-szhht-crafted-${tag}`,
      sex: 'Mare',
      age: 6,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('a Handcrafted Halter crafted before 2026-12-08 shows what it does now', () => {
  it('on the Inventory page', async () => {
    const res = await get('/api/v1/inventory');
    expect(res.status).toBe(200);
    const listed = res.body.data.items.find(item => item.id === staleCraftedHalter.id);
    expect(listed).toMatchObject({ name: 'Handcrafted Halter', bonus: currentEffect });
    expect(listed.comingSoon).toBeUndefined();
  });

  it("on the horse's Equip page", async () => {
    const res = await get(`/api/v1/horses/${horse.id}/equippable`);
    expect(res.status).toBe(200);
    const listed = res.body.data.tack.find(item => item.id === staleCraftedHalter.id);
    expect(listed).toMatchObject({ bonus: currentEffect, categoryLabel: 'Halter' });
    expect(listed.comingSoon).toBeUndefined();
  });

  it('in the equip response', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/inventory/equip')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ inventoryItemId: staleCraftedHalter.id, horseId: horse.id });
    expect(res.status).toBe(200);
    expect(res.body.data.equippedItem).toMatchObject({ bonus: currentEffect });
    expect(res.body.data.equippedItem.comingSoon).toBeUndefined();
  });
});
