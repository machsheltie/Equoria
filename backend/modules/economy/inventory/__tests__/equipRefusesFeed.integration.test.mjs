/**
 * equipRefusesFeed.integration.test.mjs (Equoria-e31ko.1, Codex round-1211b M1)
 *
 * Feed bought at the feed shop is inventory category 'feed'. It has its own path to a
 * horse (horse.equippedFeedType) and must never be written into Horse.tack through
 * POST /inventory/equip. Real DB, real routes (feed shop purchase, then equip).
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
import { feedCatalog } from '../../feedShop/controllers/feedShopController.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const refusal = 'That item is not tack and cannot be put on a horse.';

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

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
  cleanup.add(async () => {
    await prisma.userTransaction.deleteMany({ where: { userId: user.id } });
    await prisma.user.deleteMany({ where: { id: user.id } });
  }, 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `equipfeed-${tag}@test.com`,
      username: `equipfeed${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Equip',
      lastName: 'Feed',
      money: 100000,
      settings: {},
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-e31ko-feed-${tag}`,
      sex: 'Filly',
      age: 5,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('POST /inventory/equip refuses feed', () => {
  it('feed bought at the feed shop cannot be equipped as tack; tack and inventory are unchanged', async () => {
    const tier = feedCatalog[0];
    const bought = await post('/api/v1/feed-shop/purchase', { feedTier: tier.id, packs: 1 });
    expect(bought.status).toBe(200);

    const read = async () => prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
    const inventoryBefore = (await read()).settings.inventory;
    const feedRecord = inventoryBefore.find(entry => entry.category === 'feed');
    expect(feedRecord).toBeDefined();
    const tackBefore = (await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } })).tack;

    const res = await post('/api/v1/inventory/equip', { inventoryItemId: feedRecord.id, horseId: horse.id });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(refusal);

    expect((await read()).settings.inventory).toEqual(inventoryBefore);
    const tackAfter = (await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } })).tack;
    expect(tackAfter).toEqual(tackBefore);
    expect(Object.hasOwn(tackAfter ?? {}, 'feed')).toBe(false);
  });
});
