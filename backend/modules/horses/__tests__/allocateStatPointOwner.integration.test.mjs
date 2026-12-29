/**
 * A stat point is spent only by the player who still owns the horse (Equoria-8t08u).
 * POST /api/v1/horses/:id/allocate-stat  Body: { statName }
 *
 * The overlap cases hold the horse row in a second database client, send the real
 * spend and the real purchase one at a time, see each one queued in the database,
 * and then let go. PostgreSQL serves the queue in order, so the order each case
 * names is the order the two writes happen.
 *
 * Real database, real HTTP with sign-in and CSRF, real purchase. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { allocateStatPoint } from '../services/horseXpModelService.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-8t08u';
const uniq = () => randomBytes(6).toString('hex');
const baseSpeed = 50;
const price = 300;

describe('spending a stat point around a sale (Equoria-8t08u)', () => {
  const cleanup = createCleanupTracker();
  const barrierClient = createBarrierClient();
  let players;
  let seller;
  let buyer;
  let horse;

  beforeAll(() => barrierClient.$connect());
  afterAll(() => barrierClient.$disconnect());

  async function makePlayer(label, money) {
    const tag = uniq();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${label}-${tag}`.slice(0, 30),
        email: `${fixturePrefix}-${label}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Stat',
        lastName: 'Player',
        money,
      },
    });
    players.push(user.id);
    return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  const post = async (player, path, body) => {
    const c = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${player.token}`] });
    return request(app)
      .post(`/api/v1${path}`)
      .set('Authorization', `Bearer ${player.token}`)
      .set('Origin', origin)
      .set('Cookie', c.cookieHeader)
      .set('X-CSRF-Token', c.csrfToken)
      .send(body);
  };
  const spend = player => post(player, `/horses/${horse.id}/allocate-stat`, { statName: 'speed' });
  const buy = () => post(buyer, `/marketplace/buy/${horse.id}`, { price });

  const horseNow = () =>
    prisma.horse.findUnique({
      where: { id: horse.id },
      select: { userId: true, speed: true, availableStatPoints: true },
    });

  /**
   * Hold the horse row, queue `first`, then queue `second` directly behind it,
   * and let go. Both must be waiting in a write to the horse itself, so each has
   * finished its earlier reads while the seller still owned the horse.
   */
  async function inOrder(first, second) {
    const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
    const inFlight = [];
    try {
      inFlight.push(first());
      await barrier.waitForQueued(1);
      const [firstPid] = await blockedSessionPids(barrierClient, barrier.pid);

      inFlight.push(second());
      await barrier.waitForQueued(2);
      const [secondPid] = await blockedSessionPids(barrierClient, firstPid);

      const waiting = await barrierClient.$queryRaw`
        SELECT query FROM pg_stat_activity WHERE pid = ANY (${[firstPid, secondPid]}::int[])`;
      expect(waiting.map(row => row.query.startsWith('UPDATE "public"."horses"'))).toEqual([true, true]);
    } finally {
      await barrier.release();
      await Promise.allSettled(inFlight);
    }
    return Promise.all(inFlight);
  }

  beforeEach(async () => {
    players = [];
    const mine = field => ({ where: { [field]: { in: players } } });
    cleanup.add(() => prisma.notification.deleteMany(mine('userId')), 'notifications');
    cleanup.add(() => prisma.userTransaction.deleteMany(mine('userId')), 'userTransactions');
    cleanup.add(() => prisma.horseSale.deleteMany(mine('sellerId')), 'horseSales');
    cleanup.add(() => prisma.horse.deleteMany(mine('userId')), 'horses');
    cleanup.add(() => prisma.user.deleteMany(mine('id')), 'users');

    seller = await makePlayer('sell', 0);
    buyer = await makePlayer('buy', price);
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix} ${uniq()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: seller.id,
        healthStatus: 'Excellent',
        speed: baseSpeed,
        availableStatPoints: 1,
        forSale: true,
        salePrice: price,
      }),
    });
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  it('sale first: the seller is refused and the buyer keeps the point', async () => {
    const [bought, spent] = await inOrder(buy, () => spend(seller));

    expect(bought.status).toBe(200);
    expect(spent.status).toBe(404);
    expect(spent.body).toEqual({ success: false, error: 'Horse not found' });
    expect(await horseNow()).toEqual({
      userId: buyer.id,
      speed: baseSpeed,
      availableStatPoints: 1,
    });
  }, 60000);

  it('spend first: it counts once and the horse is sold with the lower number', async () => {
    const [spent, bought] = await inOrder(() => spend(seller), buy);

    expect(spent.status).toBe(200);
    expect(spent.body.data).toEqual({
      statName: 'speed',
      newStatValue: baseSpeed + 1,
      remainingStatPoints: 0,
    });
    expect(bought.status).toBe(200);
    expect(await horseNow()).toEqual({
      userId: buyer.id,
      speed: baseSpeed + 1,
      availableStatPoints: 0,
    });
  }, 60000);

  it('after the sale the seller is refused and the buyer spends the point', async () => {
    expect((await buy()).status).toBe(200);

    expect((await spend(seller)).status).toBe(404);
    const res = await spend(buyer);

    expect(res.status).toBe(200);
    expect(await horseNow()).toEqual({
      userId: buyer.id,
      speed: baseSpeed + 1,
      availableStatPoints: 0,
    });
  }, 60000);

  it('the write itself refuses a player who does not own the horse', async () => {
    const result = await allocateStatPoint(horse.id, 'speed', { ownerId: buyer.id });

    expect(result).toMatchObject({ success: false, notOwned: true });
    expect(await horseNow()).toEqual({
      userId: seller.id,
      speed: baseSpeed,
      availableStatPoints: 1,
    });
  }, 60000);

  it('an owner with no points is told there are none', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { availableStatPoints: 0 } });

    const res = await spend(seller);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, error: 'No stat points available for allocation.' });
    expect(await horseNow()).toEqual({
      userId: seller.id,
      speed: baseSpeed,
      availableStatPoints: 0,
    });
  }, 60000);
});
