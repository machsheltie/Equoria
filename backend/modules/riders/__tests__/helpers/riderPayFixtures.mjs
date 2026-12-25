/**
 * Players, riders and real routes for the rider pay-week tests (Equoria-5t2uj, Equoria-fxtvl).
 * Real DB, real hire / let go / pay routes (supertest). `ended` is the pay week that ended
 * last Sunday 00:00 Eastern, `thisWeek` the one the routes run in.
 */

import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import config from '../../../../config/config.mjs';
import {
  cleanupTestHorses,
  createTestHorse,
} from '../../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { riderRefusal } from '../../../../utils/competitionEntryRules.mjs';
import { createNewcomerTx } from '../../services/riderPoolNewcomers.mjs';
import { getRiderPayWeekStart, riderPayWeekKey } from '../../services/riderPayWeek.mjs';

/** Novice: 200 coins a week (owner ruling q226: the star level's price). */
export const weekPrice = 200;
const longAgo = new Date('2026-03-01T12:00:00.000Z');
const tag = () => randomBytes(4).toString('hex');

export const thisWeek = () => getRiderPayWeekStart(new Date());
/** The pay week `weeks` before this one. */
export const weeksAgo = weeks => startOfGameDayIndex(gameDayIndex(thisWeek()) - 7 * weeks);
export const ended = () => weeksAgo(1);

/** A fixture that can be hired from the shared pool. It has been hired before by default. */
export async function makeWaitingRider(cleanup, { starLevel = 'rookie', isNew = false } = {}) {
  const rider = await prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `Pool-${tag()}`,
      personality: 'methodical',
      starLevel,
      userId: null,
      freeAgentSince: new Date(),
      hiredAt: isNew ? null : longAgo,
    },
  });
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: rider.id } }), 'waiting rider');
  return rider;
}

/** Run the game's newcomer generation with precise fixture cleanup. */
export async function makeTestNewcomer(cleanup, personality = 'methodical') {
  const id = await prisma.$transaction(tx => createNewcomerTx(tx, { personality }));
  cleanup.add(() => prisma.rider.deleteMany({ where: { id } }), 'test newcomer');
  return { id };
}

/** Track only replacement rows created in this fixture rider's hire transaction. */
export async function trackNewcomerReplacements(cleanup, riderId, action) {
  try {
    return await action();
  } finally {
    // PostgreSQL's xmin identifies the transaction that wrote each row version.
    // The claim and replacement insert commit together, even with other hires in flight.
    const replacements = await prisma.$queryRaw`
      SELECT replacement.id
      FROM "riders" AS hired
      JOIN "riders" AS replacement ON replacement.xmin = hired.xmin
      WHERE hired.id = ${riderId}
        AND hired."userId" IS NOT NULL
        AND replacement."hiredAt" IS NULL
        AND replacement."freeAgentSince" IS NOT NULL`;
    for (const { id } of replacements) {
      cleanup.add(
        () =>
          prisma.rider.deleteMany({
            where: {
              id,
              userId: null,
              hiredAt: null,
              salaryPayments: { none: {} },
              assignments: { none: {} },
            },
          }),
        'replacement rider',
      );
    }
  }
}

/** Everything one test file makes, with its cleanup. */
export function createRiderPayFixtures(prefix) {
  const userIds = [];
  const horses = [];
  const cleanup = createCleanupTracker();
  cleanup.add(
    () => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
    'notifications',
  );
  cleanup.add(
    () => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }),
    'payments',
  );
  cleanup.add(
    () => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }),
    'ledger',
  );
  cleanup.add(
    () => prisma.riderAssignment.deleteMany({ where: { rider: { firstName: prefix } } }),
    'assignments',
  );
  cleanup.add(() => cleanupTestHorses(prisma, horses), 'horses');
  cleanup.add(
    () => prisma.customBarn.deleteMany({ where: { userId: { in: userIds } } }),
    'custom barns',
  );
  // A pool rider has no userId, so riders are matched by name.
  cleanup.add(() => prisma.rider.deleteMany({ where: { firstName: prefix } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  async function makePlayer(money = 1000) {
    const t = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${prefix}-${t}`,
        email: `${prefix}-${t}@example.com`,
        password: 'not-a-real-hash',
        firstName: 'Week',
        lastName: 'End',
        level: 3,
        money,
      },
    });
    userIds.push(user.id);
    const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, {
      expiresIn: '1h',
    });
    return { id: user.id, token };
  }

  /** A rider in the pool, or held by `player` since long ago. */
  const makeRider = (player = null, data = {}) =>
    prisma.rider.create({
      data: {
        userId: player?.id ?? null,
        freeAgentSince: player ? null : longAgo,
        firstName: prefix,
        lastName: `Rider-${tag()}`,
        personality: 'calm',
        starLevel: 'novice',
        createdAt: longAgo,
        hiredAt: longAgo,
        ...data,
      },
    });

  /** `rider` rides a horse of `player`'s. */
  async function assignHorse(player, rider) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `${prefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2024-06-15T12:00:00.000Z'),
        userId: player.id,
      },
      horses,
    );
    await prisma.riderAssignment.create({
      data: { riderId: rider.id, horseId: horse.id, userId: player.id },
    });
    return horse;
  }

  return { cleanup, makePlayer, makeRider, assignHorse };
}

/** The minute the Sunday job tells the player a week that began at `weekStart` went unpaid. */
const toldOnTime = weekStart =>
  new Date(startOfGameDayIndex(gameDayIndex(weekStart) + 7).getTime() + 7 * 60 * 1000);

/** One pay row; one for a week nobody paid was written the Sunday it ended. */
export const payRow = (player, rider, weekStart, status) =>
  prisma.riderSalaryPayment.create({
    data: {
      riderId: rider.id,
      userId: player.id,
      amount: weekPrice,
      weekKey: riderPayWeekKey(weekStart),
      paymentDate: weekStart,
      status,
      createdAt: status === 'paid' ? undefined : toldOnTime(weekStart),
    },
  });

/** The runs a test makes write their rows today; these were written the Sunday each week ended. */
export async function toldEachSunday(player) {
  const where = { userId: player.id, status: { not: 'paid' } };
  for (const row of await prisma.riderSalaryPayment.findMany({ where })) {
    const data = { createdAt: toldOnTime(row.paymentDate) };
    await prisma.riderSalaryPayment.update({ where: { id: row.id }, data });
  }
}

/** `rider` went unpaid for the pay week starting `weekStart`, and that was settled. */
export async function missedWeek(player, rider, weekStart) {
  await payRow(player, rider, weekStart, 'missed');
  await prisma.rider.update({ where: { id: rider.id }, data: { feeUnpaidSince: weekStart } });
}

// A supertest request is thenable, so it is never returned from an async function unsent.
async function send(method, path, { token }, body) {
  const csrf = await fetchCsrf(app);
  const call = request(app)[method](path);
  return call
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}
export const hire = (player, rider) =>
  send('post', '/api/v1/riders/free-agents/hire', player, { riderId: rider.id });
export const letGo = (player, rider) =>
  send('delete', `/api/v1/riders/${rider.id}/dismiss`, player);
/** One press of Pay Rider carrying exactly `body`. */
export const press = (player, rider, body) =>
  send('post', `/api/v1/riders/${rider.id}/pay`, player, body);
/** A press as the page sends it: with the amount its button shows (Equoria-6ylxn.2). */
export const pay = async (player, rider) =>
  press(player, rider, { price: (await payLine(player, rider))?.amountDue });
export const deleteBarn = (player, barn) =>
  send('delete', `/api/v1/custom-barns/${barn.id}`, player);
/** The rider profile page's read: it makes a missing growth profile. */
export const discovery = async (player, rider) =>
  await request(app)
    .get(`/api/v1/riders/${rider.id}/discovery`)
    .set('Authorization', `Bearer ${player.token}`);
export async function payLine(player, rider) {
  const res = await request(app)
    .get('/api/v1/riders/pay-status')
    .set('Authorization', `Bearer ${player.token}`);
  return res.body.data.riders.find(line => line.riderId === rider.id);
}

export const moneyOf = async player =>
  Number((await prisma.user.findUnique({ where: { id: player.id } })).money);
export const riderRow = rider => prisma.rider.findUnique({ where: { id: rider.id } });
/** Why `player` cannot ride with `rider`, or null. */
export const refusal = async (player, rider) =>
  riderRefusal({ rider: await riderRow(rider) }, player.id);
/** [status, weekKey] of the player's pay rows, oldest week first. */
export const payRows = async player =>
  (
    await prisma.riderSalaryPayment.findMany({
      where: { userId: player.id },
      orderBy: [{ weekKey: 'asc' }, { id: 'asc' }],
    })
  ).map(row => [row.status, row.weekKey]);
export const notices = player => prisma.notification.count({ where: { userId: player.id } });
export const keyOf = riderPayWeekKey;
