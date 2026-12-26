/**
 * Players for the Herbalist tests (Equoria-t4ekc.1): real rows, real sign-in and CSRF. The job
 * itself is still closed, so its row and the Premium row are written directly.
 */

import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';

const origin = 'http://localhost:3000';

/** Every plant, `overrides` on top of none. */
export const plantCounts = overrides => ({
  clover: 0,
  rosehip: 0,
  raspberryLeaf: 0,
  oatSheaf: 0,
  honey: 0,
  ...overrides,
});

/** Premium that covers every date these tests use. */
const alwaysPremium = Object.freeze({
  startsAt: new Date('2026-06-01T04:00:00Z'),
  endsAt: new Date('2036-06-01T04:00:00Z'),
});

/** The plants of an answer as `{ key: quantity }`. */
export const countsOf = plants =>
  Object.fromEntries(plants.map(({ key, quantity }) => [key, quantity]));

/**
 * @param {object} cleanup - the file's createCleanupTracker()
 * @param {{ job?: string|null, premium?: {startsAt: Date, endsAt: Date}|null, money?: number,
 *   settings?: object }} [start] a Herbalist with Premium and 100 EQ unless the case says otherwise
 */
export async function herbalistPlayer(
  cleanup,
  { job = 'herbalist', premium = alwaysPremium, money = 100, settings = {} } = {},
) {
  const username = `TestFixture-t4ekc1-${randomBytes(6).toString('hex')}`;
  const { id, email } = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${username}@example.com`,
      username,
      password: 'irrelevant-hash',
      firstName: 'Herb',
      lastName: 'Gatherer',
      money,
      settings: { inventory: [], ...settings },
      ...(premium
        ? { premiumMembership: { create: { level: 1, monthsGiven: 1, ...premium } } }
        : {}),
      ...(job ? { playerJob: { create: { job, pickedAt: new Date() } } } : {}),
    },
  });
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id } }), 'user');

  const token = generateTestToken({ id, email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const signedIn = req => req.set('Authorization', `Bearer ${token}`).set('Origin', origin);
  const post = (path, body = {}, headers = {}) =>
    signedIn(request(app).post(`/api/v1${path}`))
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .set(headers)
      .send(body);

  return {
    id,
    post,
    get: path => signedIn(request(app).get(`/api/v1${path}`)),
    postWithoutCsrf: path => signedIn(request(app).post(`/api/v1${path}`)).send({}),
    gather: () => post('/herbalist/gather'),
    make: (itemId, have, price, headers) =>
      post('/herbalist/make', { itemId, have, price }, headers),

    /** Everything the Herbalist may change, read from the database. */
    async now() {
      const player = await prisma.user.findUnique({
        where: { id },
        select: { money: true, settings: true },
      });
      const rows = await prisma.userTransaction.findMany({
        where: { userId: id },
        orderBy: { category: 'asc' },
        select: { type: true, category: true, amount: true },
      });
      return {
        money: player.money,
        settings: player.settings,
        plants: player.settings.herbPlants,
        items: player.settings.inventory.map(item => item.itemId),
        ledger: rows.map(({ type, category, amount }) => [type, category, amount]),
      };
    },
  };
}
