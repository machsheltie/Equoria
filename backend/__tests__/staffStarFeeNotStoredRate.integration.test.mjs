/**
 * Rider payday and trainer session fee charge the star-level price, never a stored rate
 * (Equoria-2yb2b.3, phase 1).
 *
 * Owner ruling 2026-12-03 #3 (.claude/rules/riders-trainers.md): the current price of a
 * rider's week and a trainer's session is staffLevelFee(starLevel); the stored
 * Rider.weeklyRate and Trainer.sessionRate are retired. Owner ruling 2026-10-28 (q226)
 * already made the star price the one charged; this file proves a row hired before that,
 * whose stored rate still differs, is charged the star price once, and that payment
 * history keeps the amounts that were actually charged.
 *
 * Real DB, real routes (supertest). The stored rates are written with raw SQL when the
 * column still exists, so this file keeps passing, and keeps meaning something, after the
 * columns are dropped (it then simply has no stored rate to ignore).
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';
import { startOfGameDayIndex, gameDayIndex } from '../utils/gameTime.mjs';
import { getRiderPayWeekStart, riderPayWeekKey } from '../modules/riders/services/riderPayWeek.mjs';
import { staffLevelFee } from '../constants/staffLevels.mjs';

const TAG = randomBytes(4).toString('hex');
const PREFIX = `TestFixture-2yb2b3-${TAG}`;

// Stored rates that no star level charges: what an old row could still carry.
const oldStoredRate = 777;

const userIds = [];
const horseIds = [];
let seq = 0;

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }), 'riderPayments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }), 'marketplaceState');
cleanup.add(
  () => prisma.rider.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { firstName: PREFIX }] } }),
  'riders',
);
cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: { in: userIds } } }), 'trainers');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
afterAll(() => cleanup.run(), 60000);

async function columnExists(table, column) {
  const found = await prisma.$queryRaw`
    SELECT 1 FROM information_schema.columns
    WHERE table_name = ${table} AND column_name = ${column}`;
  return found.length > 0;
}

/** Give a row the stale stored rate an old hire carried, when the column still exists. */
async function storeOldRate(table, column, id) {
  if (await columnExists(table, column)) {
    await prisma.$executeRawUnsafe(`UPDATE "${table}" SET "${column}" = ${oldStoredRate} WHERE "id" = ${id}`);
  }
}

async function makeUser(money) {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${PREFIX}-${seq}@test.com`,
      username: `sf2b${TAG}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Star',
      lastName: 'Fee',
      level: 3,
      money,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const post = path =>
    request(app)
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const get = path => request(app).get(path).set('Authorization', `Bearer ${token}`);
  return { user, post, get };
}

const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

describe('rider payday charges the star fee, not a stored weekly rate', () => {
  it('an old advanced rider is charged 400 once; the earlier paid week keeps its stored amount', async () => {
    const { user, post, get } = await makeUser(5000);
    const rider = await prisma.rider.create({
      data: {
        userId: user.id,
        firstName: PREFIX,
        lastName: `Rider-${seq}`,
        personality: 'daring',
        starLevel: 'advanced',
      },
    });
    await storeOldRate('riders', 'weeklyRate', rider.id);

    // Last week was paid at an amount that no longer matches any star price: history.
    const lastWeek = startOfGameDayIndex(gameDayIndex(getRiderPayWeekStart(new Date())) - 7);
    const pastPayment = await prisma.riderSalaryPayment.create({
      data: {
        riderId: rider.id,
        userId: user.id,
        amount: oldStoredRate,
        weekKey: riderPayWeekKey(lastWeek),
        paymentDate: lastWeek,
        status: 'paid',
      },
    });
    const pastBefore = JSON.stringify(await prisma.riderSalaryPayment.findUnique({ where: { id: pastPayment.id } }));

    const fee = staffLevelFee('advanced');
    expect(fee).toBe(400);

    const status = await get('/api/v1/riders/pay-status');
    expect(status.status).toBe(200);
    expect(status.body.data.riders[0]).toMatchObject({ riderId: rider.id, weeklyFee: fee, amountDue: fee });

    const listed = await get(`/api/v1/riders/user/${user.id}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data[0]).toMatchObject({ id: rider.id, weeklyRate: fee });

    // Equoria-6ylxn.2 (old contract: no amount sent): the press sends the amount its button shows.
    const paid = await post(`/api/v1/riders/${rider.id}/pay`).send({ price: fee });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid).toEqual({ riderId: rider.id, amount: fee });
    expect(await moneyOf(user.id)).toBe(5000 - fee);

    const retry = await post(`/api/v1/riders/${rider.id}/pay`);
    expect(retry.status).toBe(409);
    expect(await moneyOf(user.id)).toBe(5000 - fee);

    const payments = await prisma.riderSalaryPayment.findMany({
      where: { riderId: rider.id, status: 'paid' },
      orderBy: { id: 'asc' },
    });
    expect(payments.map(p => p.amount)).toEqual([oldStoredRate, fee]);
    const pastAfter = JSON.stringify(await prisma.riderSalaryPayment.findUnique({ where: { id: pastPayment.id } }));
    expect(pastAfter).toBe(pastBefore);
  });
});

describe('hiring a rider charges and shows the star fee', () => {
  it('a rookie offer that still advertises an old 777 rate costs 100, answers 100 and lists 100', async () => {
    const { user, post, get } = await makeUser(5000);
    const marketplaceId = `mid-${TAG}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: user.id,
        staffType: 'rider',
        refreshCount: 0,
        offers: [
          {
            marketplaceId,
            firstName: PREFIX,
            lastName: `Offer-${seq}`,
            personality: 'daring',
            starLevel: 'rookie',
            weeklyRate: oldStoredRate,
            bio: 'fixture',
          },
        ],
      },
    });

    const hired = await post('/api/v1/riders/marketplace/hire').send({ marketplaceId });
    expect(hired.status).toBe(201);
    expect(hired.body.data.cost).toBe(100);
    expect(hired.body.data.rider).toMatchObject({ starLevel: 'rookie', weeklyRate: 100 });
    expect(await moneyOf(user.id)).toBe(4900);

    const listed = await get(`/api/v1/riders/user/${user.id}`);
    expect(listed.body.data[0]).toMatchObject({ starLevel: 'rookie', weeklyRate: 100 });
    const paidRows = await prisma.riderSalaryPayment.findMany({ where: { userId: user.id } });
    expect(paidRows.map(row => row.amount)).toEqual([100]);
  });
});

describe('a trainer session charges the star fee once, retried or not', () => {
  it('an old expert trainer charges 500 for the week; a retry neither trains nor charges; old fee rows are unchanged', async () => {
    const { user, post, get } = await makeUser(5000);
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${PREFIX}-horse`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(6),
        age: 6,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        trainingCooldown: null,
        userId: user.id,
      }),
    });
    horseIds.push(horse.id);
    const trainer = await prisma.trainer.create({
      data: {
        userId: user.id,
        firstName: 'Avery',
        lastName: `Star${seq}`,
        personality: 'focused',
        starLevel: 'expert',
        speciality: 'Dressage',
        bio: 'fixture',
      },
    });
    await storeOldRate('trainers', 'sessionRate', trainer.id);
    await prisma.trainerAssignment.create({
      data: { trainerId: trainer.id, horseId: horse.id, userId: user.id },
    });

    // A fee charged before the star price ruled: history that must stay as charged.
    const pastFee = await prisma.userTransaction.create({
      data: {
        userId: user.id,
        type: 'debit',
        amount: oldStoredRate,
        category: 'trainingFee',
        description: 'Training fee, an earlier week',
        balanceAfter: 5000,
        metadata: { trainerId: trainer.id },
      },
    });
    const pastBefore = JSON.stringify(await prisma.userTransaction.findUnique({ where: { id: pastFee.id } }));

    const fee = staffLevelFee('expert');
    expect(fee).toBe(500);

    const listed = await get(`/api/v1/trainers/user/${user.id}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data[0]).toMatchObject({ id: trainer.id, sessionRate: fee });

    // Equoria-6ylxn.3 (old contract: no price sent): the fee the Train button shows.
    const session = { horseId: horse.id, discipline: 'Dressage', price: fee };
    const first = await post('/api/v1/training/train').send(session);
    expect(first.status).toBe(200);
    expect(first.body.trainingFee).toBe(fee);
    expect(await moneyOf(user.id)).toBe(5000 - fee);

    const retry = await post('/api/v1/training/train').send(session);
    expect(retry.status).toBe(400);
    expect(await moneyOf(user.id)).toBe(5000 - fee);

    const charged = await prisma.userTransaction.findMany({
      where: { userId: user.id, category: 'trainingFee' },
      orderBy: { id: 'asc' },
    });
    expect(charged.map(row => row.amount)).toEqual([oldStoredRate, fee]);
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(1);
    const pastAfter = JSON.stringify(await prisma.userTransaction.findUnique({ where: { id: pastFee.id } }));
    expect(pastAfter).toBe(pastBefore);
  });
});

describe('the shared client never returns a retired staff column (Codex round-1209c)', () => {
  it('a rider or trainer row, however it is read, carries no weeklyRate, sessionRate or experience', async () => {
    const { user } = await makeUser(5000);
    const rider = await prisma.rider.create({
      data: {
        userId: user.id,
        firstName: PREFIX,
        lastName: `Shared-${seq}`,
        personality: 'daring',
        starLevel: 'rookie',
      },
    });
    const trainer = await prisma.trainer.create({
      data: {
        userId: user.id,
        firstName: PREFIX,
        lastName: `Shared-${seq}`,
        personality: 'focused',
        starLevel: 'rookie',
        speciality: 'Dressage',
        bio: 'fixture',
      },
    });
    // A create answers with every column Prisma was not told to omit; so does a find, an
    // update and a relation read. This is the client every production module imports.
    const updatedRider = await prisma.rider.update({ where: { id: rider.id }, data: { bio: 'updated' } });
    const foundTrainer = await prisma.trainer.findUnique({ where: { id: trainer.id } });
    const viaUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: { riders: true, trainers: true },
    });
    const rows = [rider, trainer, updatedRider, foundTrainer, viaUser.riders[0], viaUser.trainers[0]];
    for (const row of rows) {
      expect(row).toBeDefined();
      for (const name of ['weeklyRate', 'sessionRate', 'experience']) {
        expect(Object.keys(row)).not.toContain(name);
      }
    }
    expect(Object.keys(rider)).toContain('starLevel');
  });
});
