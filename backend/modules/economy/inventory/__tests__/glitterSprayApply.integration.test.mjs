/**
 * (Equoria-7344q) Glitter Spray is applied once to one horse and leaves the inventory in the
 * same transaction; it cannot be equipped as a decoration. Real DB, HTTP + CSRF.
 *
 * Template header, from the equip limit test: a horse wears at most four Parade items (Equoria-uhk47, design B-9; Q-DESK-486,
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
const fixturePrefix = 'TestFixture-7344q-spray';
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

async function apply(token, inventoryItemId, horseId, { csrf = true } = {}) {
  const c = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const req = request(app)
    .post('/api/v1/inventory/apply-glitter-spray')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', c.cookieHeader);
  return (csrf ? req.set('X-CSRF-Token', c.csrfToken) : req).send({ inventoryItemId, horseId });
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

describe('Glitter Spray apply action (Equoria-7344q)', () => {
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

  const spray = id => ({ ...record('glitter-spray'), id });

  it('applies to one horse, consumes the spray, and keeps worn decorations', async () => {
    await arrange({
      tack: { decorations: ['show-ribbon'], saddle: 'basic-saddle' },
      inventory: [spray('inv-s1'), spray('inv-s2'), record('show-ribbon', horse.id)],
    });
    const res = await apply(token, 'inv-s1', horse.id);
    expect(res.status).toBe(200);
    const tack = await readTack();
    expect(typeof tack.glitterSpray.sprayedAt).toBe('string');
    expect(tack.decorations).toEqual(['show-ribbon']);
    expect(tack.saddle).toBe('basic-saddle');
    expect((await readInventory()).map(i => i.id)).toEqual(['inv-s2', 'inv-show-ribbon']);
  });

  it('refuses a second spray while the week runs, keeping inventory', async () => {
    await arrange({ inventory: [spray('inv-s1'), spray('inv-s2')] });
    expect((await apply(token, 'inv-s1', horse.id)).status).toBe(200);
    const before = await readInventory();
    const tackBefore = await readTack();
    const res = await apply(token, 'inv-s2', horse.id);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/glittering/i);
    expect(await readInventory()).toEqual(before);
    expect(await readTack()).toEqual(tackBefore);
  });

  it('refuses when four other Parade items fill the places, unchanged', async () => {
    await arrange({
      tack: { decorations: four },
      inventory: [...four.map(id => record(id, horse.id)), spray('inv-s1')],
    });
    const before = await readInventory();
    const res = await apply(token, 'inv-s1', horse.id);
    expect(res.status).toBe(400);
    expect((await readTack()).glitterSpray).toBeUndefined();
    expect(await readInventory()).toEqual(before);
  });

  it("refuses another player's horse and keeps the spray", async () => {
    const tag = uniq();
    const other = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-o-${tag}`,
        email: `${fixturePrefix}-o-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Other',
        lastName: 'Owner',
        money: 0,
        settings: {},
      },
    });
    const otherHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-other-${tag}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: other.id,
        healthStatus: 'Excellent',
      }),
    });
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: otherHorse.id } }), 'otherHorse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: other.id } }), 'otherUser');
    await arrange({ inventory: [spray('inv-s1')] });
    const res = await apply(token, 'inv-s1', otherHorse.id);
    expect(res.status).toBe(404);
    expect((await readInventory()).map(i => i.id)).toEqual(['inv-s1']);
    const theirs = await prisma.horse.findUnique({ where: { id: otherHorse.id }, select: { tack: true } });
    expect(theirs.tack?.glitterSpray).toBeUndefined();
  });

  it('refuses without a CSRF token and refuses an unknown inventory record', async () => {
    await arrange({ inventory: [spray('inv-s1'), record('show-ribbon')] });
    expect((await apply(token, 'inv-s1', horse.id, { csrf: false })).status).toBe(403);
    expect((await apply(token, 'inv-show-ribbon', horse.id)).status).toBe(404);
    expect((await apply(token, 'inv-nope', horse.id)).status).toBe(404);
    expect((await readInventory()).length).toBe(2);
    expect((await readTack()).glitterSpray).toBeUndefined();
  });

  it('refuses equipping Glitter Spray as a decoration, tack and inventory unchanged', async () => {
    await arrange({
      tack: { decorations: ['show-ribbon'] },
      inventory: [spray('inv-s1'), record('show-ribbon', horse.id)],
    });
    const before = await readInventory();
    const res = await equip(token, 'inv-s1', horse.id);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not worn/i);
    expect((await readTack()).decorations).toEqual(['show-ribbon']);
    expect(await readInventory()).toEqual(before);
  });

  describe('only a whole number of 1 or more can be used (Equoria-ool9i)', () => {
    const readHorse = () => prisma.horse.findUnique({ where: { id: horse.id } });

    it.each([
      ['0', 0],
      ['negative', -1],
      ['the text "2"', '2'],
      ['1.5', 1.5],
      ['null', null],
    ])('a record with quantity %s is refused and nothing is written', async (_label, quantity) => {
      await arrange({ inventory: [{ ...spray('inv-s1'), quantity }] });
      const before = [await readInventory(), await readHorse()];
      const res = await apply(token, 'inv-s1', horse.id);
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Glitter Spray not found in your inventory');
      expect(await readInventory()).toEqual(before[0]);
      expect(await readHorse()).toEqual(before[1]);
    });

    const { quantity: _one, ...noQuantity } = spray('inv-s1');
    it.each([
      ['no quantity field means one', noQuantity, []],
      ['quantity 1 is used up', spray('inv-s1'), []],
      ['quantity 2 leaves one', { ...spray('inv-s1'), quantity: 2 }, [spray('inv-s1')]],
    ])('%s', async (_label, record, left) => {
      await arrange({ inventory: [record] });
      expect((await apply(token, 'inv-s1', horse.id)).status).toBe(200);
      expect(await readInventory()).toEqual(left);
      expect((await readTack()).glitterSpray.sprayedAt).toEqual(expect.any(String));
    });
  });
});
