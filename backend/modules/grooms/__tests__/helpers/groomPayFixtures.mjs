/**
 * Players, grooms and real routes for the groom pay-week tests (Equoria-c7zy5). Real DB, real
 * hire / let go / pay / groom horse / enter routes (supertest). `ended` is the pay week that
 * ended last Sunday 00:00 Eastern (W in the tests), `thisWeek` the one the routes run in (V).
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
import {
  competitionDateOfBirth,
  giveEligibleRider,
} from '../../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { checkGroomMayWork } from '../../services/groomEngagementService.mjs';
import { settleEndedGroomPayWeek } from '../../services/groomPlayerPayService.mjs';
import { getPayWeekStart } from '../../services/groomSalaryService.mjs';

/** Rookie: 100 coins a week, and the price of a hire (owner rulings q226, q228). */
export const weekPrice = 100;
export const longAgo = new Date('2026-03-01T12:00:00.000Z');
const tag = () => randomBytes(4).toString('hex');

export const thisWeek = () => getPayWeekStart(new Date());
/** The pay week `weeks` before this one; negative: after. */
export const weeksAgo = weeks => startOfGameDayIndex(gameDayIndex(thisWeek()) - 7 * weeks);
export const ended = () => weeksAgo(1);
/** Noon on day `day` (0 = Sunday) of the pay week starting `weekStart`. */
export const dayOf = (weekStart, day) =>
  new Date(startOfGameDayIndex(gameDayIndex(weekStart) + day).getTime() + 12 * 60 * 60 * 1000);
/** An instant inside NEXT pay week. */
export const nextWeek = () => dayOf(weeksAgo(-1), 0);
export const keyOf = gameDateKey;

/** Everything one test file makes, with its cleanup. */
export function createGroomPayFixtures(prefix) {
  const userIds = [];
  const horses = [];
  const riderIds = [];
  const showIds = [];
  const cleanup = createCleanupTracker();
  // A groom in the pool has no userId, so grooms are matched by name.
  const ourGrooms = { groom: { name: { startsWith: prefix } } };
  const ours = { userId: { in: userIds } };
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.notification.deleteMany({ where: ours }), 'notifications');
  cleanup.add(() => prisma.groomSalaryPayment.deleteMany({ where: ourGrooms }), 'payments');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: ours }), 'ledger');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: ourGrooms }), 'interactions');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: ourGrooms }), 'assignments');
  cleanup.add(() => prisma.groomAssignmentLog.deleteMany({ where: ourGrooms }), 'assignment logs');
  cleanup.add(() => prisma.groomEngagement.deleteMany({ where: ourGrooms }), 'engagements');
  cleanup.add(() => cleanupTestHorses(prisma, horses), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.groom.deleteMany({ where: { name: { startsWith: prefix } } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  async function makePlayer(money = 1000) {
    const t = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `gWeek-${t}`,
        email: `${prefix}-${t}@example.com`,
        password: 'not-a-real-hash',
        firstName: 'Groom',
        lastName: 'Week',
        level: 3,
        money,
      },
    });
    userIds.push(user.id);
    const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
    return { id: user.id, token };
  }

  /** One time `groom` worked for `player`; still going when `endedAt` is null. */
  const engage = (
    player,
    groom,
    startedAt = longAgo,
    endedAt = null,
    endReason = endedAt ? 'released' : null,
  ) =>
    prisma.groomEngagement.create({
      data: { groomId: groom.id, userId: player.id, startedAt, endedAt, endReason },
    });

  /** A Rookie on `player`'s staff since long ago (or `startedAt`); with no player, a bare row. */
  async function makeGroom(player = null, { startedAt = longAgo, ...data } = {}) {
    const groom = await prisma.groom.create({
      data: {
        name: `${prefix}-${tag()}`,
        personality: 'gentle',
        starLevel: 'rookie',
        startAge: 20,
        userId: player?.id ?? null,
        ...data,
      },
    });
    if (player) {
      await engage(player, groom, startedAt);
    }
    return groom;
  }

  /** `groom` works with a grown horse of `player`'s that has a rider and an open Parade to enter. */
  async function showHorse(player, groom) {
    const horse = await createTestHorse(
      prisma,
      {
        name: `${prefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(7),
        age: 7,
        userId: player.id,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
      },
      horses,
    );
    await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, riderIds);
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: player.id, isActive: true },
    });
    const closeDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const show = await prisma.show.create({
      data: {
        name: `${prefix}-show-${tag()}`,
        discipline: 'Dressage',
        showType: 'parade',
        entryFee: 0,
        prize: 0,
        levelMin: 0,
        levelMax: 999,
        openDate: new Date(Date.now() - 60 * 1000),
        closeDate,
        runDate: closeDate,
        status: 'open',
      },
    });
    showIds.push(show.id);
    return { horse, show };
  }

  return { cleanup, makePlayer, makeGroom, engage, showHorse };
}

/** The minute the Sunday job tells the player a week that began at `weekStart` went unpaid. */
const toldOnTime = weekStart =>
  new Date(startOfGameDayIndex(gameDayIndex(weekStart) + 7).getTime() + 7 * 60 * 1000);

/** One pay row; one for a week nobody paid was written the Sunday it ended. */
export const payRow = (player, groom, weekStart, status, paymentDate = weekStart) =>
  prisma.groomSalaryPayment.create({
    data: {
      groomId: groom.id,
      userId: player.id,
      amount: weekPrice,
      paymentDate,
      weekKey: keyOf(weekStart),
      paymentType: 'weeklySalary',
      status,
      createdAt: status === 'paid' ? undefined : toldOnTime(weekStart),
    },
  });

/** The runs a test makes write their rows today; these were written the Sunday each week ended. */
export async function toldEachSunday(player) {
  const where = { userId: player.id, status: { not: 'paid' } };
  for (const row of await prisma.groomSalaryPayment.findMany({ where })) {
    const data = { createdAt: toldOnTime(row.paymentDate) };
    await prisma.groomSalaryPayment.update({ where: { id: row.id }, data });
  }
}

/** These pay weeks went unpaid, oldest first, and the groom is marked since the first. */
export async function missedWeeks(player, groom, ...weekStarts) {
  for (const weekStart of weekStarts) {
    await payRow(player, groom, weekStart, 'missedInsufficientFunds');
  }
  await prisma.groom.update({ where: { id: groom.id }, data: { feeUnpaidSince: weekStarts[0] } });
}
export const paidWeek = (player, groom, weekStart) =>
  payRow(player, groom, weekStart, 'paid', new Date(weekStart.getTime() + 60 * 60 * 1000));

// A supertest request is thenable, so it is never returned from an async function unsent.
async function send(method, path, { token }, body) {
  const csrf = await fetchCsrf(app);
  const call = request(app)[method](path);
  return await call
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}
export const hire = (player, groom) =>
  send('post', '/api/v1/groom-marketplace/free-agents/hire', player, { groomId: groom.id });
export const letGo = (player, groom) => send('post', `/api/v1/grooms/${groom.id}/release`, player);
/** One press of Pay Groom carrying exactly `body`. */
export const press = (player, groom, body) =>
  send('post', `/api/v1/groom-salaries/grooms/${groom.id}/pay`, player, body);
/** A press as the page sends it: with the amount its button shows (Equoria-6ylxn.2). */
export const pay = async (player, groom) =>
  press(player, groom, { price: (await payLine(player, groom))?.amountDue });
export const groomHorse = (player, horse, body) =>
  send('post', `/api/v1/grooms/care/${horse.id}/groom`, player, body);
export const enterShow = (player, { horse, show }) =>
  send('post', '/api/v1/competition/enter', player, { horseId: horse.id, showId: show.id });
/** The groom's line on the Staff page. */
export async function payLine(player, groom) {
  const res = await request(app)
    .get('/api/v1/groom-salaries/pay-status')
    .set('Authorization', `Bearer ${player.token}`);
  return res.body.data.grooms.find(line => line.groomId === groom.id);
}

/** The weekly job for `player`, run in the pay week containing `now`: it settles the one before. */
export const job = (player, now = new Date()) =>
  settleEndedGroomPayWeek(now, { userId: player.id });

export const setMoney = (player, money) =>
  prisma.user.update({ where: { id: player.id }, data: { money } });
export const moneyOf = async player =>
  Number((await prisma.user.findUnique({ where: { id: player.id } })).money);
export const groomRow = groom => prisma.groom.findUnique({ where: { id: groom.id } });
/** The start of the oldest unpaid week the groom is marked with, as a key, or null. */
export async function markOf(groom) {
  const { feeUnpaidSince } = await groomRow(groom);
  return feeUnpaidSince && keyOf(feeUnpaidSince);
}
/** The player's own "since when" pointer, as a key, or null. */
export async function pointerOf(player) {
  const { groomSalaryGracePeriod } = await prisma.user.findUnique({ where: { id: player.id } });
  return groomSalaryGracePeriod && keyOf(groomSalaryGracePeriod);
}
export const mayWork = async groom => checkGroomMayWork(await groomRow(groom)).allowed;
/** [status, weekKey] of the player's pay rows, oldest week first. */
export const payRows = async player =>
  (
    await prisma.groomSalaryPayment.findMany({
      where: { userId: player.id },
      orderBy: [{ weekKey: 'asc' }, { id: 'asc' }],
    })
  ).map(row => [row.status, row.weekKey]);
export const openEngagement = groom =>
  prisma.groomEngagement.findFirst({ where: { groomId: groom.id, endedAt: null } });
export const notices = player => prisma.notification.count({ where: { userId: player.id } });
