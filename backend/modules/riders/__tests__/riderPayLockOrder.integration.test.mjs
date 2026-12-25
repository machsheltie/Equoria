/**
 * One lock order for Pay Rider, the week-end settlement, letting go and hiring
 * (Equoria-fxtvl, with Equoria-5t2uj).
 *
 * Pay Rider used to update the pay rows and then the rider; sending an unpaid rider away
 * updates the rider and then the pay rows. Overlapping on a rider with an owed week they
 * deadlocked (40P01). Each case holds a real row lock so the first transaction stops with its
 * own locks held, starts the second, sees both really queued, and lets go.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import prisma from '../../../../packages/database/prismaClient.mjs';
import app from '../../../app.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  horseRowLock,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { handleUnpaidRiders } from '../services/riderUnpaidService.mjs';
import {
  createRiderPayFixtures,
  deleteBarn,
  discovery,
  ended,
  hire,
  keyOf,
  letGo,
  missedWeek,
  moneyOf,
  pay,
  payRows,
  refusal,
  riderRow,
  weeksAgo,
} from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider, assignHorse } = createRiderPayFixtures('TestFixture-riderPayLocks');
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

/** A rider unpaid for two weeks (the settlement sends it away), riding one horse. */
async function riderAboutToLeave() {
  const player = await makePlayer();
  const rider = await makeRider(player);
  await missedWeek(player, rider, weeksAgo(2));
  const horse = await assignHorse(player, rider);
  return { player, rider, horse };
}

/** The settlement of the ended week for one rider; a failure (a deadlock too) is returned. */
async function settle(player, rider) {
  const failures = [];
  const outcome = await handleUnpaidRiders(player.id, [await riderRow(rider)], ended(), {
    onFailure: async (_rider, error) => failures.push(error.message),
  });
  return { ...outcome, failures };
}

/** `first` stops on a row held by `lock`; `second` then queues behind; both are let go. */
async function overlap(lock, first, second) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const queued = count => waitForBlockedSessions(barrierClient, barrier.pid, count, 15000, { among });
  const running = [];
  try {
    running.push(first());
    await queued(1);
    running.push(second());
    await queued(2);
  } finally {
    await barrier.release();
  }
  return Promise.all(running);
}
const assignmentOf = rider => tx =>
  tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "riderId" = ${rider.id} FOR UPDATE`;
const payRowsOf = rider => tx =>
  tx.$queryRaw`SELECT "id" FROM "rider_salary_payments" WHERE "riderId" = ${rider.id} FOR UPDATE`;

const settledAndGone = { graced: 0, released: 1, failures: [] };

async function expectLeftUncharged(player, rider) {
  expect((await riderRow(rider)).userId).toBeNull();
  expect(await moneyOf(player)).toBe(1000);
  expect((await payRows(player)).map(([status]) => status)).toEqual(['arrearsWrittenOff', 'releasedNonPayment']);
}

describe('rider pay locks: overlapping actions on one rider both finish', () => {
  it('the settlement sends the rider away first: Pay Rider finds no rider and takes nothing', async () => {
    const { player, rider } = await riderAboutToLeave();

    const [settled, paid] = await overlap(
      assignmentOf(rider),
      () => settle(player, rider),
      () => pay(player, rider),
    );

    expect(settled).toEqual(settledAndGone);
    expect(paid.status).toBe(404);
    await expectLeftUncharged(player, rider);
  }, 60000);

  it('Pay Rider first: charged once for this week and the owed one, and the rider stays', async () => {
    const { player, rider } = await riderAboutToLeave();

    const [paid, settled] = await overlap(
      payRowsOf(rider),
      () => pay(player, rider),
      () => settle(player, rider),
    );

    expect(paid.status).toBe(200);
    expect(settled).toEqual({ graced: 1, released: 0, failures: [] });
    expect(await moneyOf(player)).toBe(600);
    expect((await riderRow(rider)).userId).toBe(player.id);
    expect((await payRows(player)).map(([status]) => status)).toEqual(['arrearsSettled', 'missed', 'paid']);
  }, 60000);

  it('letting go first, then Pay Rider: gone, nothing charged', async () => {
    const { player, rider } = await riderAboutToLeave();

    const [gone, paid] = await overlap(
      assignmentOf(rider),
      () => letGo(player, rider),
      () => pay(player, rider),
    );

    expect([gone.status, paid.status]).toEqual([200, 404]);
    await expectLeftUncharged(player, rider);
  }, 60000);

  it('Pay Rider first, then letting go: charged once, then gone with the ended week recorded', async () => {
    const { player, rider } = await riderAboutToLeave();

    const [paid, gone] = await overlap(
      payRowsOf(rider),
      () => pay(player, rider),
      () => letGo(player, rider),
    );

    expect([paid.status, gone.status]).toEqual([200, 200]);
    expect(await moneyOf(player)).toBe(600);
    expect((await riderRow(rider)).userId).toBeNull();
    expect((await payRows(player)).map(([status]) => status)).toEqual(['arrearsSettled', 'missed', 'paid']);
  }, 60000);

  it('the settlement and letting go, either first: gone once, one record', async () => {
    const a = await riderAboutToLeave();
    const [settled, gone] = await overlap(
      assignmentOf(a.rider),
      () => settle(a.player, a.rider),
      () => letGo(a.player, a.rider),
    );
    expect(settled).toEqual(settledAndGone);
    expect(gone.status).toBe(404);
    await expectLeftUncharged(a.player, a.rider);

    const b = await riderAboutToLeave();
    const [goneFirst, settledSecond] = await overlap(
      assignmentOf(b.rider),
      () => letGo(b.player, b.rider),
      () => settle(b.player, b.rider),
    );
    expect(goneFirst.status).toBe(200);
    expect(settledSecond).toEqual({ graced: 0, released: 0, failures: [] });
    await expectLeftUncharged(b.player, b.rider);
  }, 60000);

  it('assigning first and then letting go both lock the horse before the rider', async () => {
    const { player, rider, horse } = await riderAboutToLeave();
    await prisma.horse.update({
      where: { id: horse.id },
      data: { age: 5, dateOfBirth: birthDateForAge(5) },
    });
    const { cookieHeader, csrfToken } = await fetchCsrf(app);

    // The assignment queues first on the horse. If letting go has already locked
    // the rider while it waits for that horse, releasing the barrier deadlocks.
    const [assigned, gone] = await overlap(
      horseRowLock(horse.id),
      async () =>
        request(app)
          .post('/api/v1/riders/assignments')
          .set('Origin', 'http://localhost:3000')
          .set('Authorization', `Bearer ${player.token}`)
          .set('Cookie', cookieHeader)
          .set('X-CSRF-Token', csrfToken)
          .send({ riderId: rider.id, horseId: horse.id }),
      () => letGo(player, rider),
    );

    expect([assigned.status, gone.status]).toEqual([400, 200]);
    expect(assigned.body.message).toBe('Rider is already assigned to this horse.');
    await expectLeftUncharged(player, rider);
  }, 60000);

  // Deleting a barn locks the player's own row in the strongest mode, then the barn's horses.
  it('letting go while the player deletes the barn its horse is in: both finish', async () => {
    const { player, rider, horse } = await riderAboutToLeave();
    const barn = await prisma.customBarn.create({ data: { userId: player.id, name: 'Old Barn' } });
    await prisma.horse.update({ where: { id: horse.id }, data: { customBarnId: barn.id } });

    const [gone, deleted] = await overlap(
      assignmentOf(rider),
      () => letGo(player, rider),
      () => deleteBarn(player, barn),
    );

    expect([gone.status, deleted.status]).toEqual([200, 200]);
    await expectLeftUncharged(player, rider);
  }, 60000);

  // A hire takes the money (the player, then the game's burn account) before the rider.
  it('a hire started before another player got the rider, and that player paying: no deadlock on the burn account', async () => {
    const late = await makePlayer();
    const holder = await makePlayer();
    const rider = await makeRider();
    await missedWeek(holder, rider, ended());
    const among = await appPoolSessionPids(prisma);
    const queued = (barrier, count) => waitForBlockedSessions(barrierClient, barrier.pid, count, 15000, { among });

    // The late hire has read the offer and waits for its own player row.
    const lateRow = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${late.id} FOR UPDATE`,
    );
    let burn;
    let lateHire;
    let paying;
    try {
      lateHire = hire(late, rider);
      await queued(lateRow, 1);
      expect((await hire(holder, rider)).status).toBe(201);
      expect(await refusal(holder, rider)).toBe('riderFeeUnpaid');

      // Then it queues for the burn account ahead of the holder's Pay Rider.
      burn = await openRowLockBarrier(
        barrierClient,
        tx => tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'burn' FOR UPDATE`,
      );
      await lateRow.release();
      await queued(burn, 1);
      paying = pay(holder, rider);
      await queued(burn, 2);
    } finally {
      await lateRow.release();
      await burn?.release();
    }

    expect((await lateHire).status).toBe(409);
    const paid = await paying;
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid.amount).toBe(200);
    expect(await moneyOf(late)).toBe(1000);
    expect(await moneyOf(holder)).toBe(600);
    expect((await payRows(holder))[0]).toEqual(['arrearsSettled', keyOf(ended())]);
  }, 60000);
});

// A rider with no growth profile gets one from the first reader: its page, a ridden show, or its
// return to the pool. The new profile's foreign key takes a shared lock on the rider row.
describe('rider pay locks: a rider whose growth profile is being made', () => {
  const profileOf = rider => prisma.riderGrowthProfile.findUnique({ where: { riderId: rider.id } });

  // `leave` queues first, so it gets the rider first. The page has written the profile by then:
  // its only wait is the foreign-key check. `leave` then needs that same profile.
  it.each([
    ['the settlement sends the rider away', settle, settledAndGone],
    ['the player lets the rider go', async (player, rider) => (await letGo(player, rider)).status, 200],
  ])(
    '%s while its page makes the profile: both finish',
    async (_name, leave, left) => {
      const { player, rider } = await riderAboutToLeave();
      expect(await profileOf(rider)).toBeNull();

      const [outcome, page] = await overlap(
        tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
        () => leave(player, rider),
        () => discovery(player, rider),
      );

      expect({ outcome, page: page.status }).toEqual({ outcome: left, page: 200 });
      expect(await profileOf(rider)).not.toBeNull();
      await expectLeftUncharged(player, rider);
    },
    60000,
  );

  it('Pay Rider holding the rider does not hold up a show making the profile', async () => {
    const { player, rider } = await riderAboutToLeave();
    const among = await appPoolSessionPids(prisma);
    const barrier = await openRowLockBarrier(barrierClient, payRowsOf(rider));
    let paying;
    try {
      paying = pay(player, rider);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among });
      // The show's own call. The limit only turns waiting for Pay Rider into a failure.
      const profile = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
        return ensureGrowthProfileTx(tx, 'rider', rider.id);
      });
      expect(profile.starLevel).toBe('novice');
    } finally {
      await barrier.release();
      await paying;
    }

    expect((await paying).status).toBe(200);
    expect(await moneyOf(player)).toBe(600);
  }, 60000);
});
