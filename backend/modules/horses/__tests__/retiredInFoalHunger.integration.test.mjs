/**
 * A retired mare in foal has a hunger level (Equoria-0b6hw). She can be fed
 * (Equoria-7ho8q.6.3), so the page must show the feeding the way it does for
 * other horses: the level on the feed response and on both horse reads. Her
 * vet and displayed health still read 'retired', and so does every level of a
 * retired horse that is not in foal.
 * Real app, real JWT, real CSRF, real database, no mocks.
 *
 * Equoria-6ylxn.1 (old contract: no price was sent and today's fee was charged): a booking
 * now carries `price`, the fee its button shows (400: she is Bad). Only the requests changed.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const fixturePrefix = 'TestFixture-0b6hw';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');

let owner;
let token;
let csrf;

const get = path => request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token}`);

const feed = horseId =>
  request(app)
    .post(`/api/v1/horses/${horseId}/feed`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({});

/** A horse of this many game years, last fed ten days ago. */
async function seedHorse(name, age, extra = {}) {
  await prisma.user.update({
    where: { id: owner.id },
    data: {
      settings: {
        inventory: [{ id: 'feed-basic', itemId: 'basic', category: 'feed', name: 'Basic Feed', quantity: 10 }],
      },
    },
  });
  return createTestHorse({
    name: `${fixturePrefix}-${name}-${tag}`,
    userId: owner.id,
    sex: 'mare',
    age,
    dateOfBirth: birthDateForAge(age),
    equippedFeedType: 'basic',
    lastFedDate: new Date(Date.now() - 10 * dayMs),
    ...extra,
  });
}

/** The hunger word on the single-horse read and on the overview read. */
async function readHunger(horseId) {
  const one = await get(`/api/v1/horses/${horseId}`);
  const overview = await get(`/api/v1/horses/${horseId}/overview`);
  return [one.body.data.feedHealth, overview.body.data.feedHealth];
}

beforeAll(async () => {
  const created = await createTestUser({
    username: `${fixturePrefix}-${tag}`,
    email: `${fixturePrefix}-${tag}@example.com`,
  });
  owner = created.user;
  token = created.token;
  csrf = await fetchCsrf(app);
}, 120000);

afterAll(async () => {
  await cleanupTestData();
});

describe('hunger of a retired mare in foal (Equoria-0b6hw)', () => {
  it.each([20, 21, 25])('rises with each feeding of an in-foal mare of %i', async age => {
    const mare = await seedHorse(`mare${age}`, age, { inFoalSinceDate: new Date() });
    expect(await readHunger(mare.id)).toEqual(['Bad', 'Bad']);

    const levels = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await feed(mare.id);
      expect(res.status).toBe(200);
      levels.push(res.body.data.horse.feedHealth);
    }
    expect(levels).toEqual(['Fair', 'Good', 'Very Good', 'Excellent']);
    expect(await readHunger(mare.id)).toEqual(['Excellent', 'Excellent']);
    expect((await feed(mare.id)).status).toBe(400);
  });

  it('leaves her vet and displayed health retired', async () => {
    const mare = await seedHorse('health', 22, { inFoalSinceDate: new Date() });
    const res = await get(`/api/v1/horses/${mare.id}`);
    expect(res.body.data.vetHealth).toBe('retired');
    expect(res.body.data.displayedHealth).toBe('retired');
  });

  it('says she is fed on the vet booking response', async () => {
    await prisma.user.update({ where: { id: owner.id }, data: { money: 5000 } });
    const mare = await seedHorse('vet', 22, {
      inFoalSinceDate: new Date(),
      lastFedDate: new Date(),
      lastVettedDate: gameCalendarDate(new Date(), -40),
    });
    const res = await request(app)
      .post('/api/v1/vet/book-appointment')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: mare.id, serviceId: 'health-check', price: 400 });
    expect(res.status).toBe(200);
    expect(res.body.data.horse.feedHealth).toBe('Excellent');
  });

  it('reads retired for a horse of 21 that is not in foal', async () => {
    const horse = await seedHorse('open', 21);
    expect(await readHunger(horse.id)).toEqual(['retired', 'retired']);
  });
});
