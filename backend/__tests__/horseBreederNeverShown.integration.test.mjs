/**
 * Who bred a horse is written once, at its birth, and no player ever sees it (Equoria-xx1rz,
 * owner ruling Q-DESK-852 C). The birth itself is in
 * modules/horses/__tests__/foalingOwnerAtBirth.integration.test.mjs.
 *
 * Real app, real database, real auth; fixtures are this file's own.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { cleanupTestData, createTestHorse, createTestUser } from '../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { createStarterHorseForNewUser } from '../modules/auth/services/onboardingService.mjs';
import { createHorse } from '../modules/horses/services/horseCreation.mjs';
import { createHorseFromRequest } from '../modules/horses/services/createHorseService.mjs';

const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-xx1rzShown-${tag}`;
const origin = 'http://localhost:3000';
const price = 700;

const cleanup = createCleanupTracker();
const people = {};
const horses = {};
let morganId;

const person = async label => {
  people[label] = await createTestUser({
    username: `${prefix}-${label}`,
    email: `${prefix}-${label}@example.com`,
    money: 100000,
    settings: { inventory: [{ id: 'feed-elite', itemId: 'elite', category: 'feed', name: 'Elite Feed', quantity: 5 }] },
  });
  return people[label];
};
const breederOf = async id => (await prisma.horse.findUnique({ where: { id }, select: { breederId: true } })).breederId;

const get = (path, as) =>
  request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${people[as].token}`).set('Origin', origin);

async function send(method, path, as, body = {}) {
  const csrf = await fetchCsrf(app);
  const call = request(app)[method](`/api/v1${path}`);
  return call
    .set('Origin', origin)
    .set('Authorization', `Bearer ${people[as].token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

/** The breeder is a third player, met nowhere else, so their id in an answer can only be the breeder. */
function expectNoBreeder(body) {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/breederId|"breeder"|horsesBred/);
  expect(text).not.toContain(people.breeder.user.id);
  expect(text).not.toContain(people.breeder.user.username);
}

beforeAll(async () => {
  for (const label of ['breeder', 'owner', 'buyer', 'newcomer']) {
    await person(label);
  }
  morganId = (await prisma.breed.findUniqueOrThrow({ where: { name: 'Morgan' }, select: { id: true } })).id;
  const own = { userId: people.owner.user.id };
  const byThem = { breeder: { connect: { id: people.breeder.user.id } } };
  horses.sire = await createTestHorse({ name: `${prefix}-sire`, sex: 'Stallion', ...own, ...byThem });
  horses.dam = await createTestHorse({ name: `${prefix}-dam`, ...own, ...byThem });
  const parents = { sire: { connect: { id: horses.sire.id } }, dam: { connect: { id: horses.dam.id } } };
  const child = { ...own, ...byThem, ...parents };
  horses.bred = await createTestHorse({ name: `${prefix}-bred`, equippedFeedType: 'elite', ...child });
  horses.foal = await createTestHorse({ name: `${prefix}-foal`, age: 1, ...child });
  const listed = { forSale: true, salePrice: price, ...child };
  horses.listed = await createTestHorse({ name: `${prefix}-listed`, ...listed });
  horses.sold = await createTestHorse({ name: `${prefix}-sold`, ...listed });
}, 120000);

cleanup.add(() => {
  const ids = Object.values(people).map(({ user }) => user.id);
  return prisma.horseSale.deleteMany({ where: { sellerId: { in: ids } } });
}, 'sales');
cleanup.add(() => cleanupTestData(), 'players and horses');
afterAll(() => cleanup.run(), 60000);

describe('who bred a horse', () => {
  it('is stored by createHorse when it is given, and a horse made without one has none', async () => {
    const born = { age: 3, dateOfBirth: birthDateForAge(3) };
    const made = { name: `${prefix}-made`, breedId: morganId, sex: 'Mare', userId: people.owner.user.id, ...born };
    const withOne = await createHorse({ ...made, breederId: people.breeder.user.id });
    const without = await createHorse(made);
    expect(await breederOf(withOne.id)).toBe(people.breeder.user.id);
    expect(await breederOf(without.id)).toBeNull();
    expectNoBreeder(withOne);
  });

  it('stays the same when the horse is sold, and the sale does not show it', async () => {
    const bought = await send('post', `/marketplace/buy/${horses.sold.id}`, 'buyer');
    expect(bought.status).toBe(200);
    expectNoBreeder(bought.body);
    const now = await prisma.horse.findUnique({
      where: { id: horses.sold.id },
      select: { userId: true, breederId: true },
    });
    expect(now).toEqual({ userId: people.buyer.user.id, breederId: people.breeder.user.id });
    for (const side of ['owner', 'buyer']) {
      const history = await get('/marketplace/history', side);
      expect(history.status).toBe(200);
      expect(JSON.stringify(history.body)).toContain(horses.sold.name);
      expectNoBreeder(history.body);
    }
  });

  it('is nobody for a starter horse', async () => {
    const { user } = people.newcomer;
    await createStarterHorseForNewUser(user, { breedName: 'Morgan' });
    const starters = await prisma.horse.findMany({ where: { userId: user.id }, select: { breederId: true } });
    expect(starters).toEqual([{ breederId: null }]);
  });

  it('is nobody for a Horse Trader horse', async () => {
    const res = await send('post', '/marketplace/store/buy', 'buyer', { breedId: morganId, sex: 'Mare' });
    expect(res.status).toBe(201);
    expect(await breederOf(res.body.data.horse.id)).toBeNull();
    expect(JSON.stringify(res.body)).not.toMatch(/breeder/i);
  });

  it('cannot be named in a request for a horse', async () => {
    const { user } = people.owner;
    const asked = { name: `${prefix}-asked`, breedId: morganId, age: 3, sex: 'Mare', breederId: user.id };
    const { status, body } = await createHorseFromRequest(asked, user.id);
    expect(status).toBe(201);
    expect(await breederOf(body.data.id)).toBeNull();
  });
});

describe('no answer to a player shows who bred a horse', () => {
  // Who asks, for what, and the horse the answer must hold for the check to mean anything.
  const answers = [
    ['owner', () => '/horses?limit=200', 'bred'],
    ['owner', () => `/horses/${horses.bred.id}`, 'bred'],
    ['buyer', () => `/horses/${horses.bred.id}/visit`, 'bred'],
    ['owner', () => `/horses/${horses.bred.id}/pedigree`, 'dam'],
    ['buyer', () => `/horses/${horses.bred.id}/pedigree`, 'dam'],
    ['owner', () => `/horses/${horses.dam.id}/offspring`, 'bred'],
    ['owner', () => `/horses/${horses.bred.id}/genetics`],
    ['owner', () => `/horses/${horses.bred.id}/conformation`],
    ['owner', () => `/horses/${horses.bred.id}/gaits`],
    ['owner', () => `/horses/${horses.bred.id}/xp`],
    ['owner', () => `/horses/${horses.bred.id}/prestige`],
    ['owner', () => `/horses/${horses.bred.id}/competition-history`],
    ['owner', () => `/horses/${horses.bred.id}/equippable`],
    ['owner', () => `/horses/${horses.foal.id}/birth-card`],
    ['owner', () => `/foals/${horses.foal.id}`, 'foal'],
    ['owner', () => `/foals/${horses.foal.id}/development`],
    ['owner', () => `/training/trainable/${people.owner.user.id}`, 'bred'],
    ['owner', () => `/training/status/${horses.bred.id}`],
    ['owner', () => `/traits/horse/${horses.bred.id}`],
    ['owner', () => '/vet/horses', 'bred'],
    ['owner', () => '/farrier/horses', 'bred'],
    ['owner', () => '/marketplace/my-listings', 'listed'],
    ['buyer', () => `/marketplace/search?name=${prefix}-listed`, 'listed'],
    ['buyer', () => `/users/public/${people.owner.user.username}`],
    ['owner', () => `/users/${people.owner.user.id}/progress`],
    ['owner', () => `/users/${people.owner.user.id}/activity`],
    ['owner', () => `/leaderboards/horse/${horses.bred.id}`],
    ['owner', () => '/stable-home'],
    ['owner', () => '/custom-barns'],
    ['owner', () => '/while-you-were-gone'],
    ['owner', () => '/grooms/care/ungroomed-today'],
  ];

  it.each(answers.map(([as, path, holds]) => [`GET ${String(path).slice(6)}, asked by the ${as}`, as, path, holds]))(
    '%s',
    async (_label, as, path, holds) => {
      const res = await get(path(), as);
      expect(res.status).toBe(200);
      if (holds) {
        expect(JSON.stringify(res.body)).toContain(horses[holds].name);
      }
      expectNoBreeder(res.body);
    },
  );

  it('POST /horses/:id/feed', async () => {
    const res = await send('post', `/horses/${horses.bred.id}/feed`, 'owner');
    expect(res.status).toBe(200);
    expect(res.body.data.horse.id).toBe(horses.bred.id);
    expectNoBreeder(res.body);
  });

  it('and each horse asked about does have one', async () => {
    for (const horse of Object.values(horses)) {
      expect(await breederOf(horse.id)).toBe(people.breeder.user.id);
    }
  });
});
