/**
 * A rider or trainer leaves while a foal of a mare they work with is being sold (Equoria-ki5aa).
 *
 * Leaving holds every horse the staff member works with, lowest id first: the dam, then her foal.
 * The sale holds the foal and updates it a second time, and from that time on PostgreSQL checks
 * all its foreign keys again, so it needs the dam's row too. Taken only then, it was a deadlock:
 * the leaving held the dam FOR UPDATE and waited for the foal. The sale now takes the parents
 * and the foal lowest id first, as the leaving does.
 *
 * The Owner's set-age of the foal updates it a second time too, and takes them in the same way
 * (Equoria-qtkfo). The show settlements: competition's settlementStaffLeavingLocks.
 *
 * The order is forced, not timed: another connection holds the foal. The sale (or the set-age) is
 * sent and waits for it, then the leaving starts and waits behind it.
 *
 * Real DB, real HTTP, real CSRF, real retirement passes. No mocks.
 *
 * The retirement passes act on every player's staff, so the file takes the
 * game-wide suite lock.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { cleanupTestHorses, createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { processRiderRetirement } from '../../riders/index.mjs';
import {
  autoRetireOverdueTrainers,
  trainerMandatoryRetirementWeeks,
} from '../services/riderTrainerRetirementService.mjs';

const prefix = 'TestFixture-leavingLocks';
const salePrice = 1200;
const tag = () => randomBytes(4).toString('hex');
const barrierClient = createBarrierClient();
const horses = [];
const userIds = [];

const cleanup = createCleanupTracker();
cleanup.add(
  () => prisma.trainerAssignment.deleteMany({ where: { trainer: { firstName: prefix } } }),
  'trainer assignments',
);
cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { rider: { firstName: prefix } } }), 'rider assignments');
cleanup.add(() => prisma.trainer.deleteMany({ where: { firstName: prefix } }), 'trainers');
cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horses } } }), 'sales');
cleanup.add(() => cleanupTestHorses(prisma, horses), 'horses');
// A rider let go has no player, so staff are matched by name.
cleanup.add(() => prisma.rider.deleteMany({ where: { firstName: prefix } }), 'riders');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger rows');
cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }), 'audit log');
cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: { in: userIds } } }), 'devices');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'players');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

async function makePlayer(role = 'user') {
  const name = `${prefix}-${tag()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: name,
      email: `${name}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Staff',
      lastName: 'Leaving',
      money: 5000,
      role,
    },
  });
  userIds.push(user.id);
  return { id: user.id, token: generateTestToken({ id: user.id, email: user.email, role }) };
}

/** Fetches the CSRF pair now and gives the sender, so that sending is one request. */
async function prepare(method, path, { token, device }, body = {}) {
  const csrf = await fetchCsrf(app, { extraCookies: device ? [`accessToken=${token}`, device] : [] });
  return () => {
    const call = request(app)[method](path);
    return call
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  };
}

const makeHorse = (player, years, extra = {}) =>
  createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(years),
      age: years,
      userId: player.id,
      ...extra,
    },
    horses,
  );

/** A rider at the retirement age, with the notice sent a week ago. */
async function riderOf(player, horseIds) {
  const rider = await prisma.rider.create({
    data: {
      firstName: prefix,
      lastName: `Rider-${tag()}`,
      personality: 'calm',
      userId: player.id,
      startAge: 20,
      careerWeeks: 30,
      riderRetirementSchedule: {
        create: { retirementAge: 50, noticeSentAt: sameGameClockDaysLater(new Date(), -7) },
      },
    },
  });
  for (const horseId of horseIds) {
    await prisma.riderAssignment.create({ data: { riderId: rider.id, horseId, userId: player.id } });
  }
  return rider;
}

/** A trainer whose career is over. */
async function trainerOf(player, horseIds) {
  const trainer = await prisma.trainer.create({
    data: {
      firstName: prefix,
      lastName: `Trainer-${tag()}`,
      personality: 'focused',
      speciality: 'Dressage',
      userId: player.id,
      careerWeeks: trainerMandatoryRetirementWeeks,
    },
  });
  for (const horseId of horseIds) {
    await prisma.trainerAssignment.create({ data: { trainerId: trainer.id, horseId, userId: player.id } });
  }
  return trainer;
}

const activeRides = ({ id }) => prisma.riderAssignment.count({ where: { riderId: id, isActive: true } });
const activeTrainings = ({ id }) => prisma.trainerAssignment.count({ where: { trainerId: id, isActive: true } });
const expectRetired = (member, result) => expect(result.retiredIds).toContain(member.id);

/** `prepareLeaving` gives what starts the leaving; `expectLeft` checks what it answered. */
const leavings = [
  {
    leaving: 'the weekly retirement of a rider',
    hire: riderOf,
    prepareLeaving: async () => () => processRiderRetirement(),
    expectLeft: expectRetired,
    active: activeRides,
  },
  {
    leaving: 'the weekly retirement of a trainer',
    hire: trainerOf,
    prepareLeaving: async () => () => autoRetireOverdueTrainers(),
    expectLeft: expectRetired,
    active: activeTrainings,
  },
  {
    leaving: 'letting a rider go',
    hire: riderOf,
    prepareLeaving: (player, rider) => prepare('delete', `/api/v1/riders/${rider.id}/dismiss`, player),
    expectLeft: (_rider, res) => expect([res.status, res.body.message]).toEqual([200, expect.anything()]),
    active: activeRides,
  },
];

/** Sends each in turn while another connection holds the horse, lets go of it, and settles them all. */
async function raceBehindHorse(horse, senders) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horse.id} FOR NO KEY UPDATE`,
  );
  const sent = [];
  let settled;
  try {
    for (const send of senders) {
      sent.push(Promise.resolve(send()));
      await waitForBlockedSessions(barrierClient, barrier.pid, sent.length, 15000, { among });
    }
  } finally {
    // Nothing may still run when the clean-up starts, whatever failed.
    try {
      await barrier.release();
    } finally {
      settled = await Promise.allSettled(sent);
    }
  }
  return settled;
}

describe('the sale of a foal while the staff of the foal and its dam leave (Equoria-ki5aa)', () => {
  it.each(leavings)(
    '$leaving: it and the sale both finish',
    async ({ hire, prepareLeaving, expectLeft, active }) => {
      const seller = await makePlayer();
      const buyer = await makePlayer();
      const dam = await makeHorse(seller, 12);
      const foal = await makeHorse(seller, 5, { damId: dam.id, forSale: true, salePrice });
      expect(dam.id).toBeLessThan(foal.id); // so the leaving takes the dam first
      const member = await hire(seller, [dam.id, foal.id]);
      const sendSale = await prepare('post', `/api/v1/marketplace/buy/${foal.id}`, buyer, { price: salePrice });
      const leave = await prepareLeaving(seller, member);

      const settled = await raceBehindHorse(foal, [sendSale, leave]);

      // A pass the database stopped throws; a request it stopped answers 500 or 503.
      const [sale, left] = settled;
      expect({
        sale: sale.reason ?? [sale.value.status, sale.value.body.message],
        leaving: left.reason?.message,
      }).toEqual({ sale: [200, expect.stringContaining('You purchased')], leaving: undefined });
      expectLeft(member, left.value);
      const sold = await prisma.horse.findUnique({
        where: { id: foal.id },
        select: { userId: true, damId: true },
      });
      expect(sold).toEqual({ userId: buyer.id, damId: dam.id });
      expect(await active(member)).toBe(0);
    },
    60000,
  );
});

describe('the set-age of a foal while the staff of the foal and its dam leave (Equoria-qtkfo)', () => {
  it.each(leavings)(
    '$leaving: it and the set-age both finish',
    async ({ hire, prepareLeaving, expectLeft, active }) => {
      const owner = await makePlayer('owner');
      owner.device = await checkedInDeviceCookie(owner.id);
      const player = await makePlayer();
      const dam = await makeHorse(player, 12);
      const foal = await makeHorse(player, 5, { damId: dam.id });
      expect(dam.id).toBeLessThan(foal.id); // so the leaving takes the dam first
      const member = await hire(player, [dam.id, foal.id]);
      const setAge = await prepare('post', `/api/v1/admin/horses/${foal.id}/set-age`, owner, { gameAge: 8 });
      const leave = await prepareLeaving(player, member);

      const [aged, left] = await raceBehindHorse(foal, [setAge, leave]);

      expect({
        setAge: aged.reason ?? [aged.value.status, aged.value.body.message],
        leaving: left.reason?.message,
      }).toEqual({ setAge: [200, expect.stringContaining('set to game age 8')], leaving: undefined });
      expectLeft(member, left.value);
      const { age, damId } = await prisma.horse.findUnique({ where: { id: foal.id } });
      expect({ age, damId }).toEqual({ age: 8, damId: dam.id });
      expect(await active(member)).toBe(0);
    },
    60000,
  );
});
