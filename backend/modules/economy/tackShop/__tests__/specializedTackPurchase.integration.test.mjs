/**
 * specializedTackPurchase.integration.test.mjs (Equoria-2ioxx)
 *
 * Owner rulings 2026-12-08: an All Purpose Harness for the driving
 * disciplines at 500 coins (Q-DESK-529 C); Basic Halters count +2 in
 * Conformation Shows (Q-DESK-530); the Show Halter and the Show Lead Rope count
 * as strong as regular tack and the Tack Shop says "+5 presentation in
 * Conformation Shows" (Q-DESK-531 B). The shop stays a shop (q78): one click
 * buys into the inventory, no horse involved; equipping happens from the
 * inventory, and a horse wears a halter and a lead rope at the same time.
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
const startMoney = 3000;
const cleanup = createCleanupTracker();

let user;
let token;
let horse;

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

const readUser = () => prisma.user.findUnique({ where: { id: user.id }, select: { money: true, settings: true } });
const recordOf = async itemId => (await readUser()).settings.inventory.find(r => r.itemId === itemId);

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tack2ioxx-${tag}@test.com`,
      username: `tack2ioxx${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Show',
      lastName: 'Ring',
      money: startMoney,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-2ioxx-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-01-01'),
      age: 6,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('the Tack Shop lists the specialized tack', () => {
  it('lists the All Purpose Harness, the halters and the Show Lead Rope with what they do', async () => {
    const res = await request(app)
      .get('/api/v1/tack-shop/inventory')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.data.items.map(item => [item.id, item]));
    expect(byId['all-purpose-harness']).toMatchObject({
      name: 'All Purpose Harness',
      cost: 500,
      categoryLabel: 'Saddle',
      bonus: '+2 in Combined Driving, Fine Harness, Harness Racing and Pleasure Driving shows',
    });
    expect(byId['all-purpose-saddle'].bonus).toBe('+2 all disciplines except driving');
    expect(byId['show-halter']).toMatchObject({ cost: 500, bonus: '+5 presentation in Conformation Shows' });
    expect(byId['show-lead-rope']).toMatchObject({
      name: 'Show Lead Rope',
      cost: 500,
      categoryLabel: 'Lead Rope',
      bonus: '+5 presentation in Conformation Shows',
    });
    for (const basic of ['leather-halter', 'foal-halter']) {
      expect(byId[basic]).toMatchObject({ cost: 500, bonus: '+2 presentation in Conformation Shows' });
    }
    for (const id of ['all-purpose-harness', 'show-halter', 'show-lead-rope', 'leather-halter', 'foal-halter']) {
      expect(byId[id].comingSoon).toBeUndefined();
    }
    expect(res.body.data.categories.leadRope.map(item => item.id)).toEqual(['show-lead-rope']);
    expect(res.body.data.categoryDisplayNames.leadRope).toBe('Lead Ropes');
  });
});

describe('buying and wearing the specialized tack', () => {
  it.each([
    [
      'all-purpose-harness',
      'saddle',
      '+2 in Combined Driving, Fine Harness, Harness Racing and Pleasure Driving shows',
    ],
    ['show-halter', 'halter', '+5 presentation in Conformation Shows'],
    ['show-lead-rope', 'leadRope', '+5 presentation in Conformation Shows'],
    ['leather-halter', 'halter', '+2 presentation in Conformation Shows'],
  ])('%s: one click charges 500 and puts it in the inventory, unequipped', async (itemId, category, bonus) => {
    const before = (await readUser()).money;
    const res = await post('/api/v1/tack-shop/purchase', { itemId });
    expect(res.status).toBe(200);
    expect(res.body.data.remainingMoney).toBe(before - 500);
    const after = await readUser();
    expect(after.money).toBe(before - 500);
    const records = after.settings.inventory.filter(r => r.itemId === itemId);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ category, bonus, quantity: 1, equippedToHorseId: null });
    expect(records[0].comingSoon).toBeUndefined();
    const ledger = await prisma.userTransaction.findFirst({
      where: { userId: user.id, category: 'tackPurchase', description: records[0].name },
    });
    expect(Number(ledger.amount)).toBe(500);
  });

  it('a horse wears the Show Halter and the Show Lead Rope at once, and the harness in the saddle place', async () => {
    for (const itemId of ['show-halter', 'show-lead-rope', 'all-purpose-harness']) {
      const res = await post('/api/v1/inventory/equip', {
        inventoryItemId: (await recordOf(itemId)).id,
        horseId: horse.id,
      });
      expect(res.status).toBe(200);
    }
    const row = await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } });
    expect(row.tack).toMatchObject({
      halter: 'show-halter',
      leadRope: 'show-lead-rope',
      saddle: 'all-purpose-harness',
    });
  });

  it('a Basic Halter put on over the Show Halter sends the Show Halter back to the inventory', async () => {
    const res = await post('/api/v1/inventory/equip', {
      inventoryItemId: (await recordOf('leather-halter')).id,
      horseId: horse.id,
    });
    expect(res.status).toBe(200);
    const row = await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } });
    expect(row.tack.halter).toBe('leather-halter');
    expect(row.tack.leadRope).toBe('show-lead-rope');
    expect((await recordOf('show-halter')).equippedToHorseId).toBeNull();
  });
});

// Owner ruling Q-DESK-1277 A: the pads, girths and surcingle are looks only. Old
// contract: a bought one stored comingSoon true. New: it stores no mark and no effect.
describe('buying looks-only pads and girths', () => {
  it('stores no Coming soon mark and no effect text', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { money: 2500 } });
    const ids = ['basic-saddle-pad', 'memory-foam-pad', 'leather-girth', 'anatomic-girth', 'surcingle'];
    for (const itemId of ids) {
      const res = await post('/api/v1/tack-shop/purchase', { itemId });
      expect(res.status).toBe(200);
    }
    const { settings } = await readUser();
    for (const itemId of ids) {
      const record = settings.inventory.find(r => r.itemId === itemId);
      expect(record).toBeDefined();
      expect(record).not.toHaveProperty('comingSoon');
      expect(record).not.toHaveProperty('bonus');
    }
  });
});

describe('tack bought while it was Coming soon shows what it does now', () => {
  it('the equip list gives a stored Coming soon halter its current effect text', async () => {
    const { settings } = await readUser();
    const stale = {
      id: 'stale-leather-halter',
      itemId: 'leather-halter',
      category: 'halter',
      name: 'Leather Halter',
      comingSoon: true,
      quantity: 1,
      origin: 'shop',
      equippedToHorseId: null,
      equippedToHorseName: null,
    };
    await prisma.user.update({
      where: { id: user.id },
      data: { settings: { ...settings, inventory: [...settings.inventory, stale] } },
    });

    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/equippable`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const listed = res.body.data.tack.find(item => item.id === 'stale-leather-halter');
    expect(listed).toMatchObject({ bonus: '+2 presentation in Conformation Shows', categoryLabel: 'Halter' });
    expect(listed.comingSoon).toBeUndefined();
  });
});
