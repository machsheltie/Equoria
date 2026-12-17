/**
 * activeDisciplineTypes.integration.test.mjs (Equoria-glwx5, Vol 13 row 9)
 *
 * GET /api/v1/competition/active-types/:horseId tells the owner which of the
 * (at most three) discipline types a horse is active in, so the horse page and
 * the show entry screen can name them before a fourth is refused. It reads the
 * SAME rule the entry check uses (loadActiveDisciplineTypes), so what it
 * reports must equal what the entry refusal names, and a type it lists must
 * still be enterable while a type it does not list is refused at three.
 *
 * Real HTTP (auth, CSRF) and the real DB; id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const ORIGIN = 'http://localhost:3000';
const rand = () => randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];
const riderIds = [];
const userIds = [];
let user;
let token;
let strangerToken;

async function makeUser(label) {
  const u = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `glwx5${label}-${rand()}@test.local`,
      username: `glwx5${label}${rand()}`,
      password: 'irrelevant-hash',
      firstName: 'Active',
      lastName: 'Types',
      money: 0,
    },
  });
  userIds.push(u.id);
  return u;
}

beforeAll(async () => {
  user = await makeUser('own');
  const stranger = await makeUser('str');
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  strangerToken = generateTestToken({ id: stranger.id, email: stranger.email, role: 'user' });
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
}, 60000);

afterAll(() => cleanup.run(), 60000);

async function makeShow(discipline, { showType = 'ridden' } = {}) {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-glwx5-${rand()}`,
      discipline,
      showType,
      entryFee: 0,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      runDate: future,
      closeDate: future,
      openDate: new Date(Date.now() - 60 * 1000),
      status: 'open',
      createdByUserId: user.id,
    },
  });
  showIds.push(show.id);
  return show;
}

async function makeHorse() {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-glwx5-${rand()}`,
      sex: 'Mare',
      age: 7,
      dateOfBirth: competitionDateOfBirth(7),
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      userId: user.id,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);
  return horse;
}

async function enter(showId, horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/competition/enter')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId, showId });
}

async function reportedTypes(horseId, bearer = token) {
  const res = await request(app)
    .get(`/api/v1/competition/active-types/${horseId}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${bearer}`);
  expect(res.status).toBe(200);
  return res.body.data.activeDisciplineTypes;
}

describe('GET /competition/active-types/:horseId (Equoria-glwx5)', () => {
  it('reports no types for a horse with no shows', async () => {
    const horse = await makeHorse();
    expect(await reportedTypes(horse.id)).toEqual([]);
  });

  it('reports the types entered, sorted, one per type however many shows', async () => {
    const horse = await makeHorse();
    for (const d of ['Racing', 'Dressage', 'Dressage']) {
      expect((await enter((await makeShow(d)).id, horse.id)).status).toBe(201);
    }
    expect(await reportedTypes(horse.id)).toEqual(['Dressage', 'Racing']);
  });

  it('names conformation as its own type, and drops a type once its shows have run', async () => {
    const horse = await makeHorse();
    const conformation = await makeShow('Dressage', { showType: 'conformation' });
    await prisma.showEntry.create({
      data: { showId: conformation.id, horseId: horse.id, userId: user.id, feePaid: 0 },
    });
    const racing = await makeShow('Racing');
    expect((await enter(racing.id, horse.id)).status).toBe(201);
    expect(await reportedTypes(horse.id)).toEqual(['Conformation', 'Racing']);

    await prisma.show.update({ where: { id: racing.id }, data: { status: 'completed' } });
    expect(await reportedTypes(horse.id)).toEqual(['Conformation']);

    await prisma.show.update({ where: { id: conformation.id }, data: { status: 'cancelled' } });
    expect(await reportedTypes(horse.id)).toEqual([]);
  });

  it('matches the entry rule: the reported types are the ones the refusal names, and a listed type stays enterable', async () => {
    const horse = await makeHorse();
    for (const d of ['Dressage', 'Racing', 'Show Jumping']) {
      expect((await enter((await makeShow(d)).id, horse.id)).status).toBe(201);
    }
    const types = await reportedTypes(horse.id);
    expect(types).toEqual(['Dressage', 'Racing', 'Show Jumping']);

    const refused = await enter((await makeShow('Western Pleasure')).id, horse.id);
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe('disciplineTypeLimit');
    for (const t of types) {
      expect(refused.body.message).toContain(t);
    }

    expect((await enter((await makeShow('Racing')).id, horse.id)).status).toBe(201);
    expect(await reportedTypes(horse.id)).toEqual(types);
  });

  it("does not tell a stranger what another player's horse is entered in", async () => {
    const horse = await makeHorse();
    const res = await request(app)
      .get(`/api/v1/competition/active-types/${horse.id}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(res.status).toBe(404);
  });

  it('refuses a malformed horse id', async () => {
    const res = await request(app)
      .get('/api/v1/competition/active-types/abc')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});
