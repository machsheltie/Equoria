/**
 * vetShownPrice.integration.test.mjs (Equoria-6ylxn.1)
 *
 * The Vet charges only the fee its button shows. A horse's fee rises as days pass
 * (Very Good 100, Good 200, Fair 300, Bad 400), so a page left open overnight could show
 * 100 and be charged 200. The request now carries `price`, the fee on the button; any
 * other price, or none, is refused with 409 `priceChanged` and the fee now, before the
 * coins, the vet date or either ledger row move.
 *
 * Real DB, real route via supertest, scoped fixtures. The race calls the real controller
 * so the only thing that can queue behind the held User row is the booking's own debit.
 * The foaling race runs the real foaling (createFoalFromPregnancy, one mare).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, horseRowLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../../utils/gameTime.mjs';
import { createFoalFromPregnancy } from '../../../horses/index.mjs';
import { bookVetAppointment } from '../controllers/vetController.mjs';

const origin = 'http://localhost:3000';
const startMoney = 5000;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

const vettedDaysAgo = days => gameCalendarDate(new Date(), -days);
const veryGoodDate = vettedDaysAgo(10); // fee 100
const goodDate = vettedDaysAgo(18); // fee 200

let user;
let token;
let horse;

const priceChanged = currentPrice => ({
  success: false,
  message: 'The price changed. The button shows the new price.',
  data: { code: 'priceChanged', currentPrice },
});

async function book(body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/vet/book-appointment')
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId: horse.id, serviceId: 'health-check', ...body });
}

const setHorse = data => prisma.horse.update({ where: { id: horse.id }, data });
const setMoney = money => prisma.user.update({ where: { id: user.id }, data: { money } });

/** Everything a booking moves: the coins, the horse, both ledger rows. */
async function everythingABookingMoves(horseId = horse.id) {
  const [owner, row, ledger] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.horse.findUnique({
      where: { id: horseId },
      select: { lastVettedDate: true, healthStatus: true, colorGeneticsTested: true },
    }),
    prisma.userTransaction.findMany({
      where: { userId: user.id },
      select: { category: true, amount: true },
      orderBy: { category: 'asc' },
    }),
  ]);
  return {
    money: Number(owner.money),
    horse: row,
    ledger: ledger.map(entry => `${entry.category}:${Number(entry.amount)}`),
  };
}

beforeAll(async () => {
  const tag = randomBytes(8).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `vetshown-${tag}@test.com`,
      username: `vetshown${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Vet',
      lastName: 'Shown',
      money: startMoney,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-VetShown-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-01-01'),
      age: 6,
      userId: user.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      lastVettedDate: veryGoodDate,
    }),
  });
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 30000);

beforeEach(async () => {
  await prisma.userTransaction.deleteMany({ where: { userId: user.id } });
  await setMoney(startMoney);
  await setHorse({
    lastVettedDate: goodDate,
    healthStatus: 'Good',
    colorGeneticsTested: false,
  });
});

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 30000);

describe('a Vet press charges only the fee its button showed', () => {
  it('shown 100, slipped to Good: refused with 200 and nothing moves; then 200 buys it', async () => {
    await setHorse({ lastVettedDate: veryGoodDate });
    const list = await request(app)
      .get('/api/v1/vet/horses')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`);
    const shown = list.body.data.find(h => h.id === horse.id).healthCheckFee;
    expect(shown).toBe(100);

    // The days pass while the page stays open.
    await setHorse({ lastVettedDate: goodDate });
    const before = await everythingABookingMoves();
    const refused = await book({ price: shown });
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual(priceChanged(200));
    expect(await everythingABookingMoves()).toEqual(before);
    expect(before.ledger).toEqual([]);

    const bought = await book({ price: refused.body.data.currentPrice });
    expect(bought.status).toBe(200);
    expect(bought.body.data.cost).toBe(200);
    const after = await everythingABookingMoves();
    expect(after.money).toBe(startMoney - 200);
    expect(after.horse.lastVettedDate).toEqual(gameCalendarDate());
    expect(after.ledger).toEqual(['vetService:200', 'vetServiceBurn:200']);
  });

  it.each([
    ['a higher price than now', { price: 300 }],
    ['no price', {}],
    ['a null price', { price: null }],
    ['the right price as text', { price: '200' }],
    ['the right price in a list', { price: [200] }],
    ['a price of true', { price: true }],
  ])('%s is refused and nothing moves', async (_label, body) => {
    const before = await everythingABookingMoves();
    const res = await book(body);
    expect(res.status).toBe(409);
    expect(res.body).toEqual(priceChanged(200));
    expect(await everythingABookingMoves()).toEqual(before);
  });

  it.each([
    ['another price', { price: 499 }],
    ['no price', {}],
  ])('the genetics panel with %s is refused and nothing moves', async (_label, body) => {
    const before = await everythingABookingMoves();
    const res = await book({ serviceId: 'genetic-testing', ...body });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(priceChanged(500));
    expect(await everythingABookingMoves()).toEqual(before);
  });

  it('a wallet that covers only the old fee hears that the price changed, not that it is short', async () => {
    await setMoney(150);
    const res = await book({ price: 100 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual(priceChanged(200));
    expect((await everythingABookingMoves()).money).toBe(150);
  });

  it('nothing left to do still wins over the price', async () => {
    await setHorse({ lastVettedDate: gameCalendarDate(), colorGeneticsTested: true });
    const before = await everythingABookingMoves();
    const vetted = await book({ price: 100 });
    expect(vetted.status).toBe(409);
    expect(vetted.body.message).toMatch(/already been vetted/);
    expect(vetted.body.data).toBeNull();
    const tested = await book({ serviceId: 'genetic-testing', price: 1 });
    expect(tested.status).toBe(409);
    expect(tested.body.message).toMatch(/already been tested/);
    expect(tested.body.data).toBeNull();
    expect(await everythingABookingMoves()).toEqual(before);
  });

  it('a fee that moves while the booking waits for the wallet is refused and rolls the debit back', async () => {
    await setHorse({ lastVettedDate: veryGoodDate });
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        res.statusCode = code;
        return res;
      },
      json(body) {
        res.body = body;
        return res;
      },
    };
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`,
    );
    const booking = bookVetAppointment(
      { user: { id: user.id }, body: { horseId: horse.id, serviceId: 'health-check', price: 100 } },
      res,
    );
    try {
      // Queued at its debit: it has read the horse at 100 and agreed the shown fee.
      await barrier.waitForQueued(1);
      await setHorse({ lastVettedDate: goodDate });
    } finally {
      await barrier.release();
    }
    await booking;

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual(priceChanged(200));
    const after = await everythingABookingMoves();
    expect(after.money).toBe(startMoney);
    expect(after.horse.lastVettedDate).toEqual(goodDate);
    expect(after.ledger).toEqual([]);
  });

  it('a mare of 21 who foals between the last fee check and the vet record is not charged', async () => {
    const makeHorse = async (label, data) =>
      prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `TestFixture-VetShown-${label}-${randomBytes(4).toString('hex')}`,
          userId: user.id,
          healthStatus: 'Good',
          lastFedDate: new Date(),
          ...data,
        }),
      });
    const sire = await makeHorse('Sire', {
      sex: 'Stallion',
      dateOfBirth: gameCalendarDate(new Date(), -8 * 365),
      age: 8,
    });
    const mare = await makeHorse('Mare', {
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -22 * 365),
      age: 22,
      lastVettedDate: goodDate,
      inFoalSinceDate: gameCalendarDate(new Date(), -7),
      pregnancySireId: sire.id,
    });
    const before = await everythingABookingMoves(mare.id);

    // The foaling clears her pregnancy, then waits to insert the foal: its sire is held here.
    const barrier = await holdLock(barrierClient, horseRowLock(sire.id));
    let foaling;
    let booking;
    try {
      foaling = Promise.allSettled([createFoalFromPregnancy({ damId: mare.id })]);
      await barrier.waitForQueued(1);
      // The booking still sees her in foal, so 200 is due, until it reaches her held row.
      booking = Promise.allSettled([book({ horseId: mare.id, price: 200 })]);
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const [foaled] = await foaling;
    const [booked] = await booking;

    expect(foaled).toMatchObject({ status: 'fulfilled', value: { foal: { damId: mare.id } } });
    expect(booked).toMatchObject({
      status: 'fulfilled',
      value: { status: 409, body: { success: false, data: null } },
    });
    expect(await everythingABookingMoves(mare.id)).toEqual(before);
    expect(before).toMatchObject({ money: startMoney, ledger: [] });
  });
});
// throwaway: run by name for Equoria-lvdh1
