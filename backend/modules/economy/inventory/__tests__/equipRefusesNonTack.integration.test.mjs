/**
 * equipRefusesNonTack.integration.test.mjs (Equoria-e31ko.1, design X-02a)
 *
 * Firewall (b): POST /inventory/equip writes `Horse.tack[item.category]`, and the show
 * scorer reads `Horse.tack`. Only horse tack may go there, so the endpoint carries a
 * category allow-list. A record of any other category (a rider's clothing piece, or any
 * unknown category) is refused with an authored message before anything is written:
 * inventory and `Horse.tack` stay exactly as they were. A wardrobe entry and a saved
 * avatar change neither the inventory read nor an ordinary equip.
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
const refusal = 'That item is not tack and cannot be put on a horse.';

let user;
let token;
let horse;

const record = (id, itemId, category, name) => ({
  id,
  itemId,
  category,
  name,
  bonus: '',
  quantity: 1,
  origin: 'shop',
  equippedToHorseId: null,
  equippedToHorseName: null,
});

const nonTackRecords = [
  record('shirt-a', 'tshrt1', 'shirt', 'A Shirt'),
  record('jacket-a', 'tjckt1', 'jacket', 'A Jacket'),
  record('gloves-a', 'tglov1', 'gloves', 'Some Gloves'),
  record('helmet-a', 'thelm1', 'helmet', 'A Helmet'),
  record('boots-a', 'tboot1', 'boots', 'Some Boots'),
  record('pants-a', 'tpant1', 'pants', 'Some Pants'),
  record('glasses-a', 'tglas1', 'glasses', 'Some Glasses'),
  record('unknown-a', 'tmyst1', 'somethingElse', 'A Mystery'),
  record('proto-a', 'tprot1', '__proto__', 'A Prototype'),
  { ...record('nocat-a', 'tnocat', 'x', 'No Category'), category: undefined },
];
const tackRecords = [
  record('saddle-a', 'training-saddle', 'saddle', 'A Saddle'),
  record('blanket-a', 'turnout-blanket', 'blanket', 'A Blanket'),
];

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
      email: `equipnontack-${tag}@test.com`,
      username: `equipnontack${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Equip',
      lastName: 'NonTack',
      money: 0,
      settings: { inventory: [...nonTackRecords, ...tackRecords] },
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-e31ko-${tag}`,
      sex: 'Filly',
      age: 5,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('POST /inventory/equip refuses anything that is not tack (X-02a)', () => {
  it.each(nonTackRecords.map(entry => [entry.id, entry.category]))(
    '%s (category %s) is refused and nothing changes',
    async id => {
      const inventoryBefore = await readInventory();
      const tackBefore = await readTack();
      const res = await post('/api/v1/inventory/equip', { inventoryItemId: id, horseId: horse.id });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe(refusal);
      expect(await readInventory()).toEqual(inventoryBefore);
      expect(await readTack()).toEqual(tackBefore);
    },
  );

  it('never writes a clothing category into Horse.tack', async () => {
    const tack = (await readTack()) ?? {};
    for (const key of ['shirt', 'jacket', 'gloves', 'helmet', 'boots', 'pants', 'glasses', 'somethingElse']) {
      expect(Object.hasOwn(tack, key)).toBe(false);
    }
    expect(Object.hasOwn(tack, '__proto__')).toBe(false);
  });
});

describe('real tack still goes on, beside a wardrobe and a saved avatar', () => {
  it('equips a saddle and a blanket; the wardrobe and avatar change nothing', async () => {
    await prisma.attireEntry.create({
      data: {
        id: `attire${randomBytes(5).toString('hex')}`,
        userId: user.id,
        itemId: 'tshrt1',
        color: 'tcol01',
        origin: 'ownerGrant',
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { avatar: { version: 1 } } });
    const inventoryBefore = await readInventory();

    const saddle = await post('/api/v1/inventory/equip', { inventoryItemId: 'saddle-a', horseId: horse.id });
    expect(saddle.status).toBe(200);
    const blanket = await post('/api/v1/inventory/equip', { inventoryItemId: 'blanket-a', horseId: horse.id });
    expect(blanket.status).toBe(200);

    const tack = await readTack();
    expect(tack.saddle).toBe('training-saddle');
    expect(tack.blanket).toBe('turnout-blanket');
    expect(Object.keys(tack).sort()).toEqual(['blanket', 'saddle']);

    const inventoryAfter = await readInventory();
    expect(inventoryAfter.map(entry => entry.id)).toEqual(inventoryBefore.map(entry => entry.id));
    expect(inventoryAfter.some(entry => /^attire/.test(entry.id))).toBe(false);

    const list = await request(app).get('/api/v1/inventory').set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.data.items.some(entry => /^attire/.test(entry.id))).toBe(false);
  });
});
