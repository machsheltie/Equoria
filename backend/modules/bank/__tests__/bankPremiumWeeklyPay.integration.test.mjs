/**
 * Weekly Bank pay by Premium level (Equoria-ozsly). A member is paid what their level says in
 * premiumLevels.mjs (10,000 EQ today); everyone else is paid 5,000 EQ. Real routes, real rows in
 * the test database; the race tests hold the player's row with a second client.
 */

import { describe, it, expect, afterAll, jest } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { getCurrentWeekStart } from '../controllers/bankController.mjs';

const origin = 'http://localhost:3000';
const dayMs = 86_400_000;
const daysAgo = days => new Date(Date.now() - days * dayMs);
const daysAhead = days => new Date(Date.now() + days * dayMs);
/** A time-back's lost weeks, as they wait in the player's settings. */
const owedWeeks = count => ({
  owedWeeklyClaims: Array.from({ length: count }, (_, i) => ({
    timeBackId: 'bankPremiumPay',
    weekStart: daysAgo(7 * (count - i + 1)).toISOString(),
  })),
});

const rows = schemaRows('bankPremiumPay');
const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await rows.cleanUp();
});

async function player(settings = {}) {
  const { id } = await rows.player();
  return prisma.user.update({ where: { id }, data: { settings } });
}

function givePremium(userId, level, { startsAt = daysAgo(1), endsAt = daysAhead(30) } = {}) {
  return prisma.premiumMembership.create({ data: { userId, level, startsAt, endsAt, monthsGiven: 1 } });
}

/** The player's signed-in Bank: `status()` reads the page, `collect()` is the button press. */
async function bankOf(user) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const signed = call => call.set('Origin', origin).set('Authorization', `Bearer ${token}`);
  return {
    status: async () => (await signed(request(app).get('/api/v1/bank/claim-status'))).body.data,
    collect: () =>
      signed(request(app).post('/api/v1/bank/claim'))
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({}),
  };
}

/** What the database holds: the money, the stored claim date and the ledger, oldest first. */
async function books(userId) {
  const { money, settings } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { money: true, settings: true },
  });
  const ledger = await prisma.userTransaction.findMany({
    where: { userId, category: 'weeklyReward' },
    select: { amount: true, balanceAfter: true },
  });
  const paid = ledger
    .map(row => ({ amount: Number(row.amount), balanceAfter: Number(row.balanceAfter) }))
    .sort((a, b) => a.balanceAfter - b.balanceAfter);
  return { money, claimedAt: settings.lastWeeklyClaimDate, paid };
}

/** The ledger rows that `count` payments of `amount` on top of `start` must have written. */
const payments = (start, amount, count) =>
  Array.from({ length: count }, (_, i) => ({ amount, balanceAfter: start + amount * (i + 1) }));

const playerRowLock =
  (userId, strength = 'NO KEY UPDATE') =>
  tx =>
    strength === 'KEY SHARE'
      ? tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`
      : tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

/** Press collect while the player's row is held, run `change` once it is queued, then let go. */
async function collectAcross(userId, collect, change) {
  const barrier = await holdLock(barrierClient, playerRowLock(userId));
  const claim = Promise.resolve(collect());
  let changedAt;
  try {
    await barrier.waitForQueued(1);
    changedAt = new Date();
    await change(changedAt);
  } finally {
    await barrier.release();
  }
  return { response: await claim, changedAt };
}

describe('a member’s weekly pay', () => {
  it.each([1, 2, 3])('level %i collects 10,000 EQ, and money, ledger and answer agree', async level => {
    const user = await player();
    await givePremium(user.id, level);
    const bank = await bankOf(user);

    const response = await bank.collect();

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ amount: 10_000, newBalance: user.money + 10_000 });
    expect(response.body.message).toBe('Claimed 10,000 EQ!');
    const after = await books(user.id);
    expect(after.money).toBe(user.money + 10_000);
    expect(after.paid).toEqual(payments(user.money, 10_000, 1));
  });

  // Owed weeks pay the level held on the day they are collected: these two are older than the
  // membership and still pay the member's amount.
  it('shows 30,000 EQ for two owed weeks and this one, then pays exactly that', async () => {
    const user = await player(owedWeeks(2));
    await givePremium(user.id, 2);
    const bank = await bankOf(user);

    expect(await bank.status()).toMatchObject({
      canClaim: true,
      rewardAmount: 10_000,
      owedClaims: 2,
      claimAmount: 30_000,
    });
    const response = await bank.collect();

    expect(response.body.data).toMatchObject({ amount: 30_000, newBalance: user.money + 30_000 });
    const after = await books(user.id);
    expect(after.money).toBe(user.money + 30_000);
    expect(after.paid).toEqual(payments(user.money, 10_000, 3));
  });

  it('pays owed weeks at 5,000 EQ once Premium has ended, even weeks lost while it ran', async () => {
    const user = await player(owedWeeks(2));
    await givePremium(user.id, 3, { startsAt: daysAgo(60), endsAt: daysAgo(1) });
    const bank = await bankOf(user);

    expect(await bank.status()).toMatchObject({ rewardAmount: 5_000, claimAmount: 15_000 });
    const response = await bank.collect();

    expect(response.body.data.amount).toBe(15_000);
    expect((await books(user.id)).paid).toEqual(payments(user.money, 5_000, 3));
  });

  it('is 5,000 EQ from a second after Premium ended', async () => {
    const user = await player();
    await givePremium(user.id, 1, { endsAt: new Date(Date.now() - 1000) });
    const bank = await bankOf(user);

    expect(await bank.status()).toMatchObject({ rewardAmount: 5_000, claimAmount: 5_000 });
    const response = await bank.collect();

    expect(response.body.data.amount).toBe(5_000);
    expect((await books(user.id)).money).toBe(user.money + 5_000);
  });

  it('gains nothing from Premium given after this week was collected, until next Sunday', async () => {
    const user = await player();
    const bank = await bankOf(user);
    expect((await bank.collect()).body.data.amount).toBe(5_000);
    await givePremium(user.id, 1);

    expect(await bank.status()).toMatchObject({ canClaim: false, rewardAmount: 10_000, claimAmount: 0 });
    expect((await bank.collect()).status).toBe(400);
    expect((await books(user.id)).paid).toEqual(payments(user.money, 5_000, 1));

    // Next Sunday: the stored claim is now last week's.
    const lastWeek = new Date(getCurrentWeekStart().getTime() - 1000).toISOString();
    await prisma.user.update({ where: { id: user.id }, data: { settings: { lastWeeklyClaimDate: lastWeek } } });
    expect((await bank.collect()).body.data).toMatchObject({ amount: 10_000, newBalance: user.money + 15_000 });
  });
});

describe('collecting while something else happens', () => {
  it('pays a member once when the button is pressed twice at once', async () => {
    const user = await player();
    await givePremium(user.id, 1);
    const bank = await bankOf(user);

    const barrier = await holdLock(barrierClient, playerRowLock(user.id));
    const claims = [bank.collect(), bank.collect()].map(call => Promise.resolve(call));
    try {
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const responses = await Promise.all(claims);

    expect(responses.map(response => response.status).sort()).toEqual([200, 400]);
    expect((await books(user.id)).paid).toEqual(payments(user.money, 10_000, 1));
  });

  it('pays 5,000 EQ when Premium is ended while the claim waits for the player', async () => {
    const user = await player();
    await givePremium(user.id, 1);
    const bank = await bankOf(user);

    const { response, changedAt } = await collectAcross(user.id, bank.collect, now =>
      prisma.premiumMembership.update({ where: { userId: user.id }, data: { endsAt: now, endedAt: now } }),
    );

    expect(response.body.data.amount).toBe(5_000);
    const after = await books(user.id);
    expect(after.paid).toEqual(payments(user.money, 5_000, 1));
    // The moment the claim is stored under is the one Premium was judged by.
    expect(new Date(after.claimedAt).getTime()).toBeGreaterThanOrEqual(changedAt.getTime());
  });

  it('pays 10,000 EQ when Premium is given while the claim waits for the player', async () => {
    const user = await player();
    const bank = await bankOf(user);

    const { response } = await collectAcross(user.id, bank.collect, now => givePremium(user.id, 1, { startsAt: now }));

    expect(response.body.data.amount).toBe(10_000);
    expect((await books(user.id)).paid).toEqual(payments(user.money, 10_000, 1));
  });

  // The week is decided when the claim gets the player, not when it was pressed. The clocks
  // spring forward later on Sunday 14 March 2027, so the new week is an hour short.
  it('pays the new week to a claim pressed before Sunday midnight Eastern and served after it', async () => {
    const pressedAt = new Date('2027-03-14T04:59:59.000Z'); // Saturday 23:59:59 Eastern
    const servedAt = new Date('2027-03-14T05:00:01.000Z'); // Sunday 00:00:01 Eastern
    // Only the clock is set by hand; timers stay real, so the database and the lock do too.
    jest.useFakeTimers({
      now: pressedAt,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    try {
      const user = await player();
      const bank = await bankOf(user);
      expect((await bank.collect()).body.data.amount).toBe(5_000);

      const { response } = await collectAcross(user.id, bank.collect, () => jest.setSystemTime(servedAt));

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({
        amount: 5_000,
        newBalance: user.money + 10_000,
        nextClaimDate: '2027-03-21T04:00:00.000Z',
      });
      const after = await books(user.id);
      expect(after.paid).toEqual(payments(user.money, 5_000, 2));
      expect(after.claimedAt).toBe(servedAt.toISOString());
    } finally {
      jest.useRealTimers();
    }
  });

  // A notice written for a player holds their row FOR KEY SHARE (its foreign key). Paying owed
  // weeks must not ask for a stronger lock, or the two can deadlock.
  it('pays owed weeks without waiting on a row being written that points at the player', async () => {
    const user = await player(owedWeeks(1));
    const bank = await bankOf(user);

    const barrier = await holdLock(barrierClient, playerRowLock(user.id, 'KEY SHARE'));
    let settled = false;
    let waited = false;
    const claim = Promise.resolve(bank.collect()).finally(() => {
      settled = true;
    });
    try {
      while (!waited) {
        if (settled) {
          break;
        }
        waited = (await blockedSessionPids(barrierClient, barrier.pid)).length > 0;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    } finally {
      await barrier.release();
    }
    const response = await claim;

    expect(waited).toBe(false);
    expect(response.body.data.amount).toBe(10_000);
  });
});
// Equoria-hoawb.3: throwaway run by name
