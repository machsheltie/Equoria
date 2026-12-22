/**
 * When a rider was hired (Rider.hiredAt, Equoria-cs5sh.3; shared rider pool, Q-DESK-873).
 *
 * NULL means never hired: a new rider waiting in the pool. It does not age before its first
 * hire, so a Rookie is still 18-25 when a player hires it. A hire records its date, the date
 * stays with a rider let go, and the roster shows it.
 *
 * Real DB, real hire / dismiss / roster routes, the real weekly career pass.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs incrementWeeklyCareerWeeks over
 * every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { incrementWeeklyCareerWeeks } from '../../trainers/index.mjs';
import { getRiderPayWeekStart, riderPayWeekKey } from '../services/riderPayWeek.mjs';

const PREFIX = 'TestFixture-riderHiredAt';
const tag = () => randomBytes(4).toString('hex');
// Long before any hire in this file.
const createdLongAgo = new Date('2026-03-01T12:00:00.000Z');

const userIds = [];
const riderIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }), 'payments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }), 'offers');
cleanup.add(
  () => prisma.$executeRaw`
    DELETE FROM "staff_career_ticks" WHERE "staffKind" = 'rider' AND "staffId" = ANY(${riderIds}::int[])`,
  'career-week records',
);
// A pool rider has no userId, so riders are deleted by id.
cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
afterAll(() => cleanup.run(), 30000);

async function makeUser() {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${t}`,
      email: `${PREFIX}-${t}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Hired',
      lastName: 'At',
      level: 3,
      money: 5000,
    },
  });
  userIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function makeRider(data = {}) {
  const rider = await prisma.rider.create({
    data: {
      userId: null,
      freeAgentSince: createdLongAgo,
      firstName: PREFIX,
      lastName: `Rider-${tag()}`,
      personality: 'daring',
      startAge: 20,
      createdAt: createdLongAgo,
      ...data,
    },
  });
  riderIds.push(rider.id);
  return rider;
}

async function send(method, path, token, body) {
  const csrf = await fetchCsrf(app);
  const call = request(app)[method](path);
  return call
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}
const hire = (token, riderId) => send('post', '/api/v1/riders/free-agents/hire', token, { riderId });
const dismiss = (token, riderId) => send('delete', `/api/v1/riders/${riderId}/dismiss`, token);
const riderRow = id => prisma.rider.findUnique({ where: { id } });
const ticksOf = async id => {
  const [row] = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS n FROM "staff_career_ticks" WHERE "staffKind" = 'rider' AND "staffId" = ${id}`;
  return row.n;
};

async function rosterOf({ user, token }) {
  const res = await request(app).get(`/api/v1/riders/user/${user.id}`).set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data;
}

/** Run `action`, and check `hiredAt` of the rider it returns lies within the run. */
async function expectHiredDuring(action) {
  const from = Date.now();
  const riderId = await action();
  const to = Date.now();
  const { hiredAt } = await riderRow(riderId);
  expect(hiredAt).not.toBeNull();
  expect(hiredAt.getTime()).toBeGreaterThanOrEqual(from);
  expect(hiredAt.getTime()).toBeLessThanOrEqual(to);
  return hiredAt;
}

describe('Rider.hiredAt (Equoria-cs5sh.3)', () => {
  it('the weekly pass ages hired and returned riders, never a new rider still waiting', async () => {
    const player = await makeUser();
    const waiting = await makeRider();
    const hired = await makeRider();
    const returned = await makeRider();
    // Hired by the old server during a deploy: a player, but no hire date.
    const hiredByOldServer = await makeRider({ userId: player.user.id, freeAgentSince: null });
    expect((await hire(player.token, returned.id)).status).toBe(201);
    expect((await dismiss(player.token, returned.id)).status).toBe(200);
    expect((await hire(player.token, hired.id)).status).toBe(201);

    await incrementWeeklyCareerWeeks();

    const weeks = async r => (await riderRow(r.id)).careerWeeks;
    expect(await weeks(waiting)).toBe(0);
    expect(await ticksOf(waiting.id)).toBe(0);
    for (const rider of [hired, returned, hiredByOldServer]) {
      expect(await weeks(rider)).toBe(1);
      expect(await ticksOf(rider.id)).toBe(1);
    }

    // Its first hire starts its career (by another player: this one's roster is full).
    const next = await makeUser();
    expect((await hire(next.token, waiting.id)).status).toBe(201);
    await incrementWeeklyCareerWeeks();
    expect(await weeks(waiting)).toBe(1);
  }, 60000);

  it('a pool hire records its date in the pay week it paid for; the roster shows it', async () => {
    const player = await makeUser();
    const rider = await makeRider();
    expect((await riderRow(rider.id)).hiredAt).toBeNull();

    const hiredAt = await expectHiredDuring(async () => {
      expect((await hire(player.token, rider.id)).status).toBe(201);
      return rider.id;
    });

    const paid = await prisma.riderSalaryPayment.findFirst({ where: { riderId: rider.id, status: 'paid' } });
    expect(paid.weekKey).toBe(riderPayWeekKey(getRiderPayWeekStart(hiredAt)));
    const [listed] = await rosterOf(player);
    expect(listed.id).toBe(rider.id);
    expect(listed.hiredDate).toBe(hiredAt.toISOString());
    // The date is sent only as hiredDate.
    expect(listed).not.toHaveProperty('hiredAt');
  }, 60000);

  it('an offer hire records its date', async () => {
    const player = await makeUser();
    const marketplaceId = `hiredAt-${tag()}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: player.user.id,
        staffType: 'rider',
        refreshCount: 0,
        offers: [
          {
            marketplaceId,
            firstName: PREFIX,
            lastName: `Offer-${tag()}`,
            personality: 'methodical',
            starLevel: 'rookie',
            bio: 'hire fixture',
            startAge: 20,
          },
        ],
      },
    });

    const hiredAt = await expectHiredDuring(async () => {
      const res = await send('post', '/api/v1/riders/marketplace/hire', player.token, { marketplaceId });
      expect(res.status).toBe(201);
      riderIds.push(res.body.data.rider.id);
      expect(res.body.data.rider).not.toHaveProperty('hiredAt');
      return res.body.data.rider.id;
    });

    expect((await rosterOf(player))[0].hiredDate).toBe(hiredAt.toISOString());
  }, 60000);

  it('a rider let go keeps its hire date, the pool never shows it, and the next hire replaces it', async () => {
    const first = await makeUser();
    const second = await makeUser();
    const hiredEarlier = new Date('2026-06-01T12:00:00.000Z');
    const rider = await makeRider({ userId: first.user.id, freeAgentSince: null, hiredAt: hiredEarlier });

    expect((await dismiss(first.token, rider.id)).status).toBe(200);
    expect((await riderRow(rider.id)).hiredAt).toEqual(hiredEarlier);

    const pool = await send('get', '/api/v1/riders/free-agents?limit=100', second.token);
    const listed = pool.body.data.riders.find(r => r.id === rider.id);
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty('hiredAt');
    expect(listed).not.toHaveProperty('hiredDate');

    await expectHiredDuring(async () => {
      expect((await hire(second.token, rider.id)).status).toBe(201);
      return rider.id;
    });
  }, 60000);

  it('a rider the old server hired during a deploy: the roster falls back to its creation date, and letting it go fills the date', async () => {
    const player = await makeUser();
    const rider = await makeRider({ userId: player.user.id, freeAgentSince: null });

    expect((await rosterOf(player))[0].hiredDate).toBe(createdLongAgo.toISOString());
    expect((await dismiss(player.token, rider.id)).status).toBe(200);

    // Its creation date, as the roster showed: it was created by that hire.
    expect((await riderRow(rider.id)).hiredAt).toEqual(createdLongAgo);
    await incrementWeeklyCareerWeeks();
    expect((await riderRow(rider.id)).careerWeeks).toBe(1);
  }, 60000);
});
