/**
 * The groom hire limit grows with the player's level (Equoria-14r6q).
 *
 * Owner ruling Q-DESK-973 (A): the groom limit follows the trainer rule,
 * min(10, level + 1): 2 grooms at player level 1, one more per level, 10 from
 * level 9. Players above their limit keep their grooms and cannot hire until
 * below it. Real app, real DB, both hire paths, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { getStaffRosterCapForPlayerLevel } from '../../../constants/staffRosterCap.mjs';

const fixturePrefix = 'TestFixture-14r6q';
const startingMoney = 20000;

const userIds = [];
const groomIds = [];
const cleanup = createCleanupTracker();
const tag = () => randomBytes(4).toString('hex');

async function makeUser(level) {
  const id = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${id}`,
      email: `${fixturePrefix}-${id}@example.com`,
      password: 'not-a-login',
      firstName: 'Limit',
      lastName: 'Buyer',
      money: startingMoney,
      level,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function seedGrooms(userId, count) {
  const ids = [];
  for (let i = 0; i < count; i++) {
    const groom = await prisma.groom.create({
      data: { name: `${fixturePrefix}-${tag()}`, personality: 'gentle', userId },
      select: { id: true },
    });
    ids.push(groom.id);
    groomIds.push(groom.id);
  }
  return ids;
}

/** A groom in the grooms-for-hire pool: no employer, one closed engagement. */
async function seedFreeAgent() {
  const groom = await prisma.groom.create({
    data: { name: `${fixturePrefix}-free-${tag()}`, personality: 'gentle' },
    select: { id: true },
  });
  groomIds.push(groom.id);
  const former = await makeUser(1);
  await prisma.groomEngagement.create({
    data: {
      groomId: groom.id,
      userId: former.user.id,
      endedAt: new Date(),
      endReason: 'released',
    },
  });
  return groom.id;
}

async function seedOffers(userId, count) {
  const offers = Array.from({ length: count }, () => ({
    marketplaceId: `mkt-${tag()}`,
    firstName: fixturePrefix,
    lastName: tag(),
    starLevel: 'rookie',
    personality: 'gentle',
    experience: 1,
    sessionRate: 15,
    bio: 'roster limit fixture',
  }));
  await prisma.staffMarketplaceState.create({
    data: { userId, staffType: 'groom', offers, refreshCount: 0 },
  });
  return offers.map(o => o.marketplaceId);
}

async function post(path, token, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const hireNew = (token, marketplaceId) => post('/api/v1/groom-marketplace/hire', token, { marketplaceId });
const hireFree = (token, groomId) => post('/api/v1/groom-marketplace/free-agents/hire', token, { groomId });

const workingCount = userId => prisma.groom.count({ where: { userId, retired: false } });
async function moneyOf(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

beforeAll(() => {
  cleanup.add(async () => {
    const hired = await prisma.groom.findMany({
      where: { userId: { in: userIds } },
      select: { id: true },
    });
    const ids = [...groomIds, ...hired.map(g => g.id)];
    await prisma.groomEngagement.deleteMany({ where: { groomId: { in: ids } } });
    await prisma.groom.deleteMany({ where: { id: { in: ids } } });
  }, 'groom');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(
    () => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }),
    'staffMarketplaceState',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
});

afterAll(() => cleanup.run(), 30000);

describe('the groom limit by player level (Q-DESK-973)', () => {
  it('is 2 at level 1, one more per level, and 10 from level 9', () => {
    expect([1, 2, 3, 8, 9, 10, 40].map(getStaffRosterCapForPlayerLevel)).toEqual([2, 3, 4, 9, 10, 10, 10]);
  });

  it.each([
    [1, 2],
    [3, 4],
  ])('a level %i player hires up to %i grooms and is refused the next', async (level, cap) => {
    const { user, token } = await makeUser(level);
    await seedGrooms(user.id, cap - 1);
    const [lastPlace, tooMany] = await seedOffers(user.id, 2);

    expect((await hireNew(token, lastPlace)).status).toBe(201);
    const money = await moneyOf(user.id);
    const res = await hireNew(token, tooMany);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('rosterCapReached');
    expect(res.body.message).toBe(
      `You have reached the maximum limit of ${cap} grooms for your level. You can hire again once you have fewer than ${cap}.`,
    );
    expect(res.body.data).toEqual({ currentCount: cap, maxAllowed: cap });
    expect(await workingCount(user.id)).toBe(cap);
    expect(await moneyOf(user.id)).toBe(money);
  });

  it('the grooms-for-hire pool is held to the same limit', async () => {
    const { user, token } = await makeUser(1);
    await seedGrooms(user.id, 2);
    const groomId = await seedFreeAgent();

    const res = await hireFree(token, groomId);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('rosterCapReached');
    expect(res.body.message).toContain('maximum limit of 2 grooms for your level');
    expect(res.body.data).toEqual({ currentCount: 2, maxAllowed: 2 });
    expect(await moneyOf(user.id)).toBe(startingMoney);
  });

  it('a player above the limit keeps every groom and hires again only once below it', async () => {
    const { user, token } = await makeUser(1);
    const grooms = await seedGrooms(user.id, 5);
    const [offer] = await seedOffers(user.id, 1);

    const over = await hireNew(token, offer);
    expect(over.status).toBe(400);
    expect(over.body.data).toEqual({ currentCount: 5, maxAllowed: 2 });
    expect(await workingCount(user.id)).toBe(5);

    for (const id of grooms.slice(0, 3)) {
      expect((await post(`/api/v1/grooms/${id}/release`, token, {})).status).toBe(200);
    }
    // At the limit is still not below it.
    expect((await hireNew(token, offer)).status).toBe(400);

    expect((await post(`/api/v1/grooms/${grooms[3]}/release`, token, {})).status).toBe(200);
    expect((await hireNew(token, offer)).status).toBe(201);
    expect(await workingCount(user.id)).toBe(2);
  });

  it('two hires at once, one per hire path, cannot both take the last place', async () => {
    const { user, token } = await makeUser(1);
    await seedGrooms(user.id, 1);
    const [offer] = await seedOffers(user.id, 1);
    const freeAgentId = await seedFreeAgent();

    const results = await Promise.all([hireNew(token, offer), hireFree(token, freeAgentId)]);

    expect(results.map(r => r.status).sort()).toEqual([201, 400]);
    expect(results.find(r => r.status === 400).body.data.maxAllowed).toBe(2);
    expect(await workingCount(user.id)).toBe(2);
  });
});
