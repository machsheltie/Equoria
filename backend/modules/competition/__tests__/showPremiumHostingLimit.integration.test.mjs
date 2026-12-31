/**
 * Premium members host more player-run shows a week (Equoria-aaycn, owner ruling Q-DESK-980 A):
 * Lantern 15, Moonlight 20, Starlight 25; everyone else 10. Real routes, real database.
 */

import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { startOfShowWeek, weeklyShowCreationLimit } from '../rules/showHostingLimits.mjs';

const uid = () => randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const dayMs = 24 * 3600 * 1000;
const everyTimerButDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];
let user;
let token;
let csrf;

const createShowRequest = () =>
  request(app)
    .post('/api/v1/shows/create')
    .set('Origin', 'http://localhost:3000')
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Authorization', `Bearer ${token}`)
    .send({ name: `TestFixture-premwk-${uid()}`, discipline: 'Dressage' });

const hostingStatus = () =>
  request(app)
    .get('/api/v1/shows/hosting')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

/** `count` shows this host already made, by default just after the week began. */
function seedShows(count, { client = prisma, createdAt } = {}) {
  createdAt ??= new Date(startOfShowWeek(new Date()).getTime() + 1000);
  const closeDate = new Date(createdAt.getTime() + 7 * dayMs);
  return client.show.createMany({
    data: Array.from({ length: count }, () => ({
      name: `TestFixture-premwk-seed-${uid()}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 0,
      runDate: closeDate,
      openDate: createdAt,
      closeDate,
      createdAt,
      createdByUserId: user.id,
    })),
  });
}

function giveMembership(
  level,
  { startsAt = new Date(Date.now() - dayMs), endsAt = new Date(Date.now() + 30 * dayMs) } = {},
) {
  return prisma.premiumMembership.create({
    data: { userId: user.id, level, startsAt, endsAt, monthsGiven: 1 },
  });
}

const endMembership = endsAt => prisma.premiumMembership.update({ where: { userId: user.id }, data: { endsAt } });

const showCount = () => prisma.show.count({ where: { createdByUserId: user.id, status: { not: 'cancelled' } } });

const holdHostRow = () =>
  holdLock(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR NO KEY UPDATE`);

/** Sends a create, changes the membership while it waits for the host's row, then lets it run. */
async function createWhileWaiting(change) {
  const barrier = await holdHostRow();
  let inFlight;
  try {
    inFlight = Promise.resolve(createShowRequest());
    await barrier.waitForQueued(1);
    await change();
  } finally {
    await barrier.release();
  }
  return inFlight;
}

function expectRefusedAt(res, limit) {
  expect(res.status).toBe(409);
  expect(res.body.code).toBe('weeklyShowLimitReached');
  expect(res.body.message).toBe(`You can host up to ${limit} shows a week. Try again next week.`);
}

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `premwk-${uid()}@test.com`,
      username: `pwk${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Premium',
      lastName: 'Week',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  cleanup.add(async () => {
    await prisma.show.deleteMany({ where: { createdByUserId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }, 'premiumHostingUser');
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
}, 30000);

beforeEach(async () => {
  await prisma.show.deleteMany({ where: { createdByUserId: user.id } });
  await prisma.premiumMembership.deleteMany({ where: { userId: user.id } });
});

afterAll(() => cleanup.run(), 30000);

describe('the lookup takes the Premium status', () => {
  it('gives each level its number and everyone else ten', () => {
    expect([1, 2, 3].map(level => weeklyShowCreationLimit({ active: true, level }))).toEqual([15, 20, 25]);
    expect(weeklyShowCreationLimit({ active: false, level: 0 })).toBe(10);
  });

  it('throws for an active status with no known level, never "no limit"', () => {
    expect(() => weeklyShowCreationLimit({ active: true })).toThrow(TypeError);
    expect(() => weeklyShowCreationLimit({ active: true, level: 4 })).toThrow(TypeError);
  });
});

describe('a Premium member hosts by level', () => {
  it.each([
    [1, 15],
    [2, 20],
    [3, 25],
  ])('level %i hosts %i a week, is refused the next, and the status agrees', async (level, limit) => {
    await giveMembership(level);
    await seedShows(limit - 1);

    expect((await createShowRequest()).status).toBe(201);
    expectRefusedAt(await createShowRequest(), limit);

    expect(await showCount()).toBe(limit);
    const status = await hostingStatus();
    expect(status.body.data).toMatchObject({ hostedThisWeek: limit, weeklyLimit: limit });
  });

  it('adds places to the same week when Premium starts: 10 made, five more', async () => {
    await seedShows(10);
    expectRefusedAt(await createShowRequest(), 10);
    await giveMembership(1);

    for (let n = 0; n < 5; n += 1) {
      expect((await createShowRequest()).status).toBe(201);
    }

    expectRefusedAt(await createShowRequest(), 15);
  });

  it('keeps the shows already made when Premium ends, and refuses the thirteenth at ten', async () => {
    await giveMembership(1);
    await seedShows(12);
    await endMembership(new Date(Date.now() - 1000));

    expectRefusedAt(await createShowRequest(), 10);

    expect(await showCount()).toBe(12);
    expect((await hostingStatus()).body.data).toMatchObject({ hostedThisWeek: 12, weeklyLimit: 10 });
  });

  it('raises the limit again when the end is moved ahead', async () => {
    await giveMembership(1, { endsAt: new Date(Date.now() - 1000) });
    await seedShows(12);
    expectRefusedAt(await createShowRequest(), 10);

    await endMembership(new Date(Date.now() + dayMs));

    expect((await createShowRequest()).status).toBe(201);
  });

  it('gives a cancelled show its place back', async () => {
    await giveMembership(1);
    await seedShows(15);
    const one = await prisma.show.findFirst({ where: { createdByUserId: user.id }, select: { id: true } });
    await prisma.show.update({ where: { id: one.id }, data: { status: 'cancelled' } });

    expect((await createShowRequest()).status).toBe(201);
    expectRefusedAt(await createShowRequest(), 15);
  });

  it('two creates at the same moment get one last place', async () => {
    await giveMembership(3);
    await seedShows(24);

    const results = await Promise.all([createShowRequest(), createShowRequest()]);

    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await showCount()).toBe(25);
  });
});

describe('the clock is read after the host row is locked', () => {
  it('refuses a create still waiting when Premium ends', async () => {
    await giveMembership(1);
    await seedShows(12);

    const res = await createWhileWaiting(() => endMembership(new Date()));

    expectRefusedAt(res, 10);
    expect(await showCount()).toBe(12);
  });

  it('allows a create still waiting when Premium is given', async () => {
    await seedShows(10);

    const res = await createWhileWaiting(() => giveMembership(1, { startsAt: new Date() }));

    expect(res.status).toBe(201);
  });

  it('dates the show and its week with one moment', async () => {
    let releasedAfter;
    const res = await createWhileWaiting(async () => {
      releasedAfter = new Date();
    });

    expect(res.status).toBe(201);
    const show = await prisma.show.findFirst({ where: { createdByUserId: user.id } });
    expect(show.openDate.getTime()).toBeGreaterThanOrEqual(releasedAfter.getTime());
    expect(show.createdAt).toEqual(show.openDate);
    expect(show.closeDate.getTime() - show.openDate.getTime()).toBe(7 * dayMs);
  });
});

/**
 * Sends a request while a transaction holds the host's row, as a create does, runs `meanwhile`
 * once the request waits for that row (or has already answered), then lets the row go.
 * `write` is what that transaction saves; others see it only after the release.
 */
async function sendWhileHostIsBusy(send, { write, meanwhile } = {}) {
  const barrier = await holdLock(barrierClient, async tx => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR NO KEY UPDATE`;
    await write?.(tx);
  });
  let inFlight;
  try {
    inFlight = Promise.resolve(send());
    const queued = barrier.waitForQueued(1);
    // A request that never waits answers first; its answer is judged by the test.
    await Promise.race([queued, inFlight]);
    await meanwhile?.();
  } finally {
    await barrier.release();
  }
  return inFlight;
}

describe('the hosting status gives the count, the limit and the week of one moment', () => {
  it('waits for a create in progress: the tenth show as Premium starts reads 10 of 15', async () => {
    await seedShows(9);

    const res = await sendWhileHostIsBusy(hostingStatus, {
      write: tx => seedShows(1, { client: tx }),
      meanwhile: () => giveMembership(1, { startsAt: new Date() }),
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ hostedThisWeek: 10, weeklyLimit: 15 });
  });
});

describe('a hosting status that cannot get the host row in time', () => {
  // A show cancellation can hold that row for longer than a read's transaction lasts.
  it('answers that the show service is busy, as a create does', async () => {
    const barrier = await holdHostRow();
    let inFlight;
    try {
      inFlight = Promise.resolve(hostingStatus());
      await barrier.waitForQueued(1);
      // Past the five seconds Prisma gives an interactive transaction, the product's own limit.
      await new Promise(resolve => setTimeout(resolve, 5500));
    } finally {
      await barrier.release();
    }
    const res = await inFlight;

    expect({ status: res.status, body: res.body }).toEqual({
      status: 503,
      body: {
        success: false,
        code: 'serviceBusy',
        message: 'Show service is busy right now, please retry in a moment.',
      },
    });
  }, 30000);
});

describe('a request that waits across Monday 00:00 Eastern belongs to the new week', () => {
  afterEach(() => jest.useRealTimers());

  const thisWeek = () => startOfShowWeek(new Date());

  /** Ten shows late on Sunday, and only the Date set back to one second before the week turned. */
  async function onSundayNightWithTenHosted() {
    const weekStart = thisWeek();
    await seedShows(10, { createdAt: new Date(weekStart.getTime() - 3600 * 1000) });
    jest.useFakeTimers({ doNotFake: everyTimerButDate, now: weekStart.getTime() - 1000 });
    return weekStart;
  }

  it('creates the show in the new week, not counting the old one', async () => {
    const weekStart = await onSundayNightWithTenHosted();

    const res = await sendWhileHostIsBusy(createShowRequest, { meanwhile: () => jest.useRealTimers() });

    expect(res.status).toBe(201);
    const made = await prisma.show.count({
      where: { createdByUserId: user.id, createdAt: { gte: weekStart } },
    });
    expect(made).toBe(1);
  });

  it('answers the status for the new week', async () => {
    const weekStart = await onSundayNightWithTenHosted();

    const res = await sendWhileHostIsBusy(hostingStatus, { meanwhile: () => jest.useRealTimers() });

    expect(res.body.data).toEqual({
      hostedThisWeek: 0,
      weeklyLimit: 10,
      weekStartedAt: weekStart.toISOString(),
    });
  });
});
// Equoria-hoawb.3: throwaway run by name
