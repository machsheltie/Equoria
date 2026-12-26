/**
 * A horse wears at most four Parade items (Equoria-uhk47, design B-9; Q-DESK-486,
 * 521, 522). Equipping a fifth decoration is refused; while a Glitter Spray week
 * runs the spray holds one of the four places, so a fourth other decoration is
 * refused; a refused equip changes nothing (inventory and tack).
 *
 * Real DB, real HTTP + CSRF, real inventory endpoint.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-uhk47-equip';
const uniq = () => randomBytes(6).toString('hex');
const four = ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'floral-browband'];
const record = (itemId, equippedToHorseId = null) => ({
  id: `inv-${itemId}`,
  itemId,
  category: 'decorative',
  name: itemId,
  bonus: null,
  quantity: 1,
  equippedToHorseId,
});

async function spray(token, inventoryItemId, horseId) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/inventory/apply-glitter-spray')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ inventoryItemId, horseId });
}

async function equip(token, inventoryItemId, horseId) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/inventory/equip')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ inventoryItemId, horseId });
}

describe('Parade item place limit on equip (Equoria-uhk47)', () => {
  const cleanup = createCleanupTracker();
  let owner;
  let token;
  let horse;

  const readTack = async () =>
    (await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } })).tack ?? {};
  const readInventory = async () =>
    (await prisma.user.findUnique({ where: { id: owner.id }, select: { settings: true } })).settings.inventory;

  async function arrange({ tack = null, inventory }) {
    await prisma.user.update({ where: { id: owner.id }, data: { settings: { inventory } } });
    if (tack) {
      await prisma.horse.update({ where: { id: horse.id }, data: { tack } });
    }
  }

  beforeEach(async () => {
    const tag = uniq();
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: owner.id } }), 'userTransaction');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${tag}`,
        email: `${fixturePrefix}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Equip',
        lastName: 'Limit',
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

  it('wears four, refuses a fifth, and leaves tack and inventory unchanged', async () => {
    await arrange({
      tack: { decorations: four },
      inventory: [...four.map(id => record(id, horse.id)), record('glitter-spray')],
    });
    const before = await readInventory();
    const refused = await equip(token, 'inv-glitter-spray', horse.id);
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/four/i);
    expect((await readTack()).decorations).toEqual(four);
    expect(await readInventory()).toEqual(before);
  });

  it('allows the fourth when three are worn', async () => {
    await arrange({
      tack: { decorations: four.slice(0, 3) },
      inventory: [...four.slice(0, 3).map(id => record(id, horse.id)), record(four[3])],
    });
    const res = await equip(token, `inv-${four[3]}`, horse.id);
    expect(res.status).toBe(200);
    expect((await readTack()).decorations).toEqual(four);
  });

  it('a running Glitter Spray week holds one place: the fourth other decoration is refused', async () => {
    await arrange({
      tack: { decorations: four.slice(0, 3), glitterSpray: { sprayedAt: new Date().toISOString() } },
      inventory: [...four.slice(0, 3).map(id => record(id, horse.id)), record(four[3])],
    });
    const refused = await equip(token, `inv-${four[3]}`, horse.id);
    expect(refused.status).toBe(400);
    expect((await readTack()).decorations).toEqual(four.slice(0, 3));
  });

  it('an ended Glitter Spray week no longer holds a place', async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
    await arrange({
      tack: { decorations: four.slice(0, 3), glitterSpray: { sprayedAt: eightDaysAgo } },
      inventory: [...four.slice(0, 3).map(id => record(id, horse.id)), record(four[3])],
    });
    const res = await equip(token, `inv-${four[3]}`, horse.id);
    expect(res.status).toBe(200);
    expect((await readTack()).decorations).toEqual(four);
  });

  it('wearing the same decoration again is not a fifth place', async () => {
    await arrange({
      tack: { decorations: four },
      inventory: four.map(id => record(id, horse.id)),
    });
    const res = await equip(token, `inv-${four[0]}`, horse.id);
    expect(res.status).toBe(200);
    expect((await readTack()).decorations).toEqual(four);
  });
  // Equoria-v2ims: the Parade window picks its own words by the refusal's code.
  const sprayedNow = () => ({ sprayedAt: new Date().toISOString() });
  it.each([
    ['paradePlacesFull', four, false, 'inv-fifth', 'gold-rosette'],
    ['paradePlacesFullGlitter', four.slice(0, 3), true, 'inv-fifth', 'gold-rosette'],
    ['paradeDesignWorn', four.slice(0, 1), false, 'inv-fifth', four[0]],
    ['glitterSprayNotWorn', [], false, 'inv-fifth', 'glitter-spray'],
  ])('names a refused equip %s', async (code, worn, sprayed, id, itemId) => {
    await arrange({
      tack: { decorations: worn, ...(sprayed ? { glitterSpray: sprayedNow() } : {}) },
      inventory: [...worn.map(w => record(w, horse.id)), { ...record(itemId), id }],
    });
    const refused = await equip(token, id, horse.id);
    expect({ status: refused.status, code: refused.body.code }).toEqual({ status: 400, code });
  });

  it.each([
    ['glitterSprayStillOn', [], true],
    ['glitterSprayPlacesFull', four, false],
  ])('names a refused Glitter Spray %s', async (code, worn, sprayed) => {
    await arrange({
      tack: { decorations: worn, ...(sprayed ? { glitterSpray: sprayedNow() } : {}) },
      inventory: [...worn.map(w => record(w, horse.id)), record('glitter-spray')],
    });
    const refused = await spray(token, 'inv-glitter-spray', horse.id);
    expect({ status: refused.status, code: refused.body.code }).toEqual({ status: 400, code });
  });

  it('refuses a second copy of a design the horse already wears, and changes nothing', async () => {
    await arrange({
      tack: { decorations: [four[0]] },
      inventory: [record(four[0], horse.id), { ...record(four[0]), id: 'inv-second-copy' }],
    });
    const before = await readInventory();
    const refused = await equip(token, 'inv-second-copy', horse.id);
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/already wears/i);
    expect((await readTack()).decorations).toEqual([four[0]]);
    expect(await readInventory()).toEqual(before);
  });
});
