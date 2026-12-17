/**
 * Choosing a feed tier for a horse is ownership-guarded at write time (Equoria-1jdid).
 *
 * The owner check in requireOwnership('horse') runs before the handler. The
 * equip-feed write used to be a bare `horse.update({ where: { id } })`, so a
 * sale landing between that read and the write let the previous owner set the
 * new owner's feed tier. The write is now a guarded updateMany inside a
 * transaction (where: { id, userId }); zero rows is a 404.
 *
 * No mocks: real Express app, real Prisma, the private lane test database.
 * The "sale between the two steps" is reproduced by handing the handler the
 * horse row as it was read BEFORE the transfer, then transferring the horse in
 * the database.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { equipFeedHandler, unequipFeedHandler } from '../controllers/horseFeedController.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-1jdid-feedtier';
const uniq = () => randomBytes(6).toString('hex');

// Memory guard (CLAUDE.md test memory budget): fail loudly before the laptop does.
const rssLimitBytes = 1.5 * 1024 * 1024 * 1024;

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function postEquipFeed(horseId, jwt, feedType) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${jwt}`] });
  return request(app)
    .post(`/api/v1/horses/${horseId}/equip-feed`)
    .set('Authorization', `Bearer ${jwt}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ feedType });
}

describe('equip-feed is ownership-guarded at write time (Equoria-1jdid)', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const userIds = [];
  let oldOwner;
  let newOwner;
  let horse;

  async function makeUser(tag, label) {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `${fixturePrefix}-${label}-${tag}@example.com`,
        username: `${fixturePrefix}-${label}-${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Feed',
        lastName: label,
        money: 1000,
        settings: {
          inventory: [{ id: 'feed-basic', itemId: 'basic', category: 'feed', name: 'Basic Feed', quantity: 5 }],
        },
      },
    });
    userIds.push(user.id);
    return user;
  }

  beforeEach(async () => {
    const tag = uniq();
    oldOwner = await makeUser(tag, 'old');
    newOwner = await makeUser(tag, 'new');
    horse = await createTestHorse(
      prisma,
      {
        name: `${fixturePrefix}-${tag}`,
        sex: 'Mare',
        dateOfBirth: new Date('2022-01-01'),
        age: 4,
        userId: oldOwner.id,
        equippedFeedType: null,
        lastFedDate: null,
      },
      horseIds,
    );
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  }, 60000);

  afterEach(async () => {
    await cleanup.run();
    expect(process.memoryUsage().rss).toBeLessThan(rssLimitBytes);
  }, 60000);

  afterAll(() => prisma.$disconnect());

  it('refuses a tier write from the previous owner after a sale and leaves the feed unchanged', async () => {
    // The ownership read, as requireOwnership saw it: the horse still belonged to oldOwner.
    const staleHorse = { id: horse.id, userId: oldOwner.id };

    // The sale lands between the ownership read and the write.
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: newOwner.id } });

    const res = responseRecorder();
    await equipFeedHandler({ user: { id: oldOwner.id }, body: { feedType: 'basic' }, horse: staleHorse }, res);

    expect(res.statusCode).toBe(404);
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { userId: true, equippedFeedType: true },
    });
    expect(row.userId).toBe(newOwner.id);
    expect(row.equippedFeedType).toBeNull();
  }, 60000);

  it('refuses an unequip from the previous owner after a sale and leaves the new owner feed tier unchanged', async () => {
    // The owner had a tier equipped before the sale.
    await prisma.horse.update({ where: { id: horse.id }, data: { equippedFeedType: 'basic' } });
    const staleHorse = { id: horse.id, userId: oldOwner.id };

    // The sale lands between the ownership read and the write.
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: newOwner.id } });

    const res = responseRecorder();
    await unequipFeedHandler({ user: { id: oldOwner.id }, horse: staleHorse }, res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Horse not found', data: null });
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { userId: true, equippedFeedType: true },
    });
    expect(row.userId).toBe(newOwner.id);
    expect(row.equippedFeedType).toBe('basic');
  }, 60000);

  it('the normal owner can unequip the feed tier', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { equippedFeedType: 'basic' } });
    const jwt = generateTestToken({ id: oldOwner.id, email: oldOwner.email, role: 'user' });

    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${jwt}`] });
    const res = await request(app)
      .post(`/api/v1/horses/${horse.id}/unequip-feed`)
      .set('Authorization', `Bearer ${jwt}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ horseId: horse.id, equippedFeedType: null });
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { equippedFeedType: true },
    });
    expect(row.equippedFeedType).toBeNull();
  }, 60000);

  it('the normal owner path still sets the feed tier', async () => {
    const jwt = generateTestToken({ id: oldOwner.id, email: oldOwner.email, role: 'user' });

    const res = await postEquipFeed(horse.id, jwt, 'basic');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ horseId: horse.id, equippedFeedType: 'basic' });
    const row = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { equippedFeedType: true },
    });
    expect(row.equippedFeedType).toBe('basic');
  }, 60000);
});
