/**
 * A player's shortlist of horses in the Sale Catalog (Equoria-aqxv4.3, Q-DESK-1251 A):
 *   PUT and DELETE /api/v1/marketplace/shortlist/:horseId: star and unstar; twice does no harm.
 *   GET /api/v1/marketplace/shortlist?page=N: newest star first, 30 a page, the search's row.
 *   GET /api/v1/marketplace/search: `isShortlisted` on each row, for the player asking.
 * Only that player sees the list or changes it, and nothing tells a horse's owner.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { studStatuses } from '../../../constants/schema.mjs';

const PREFIX = 'TestFixture-aqxv43-shortlist';
const ORIGIN = 'http://localhost:3000';
const SECRET = 'aqxv43ShortlistSecretTrait';
const REVEALED = 'aqxv43ShortlistRevealedTrait';

const tag = () => randomBytes(6).toString('hex');

describe('Sale Catalog shortlist (Equoria-aqxv4.3)', () => {
  const cleanup = createCleanupTracker();
  let barrierClient;
  let userIds;
  let horseIds;
  let run;
  let breed;
  let viewer;
  let other;
  let seller;

  async function player(role, money = 1000) {
    const suffix = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${PREFIX}-${role}-${suffix}`,
        email: `${PREFIX}-${role}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Shortlist',
        lastName: role,
        money,
      },
    });
    userIds.push(user.id);
    return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  async function horseData({ label, ownerId = seller.user.id, ageYears = 5, ...overrides }) {
    return testHorseData(prisma, {
      name: `${PREFIX}-${run}-${label}`,
      sex: 'Stallion',
      dateOfBirth: birthDateForAge(ageYears),
      age: ageYears,
      breedId: breed.id,
      userId: ownerId,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      phenotype: { colorName: 'Standard Bay' },
      ...overrides,
    });
  }

  async function horse(spec) {
    const created = await prisma.horse.create({ data: await horseData(spec) });
    horseIds.push(created.id);
    return created;
  }

  const forSale = salePrice => ({ forSale: true, salePrice });
  const atStud = studFee => ({ studStatus: studStatuses.public, studFee });

  const get = (path, who = viewer) =>
    request(app).get(`/api/v1/marketplace/${path}`).set('Authorization', `Bearer ${who.token}`);
  const list = (query = '', who = viewer) => get(`shortlist${query}`, who);
  const search = (who = viewer) => get(`search?name=${run}&limit=100`, who);

  async function send(method, path, who, body) {
    const csrf = await fetchCsrf(app);
    const agent = request(app);
    const req = agent[method](`/api/v1/marketplace/${path}`)
      .set('Authorization', `Bearer ${who.token}`)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
    return body === undefined ? req : req.send(body);
  }
  const star = (horseId, who = viewer, body) => send('put', `shortlist/${horseId}`, who, body);
  const unstar = (horseId, who = viewer) => send('delete', `shortlist/${horseId}`, who);

  const idsOf = res => res.body.data.horses.map(row => row.id);
  const entries = who =>
    prisma.horseShortlist.findMany({ where: { userId: who.user.id }, orderBy: { horseId: 'asc' } });

  /** Star rows with set times, for tests of the order and the pages. */
  const plant = (who, horses, createdAt) =>
    prisma.horseShortlist.createMany({
      data: horses.map((h, i) => ({ userId: who.user.id, horseId: h.id, createdAt: createdAt(i) })),
    });

  beforeAll(() => {
    barrierClient = createBarrierClient();
  });

  afterAll(async () => {
    await barrierClient.$disconnect();
  });

  beforeEach(async () => {
    userIds = [];
    horseIds = [];
    run = tag();
    const own = { in: userIds };
    const mine = { in: horseIds };
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: own } }), 'notifications');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: own } }), 'transactions');
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: mine } }), 'sales');
    // A foal holds its parents in place, so the links go first.
    cleanup.add(
      () => prisma.horse.updateMany({ where: { id: mine }, data: { sireId: null, damId: null } }),
      'parent links',
    );
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: mine } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: own } }), 'users');
    breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    viewer = await player('viewer', 20000);
    other = await player('other', 20000);
    seller = await player('seller');
  });

  afterEach(async () => {
    await cleanup.run();
  });

  it("keeps a starred horse in that player's list only, and tells the owner nothing", async () => {
    const liked = await horse({ label: 'liked', ...forSale(500) });
    const before = await prisma.horse.findUnique({ where: { id: liked.id } });

    const res = await star(liked.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { horseId: liked.id, isShortlisted: true } });
    expect(idsOf(await list())).toEqual([liked.id]);
    expect(idsOf(await list('', other))).toEqual([]);
    expect(idsOf(await list('', seller))).toEqual([]);
    expect((await search(seller)).body.data.horses[0].isShortlisted).toBe(false);
    expect(await prisma.notification.count({ where: { userId: seller.user.id } })).toBe(0);
    expect(await prisma.horse.findUnique({ where: { id: liked.id } })).toEqual(before);
  });

  it('answers the same row as the search, with no hidden trait', async () => {
    const sire = await horse({ label: 'sire', ageYears: 12 });
    const dam = await horse({ label: 'dam', sex: 'Mare', ageYears: 12 });
    const liked = await horse({
      label: 'liked',
      sireId: sire.id,
      damId: dam.id,
      epigeneticModifiers: { positive: [REVEALED], negative: [], hidden: [SECRET] },
      ...forSale(3250),
      ...atStud(500),
    });
    await star(liked.id);

    const res = await list();
    const found = (await search()).body.data.horses.find(row => row.id === liked.id);

    expect(res.body.data.horses).toEqual([found]);
    expect(found).toMatchObject({
      isShortlisted: true,
      isOwnHorse: false,
      sale: { price: 3250 },
      stud: { mode: 'public', fee: 500 },
      sire: { id: sire.id, name: sire.name },
      dam: { id: dam.id, name: dam.name },
      revealedTraits: { positive: [REVEALED], negative: [] },
    });
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 30, total: 1, totalPages: 1 });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(JSON.stringify(res.body)).not.toContain('Genotype');
  });

  it("marks each search row with the asking player's own star", async () => {
    const liked = await horse({ label: 'liked' });
    const plain = await horse({ label: 'plain' });
    await star(liked.id);

    const marks = res => Object.fromEntries(res.body.data.horses.map(row => [row.id, row.isShortlisted]));

    expect(marks(await search())).toEqual({ [liked.id]: true, [plain.id]: false });
    expect(marks(await search(other))).toEqual({ [liked.id]: false, [plain.id]: false });
  });

  it('takes the player from the session, whatever the request says', async () => {
    const mine = await horse({ label: 'mine' });
    const theirs = await horse({ label: 'theirs' });
    await star(theirs.id, other);
    const claim = `userId=${other.user.id}&playerId=${other.user.id}`;

    await send('put', `shortlist/${mine.id}?${claim}`, viewer, { userId: other.user.id });
    await send('delete', `shortlist/${theirs.id}?${claim}`, viewer, { userId: other.user.id });

    expect((await entries(viewer)).map(e => e.horseId)).toEqual([mine.id]);
    expect((await entries(other)).map(e => e.horseId)).toEqual([theirs.id]);
    expect(idsOf(await list(`?${claim}`))).toEqual([mine.id]);
  });

  it('refuses a request with no session or no CSRF token', async () => {
    const liked = await horse({ label: 'liked' });
    const starred = await horse({ label: 'starred' });
    await star(starred.id);
    const path = `/api/v1/marketplace/shortlist/${liked.id}`;

    expect((await request(app).get('/api/v1/marketplace/shortlist')).status).toBe(401);
    expect((await request(app).put(path).set('Origin', ORIGIN)).status).toBe(401);
    const bearer = `Bearer ${viewer.token}`;
    const put = await request(app).put(path).set('Origin', ORIGIN).set('Authorization', bearer);
    const del = await request(app)
      .delete(`/api/v1/marketplace/shortlist/${starred.id}`)
      .set('Origin', ORIGIN)
      .set('Authorization', bearer);

    expect([put.status, del.status]).toEqual([403, 403]);
    expect((await entries(viewer)).map(e => e.horseId)).toEqual([starred.id]);
  });

  it('adds once however often it is pressed, and keeps the first place', async () => {
    const first = await horse({ label: 'first' });
    const second = await horse({ label: 'second' });
    await star(first.id);
    await star(second.id);
    const [planted] = await entries(viewer);

    const again = await star(first.id);

    expect(again.status).toBe(200);
    expect(again.body.data).toEqual({ horseId: first.id, isShortlisted: true });
    expect(await entries(viewer)).toHaveLength(2);
    expect((await entries(viewer))[0]).toEqual(planted);
    expect(idsOf(await list())).toEqual([second.id, first.id]);
  });

  it('removes without complaint what is already gone or was never there', async () => {
    const liked = await horse({ label: 'liked' });
    await star(liked.id);
    const gone = { success: true, data: { horseId: liked.id, isShortlisted: false } };

    const first = await unstar(liked.id);
    const second = await unstar(liked.id);
    const never = await unstar(2147483647);

    expect([first.status, second.status, never.status]).toEqual([200, 200, 200]);
    expect(first.body).toEqual(gone);
    expect(second.body).toEqual(gone);
    expect(await entries(viewer)).toEqual([]);
  });

  /**
   * Runs both requests while `lock` is held, waits until the database reports both queued
   * behind it, then lets them go.
   */
  async function together(lock, first, second) {
    const barrier = await openRowLockBarrier(barrierClient, lock);
    let released = false;
    try {
      const inFlight = Promise.all([first(), second()]);
      await waitForBlockedSessions(barrierClient, barrier.pid, 2);
      released = true;
      await barrier.release();
      return await inFlight;
    } finally {
      if (!released) {
        await barrier.release();
      }
    }
  }

  it('adds one star when the same player presses twice at once', async () => {
    const liked = await horse({ label: 'liked' });

    // The star's foreign key waits for the horse's row, so both requests are mid-write.
    const results = await together(
      tx => tx.$queryRaw`SELECT id FROM horses WHERE id = ${liked.id} FOR UPDATE`,
      () => star(liked.id),
      () => star(liked.id),
    );

    expect(results.map(r => r.status)).toEqual([200, 200]);
    expect(await entries(viewer)).toHaveLength(1);
  });

  it('removes one star when the same player removes it twice at once', async () => {
    const liked = await horse({ label: 'liked' });
    await star(liked.id);

    const results = await together(
      tx => tx.$queryRaw`
        SELECT "horseId" FROM horse_shortlists
        WHERE "userId" = ${viewer.user.id} AND "horseId" = ${liked.id} FOR UPDATE`,
      () => unstar(liked.id),
      () => unstar(liked.id),
    );

    expect(results.map(r => r.status)).toEqual([200, 200]);
    expect(await entries(viewer)).toEqual([]);
  });

  it('lists the newest star first, and the higher horse number first at the same time', async () => {
    const horses = [];
    for (const label of ['a', 'b', 'c']) {
      horses.push(await horse({ label }));
    }
    const [a, b, c] = horses;
    const times = ['2026-03-02T00:00:00Z', '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z'];
    await plant(viewer, horses, i => new Date(times[i]));

    expect(idsOf(await list())).toEqual([a.id, c.id, b.id]);
  });

  it('turns 30 a page and counts the whole list', async () => {
    const horses = await prisma.horse.createManyAndReturn({
      data: await Promise.all(Array.from({ length: 31 }, (_, i) => horseData({ label: `many${i}` }))),
      select: { id: true },
    });
    horseIds.push(...horses.map(h => h.id));
    await plant(viewer, horses, i => new Date(Date.UTC(2026, 0, 1, 0, 0, i)));
    const newestFirst = horses.map(h => h.id).reverse();

    const first = await list();
    const second = await list('?page=2');
    const third = await list('?page=3');

    expect(idsOf(first)).toEqual(newestFirst.slice(0, 30));
    expect(idsOf(second)).toEqual(newestFirst.slice(30));
    expect(idsOf(third)).toEqual([]);
    expect(first.body.data.pagination).toEqual({ page: 1, limit: 30, total: 31, totalPages: 2 });
    expect(second.body.data.pagination).toEqual({ page: 2, limit: 30, total: 31, totalPages: 2 });
    expect((await list('?page=0')).body.data.pagination.page).toBe(1);
  });

  it.each(['page=abc', 'page=-1', 'page=1&page=2', 'page=1000001'])('refuses %s with a 400', async query => {
    expect((await list(`?${query}`)).status).toBe(400);
  });

  it.each(['abc', '0', '-1', '1.5', '2147483648'])('refuses horse number %s with a 400', async horseId => {
    expect([(await star(horseId)).status, (await unstar(horseId)).status]).toEqual([400, 400]);
  });

  it('refuses a horse of the player, a horse that does not exist and one with no owner', async () => {
    const own = await horse({ label: 'own', ownerId: viewer.user.id });
    const ownerless = await horse({ label: 'ownerless', ownerId: null });

    const mine = await star(own.id);
    const missing = await star(2147483647);
    const nobodys = await star(ownerless.id);

    expect([mine.status, mine.body.code]).toEqual([400, 'shortlistOwnHorse']);
    expect([missing.status, missing.body.code]).toEqual([404, 'shortlistHorse']);
    expect([nobodys.status, nobodys.body.code]).toEqual([404, 'shortlistHorse']);
    expect(await entries(viewer)).toEqual([]);
  });

  describe('a starred horse that changes', () => {
    const rowOf = async horseId => (await list()).body.data.horses.find(row => row.id === horseId);

    it('stays without a price when it is taken off sale or off stud', async () => {
      const sold = await horse({ label: 'withdrawn', ...forSale(700) });
      const stud = await horse({ label: 'stud', ...atStud(300) });
      await star(sold.id);
      await star(stud.id);

      expect((await send('delete', `list/${sold.id}`, seller)).status).toBe(200);
      await prisma.horse.update({
        where: { id: stud.id },
        data: { studStatus: studStatuses.none, studFee: 0 },
      });

      expect(await rowOf(sold.id)).toMatchObject({ sale: null, stud: null });
      expect(await rowOf(stud.id)).toMatchObject({ sale: null, stud: null });
      expect((await list()).body.data.pagination.total).toBe(2);
    });

    it('stays when another player buys it, under its new owner', async () => {
      const liked = await horse({ label: 'bought', sex: 'Mare', ...forSale(700) });
      await star(liked.id);

      expect((await send('post', `buy/${liked.id}`, other, { price: 700 })).status).toBe(200);

      expect(await rowOf(liked.id)).toMatchObject({
        sale: null,
        isOwnHorse: false,
        owner: { username: other.user.username },
      });
    });

    it('stays when the player buys it, and says the horse is theirs', async () => {
      const liked = await horse({ label: 'mineNow', sex: 'Mare', ...forSale(700) });
      await star(liked.id);

      expect((await send('post', `buy/${liked.id}`, viewer, { price: 700 })).status).toBe(200);

      expect(await rowOf(liked.id)).toMatchObject({ sale: null, isOwnHorse: true });
      expect((await unstar(liked.id)).status).toBe(200);
      expect(idsOf(await list())).toEqual([]);
    });

    it('leaves the list and the count when it has no owner, and can still be removed', async () => {
      const liked = await horse({ label: 'left' });
      const kept = await horse({ label: 'kept' });
      await star(liked.id);
      await star(kept.id);

      await prisma.horse.update({ where: { id: liked.id }, data: { userId: null } });

      const res = await list();
      expect(idsOf(res)).toEqual([kept.id]);
      expect(res.body.data.pagination.total).toBe(1);
      expect((await unstar(liked.id)).status).toBe(200);
      expect((await entries(viewer)).map(e => e.horseId)).toEqual([kept.id]);
    });

    it('takes its star with it when the horse is deleted', async () => {
      const liked = await horse({ label: 'deleted' });
      await star(liked.id);

      await prisma.horse.delete({ where: { id: liked.id } });

      expect(await entries(viewer)).toEqual([]);
      expect((await list()).body.data.pagination.total).toBe(0);
      expect((await star(liked.id)).status).toBe(404);
    });
  });
});
