/**
 * A rider let go and hired by another player in the same pay week (Equoria-cs5sh.1).
 *
 * The hire charge is the hire week's pay (owner q111), and the database holds one 'paid'
 * row per rider and week. When the first holder's row for this week already exists, the
 * second holder's hire adds none, so that row is what says this week is paid. A debt is
 * different: an owed ('missed') week stays with the player who owes it.
 *
 * Real DB, real hire / dismiss / pay routes (supertest), real week-end settlement and
 * owner re-run, each scoped to this file's users.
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
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { riderRefusal } from '../../../utils/competitionEntryRules.mjs';
import { settleEndedRiderPayWeek } from '../index.mjs';
import { replayRiderPayrollTx } from '../services/riderPayrollReplay.mjs';
import { getRiderPayWeekEnd, getRiderPayWeekStart, riderPayWeekKey } from '../services/riderPayWeek.mjs';

const PREFIX = 'TestFixture-riderRehirePay';
const tag = () => randomBytes(4).toString('hex');

const userIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }), 'payments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
// A pool rider has no userId, so riders are matched by name.
cleanup.add(() => prisma.rider.deleteMany({ where: { firstName: PREFIX } }), 'riders');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
afterAll(() => cleanup.run(), 30000);

async function makeUser(money) {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${t}`,
      email: `${PREFIX}-${t}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Rehire',
      lastName: 'Pay',
      level: 3,
      money,
    },
  });
  userIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

// Novice: 200 coins a week (owner ruling q226: the star level's price).
const makePoolRider = () =>
  prisma.rider.create({
    data: {
      userId: null,
      freeAgentSince: new Date(),
      firstName: PREFIX,
      lastName: `Rider-${tag()}`,
      personality: 'calm',
      starLevel: 'novice',
      // Hired before, so hiring it puts no new rider in the pool (Equoria-cs5sh.4).
      hiredAt: new Date('2026-03-01T12:00:00.000Z'),
    },
  });

const thisWeek = () => getRiderPayWeekStart(new Date());
const lastWeek = () => startOfGameDayIndex(gameDayIndex(thisWeek()) - 7);
// An instant inside NEXT pay week: settling from there settles THIS week.
const nextWeekInstant = () => new Date(getRiderPayWeekEnd(thisWeek()).getTime() + 12 * 60 * 60 * 1000);

// A supertest request is thenable, so it is never returned from an async function unsent:
// the CSRF token is fetched first and the request is sent here, with its body.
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
const pay = (token, riderId) => send('post', `/api/v1/riders/${riderId}/pay`, token);
const payStatus = token => request(app).get('/api/v1/riders/pay-status').set('Authorization', `Bearer ${token}`);

const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);
const paymentsOf = userId => prisma.riderSalaryPayment.findMany({ where: { userId }, orderBy: { id: 'asc' } });
const riderRow = id => prisma.rider.findUnique({ where: { id } });

/** A hires the pool rider and lets them go; B hires them in the same pay week. */
async function handOver({ secondMoney = 1000 } = {}) {
  const first = await makeUser(1000);
  const second = await makeUser(secondMoney);
  const rider = await makePoolRider();
  expect((await hire(first.token, rider.id)).status).toBe(201);
  expect((await dismiss(first.token, rider.id)).status).toBe(200);
  expect((await hire(second.token, rider.id)).status).toBe(201);
  return { first, second, rider };
}

describe('a rider let go and hired by another player in the same pay week (Equoria-cs5sh.1)', () => {
  it("shows the new holder's week as paid, and nothing of the old holder's debt", async () => {
    const first = await makeUser(1000);
    const second = await makeUser(1000);
    const rider = await makePoolRider();
    // The first holder still owes this rider an earlier week.
    await prisma.riderSalaryPayment.create({
      data: {
        riderId: rider.id,
        userId: first.user.id,
        amount: 200,
        weekKey: riderPayWeekKey(lastWeek()),
        paymentDate: lastWeek(),
        status: 'missed',
      },
    });
    expect((await hire(first.token, rider.id)).status).toBe(201);
    expect((await dismiss(first.token, rider.id)).status).toBe(200);
    expect((await hire(second.token, rider.id)).status).toBe(201);

    const status = await payStatus(second.token);
    expect(status.status).toBe(200);
    expect(status.body.data.riders).toEqual([
      {
        riderId: rider.id,
        weeklyFee: 200,
        owed: 0,
        owedDue: 0,
        amountDue: 200,
        paidThisWeek: true,
        canAfford: true,
        feeUnpaid: false,
      },
    ]);
    expect((await pay(second.token, rider.id)).status).toBe(409);

    // Charged exactly once, by the hire; the debt stays with the player who owes it.
    expect(await moneyOf(second.user.id)).toBe(800);
    expect(await paymentsOf(second.user.id)).toHaveLength(0);
    expect((await paymentsOf(first.user.id)).map(r => r.status).sort()).toEqual(['missed', 'paid']);
  });

  it('Pay Rider answers already paid, even when the hire took the last coins', async () => {
    const { second, rider } = await handOver({ secondMoney: 200 });

    const res = await pay(second.token, rider.id);

    expect(res.body.code).toBe('alreadyPaid');
    expect(res.status).toBe(409);
    expect(await moneyOf(second.user.id)).toBe(0);
  });

  it('the week-end settlement leaves the new holder paid up: no missed week, no notice', async () => {
    const { second, rider } = await handOver();

    const result = await settleEndedRiderPayWeek(nextWeekInstant(), { userId: second.user.id });

    expect(result).toMatchObject({ graced: 0, released: 0, errors: [] });
    const after = await riderRow(rider.id);
    expect(after.userId).toBe(second.user.id);
    expect(after.feeUnpaidSince).toBeNull();
    expect(riderRefusal({ rider: after }, second.user.id)).toBeNull();
    expect(await paymentsOf(second.user.id)).toHaveLength(0);
    expect(await prisma.notification.count({ where: { userId: second.user.id, type: 'riderFeeUnpaid' } })).toBe(0);
    expect(await moneyOf(second.user.id)).toBe(800);
  });

  it("the owner's re-run of a week-end settlement finds the week already paid", async () => {
    const { second, rider } = await handOver();

    const replayed = await prisma.$transaction(tx =>
      replayRiderPayrollTx(tx, {
        staffId: rider.id,
        userId: second.user.id,
        source: 'weeklySettlement',
        weekStart: thisWeek(),
      }),
    );

    expect(replayed.outcome).toBe('alreadyPaid');
    expect((await riderRow(rider.id)).feeUnpaidSince).toBeNull();
    expect(await paymentsOf(second.user.id)).toHaveLength(0);
  });
});
