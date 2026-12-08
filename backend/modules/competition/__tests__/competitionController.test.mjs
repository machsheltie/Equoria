/**
 * competitionRoutes integration tests (Equoria-rr7 coverage sprint).
 *
 * Covers: list, disciplines, show results, horse results, eligibility, enter.
 * Routes are mounted at /api/v1/competition in authRouter.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData, createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  competitionDateOfBirth,
  giveEligibleRider,
  healthyAndFed,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';

const ORIGIN = 'http://localhost:3000';

let user;
let token;
let horse;
let show;
const extraShowIds = [];
const extraHorseIds = [];
const riderIds = [];
const cleanup = createCleanupTracker();

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-1ohys). FK order: results -> shows ->
  // horse -> user (Horse.userId is onDelete:Restrict, so the owned horse MUST
  // be deleted before its owner). A cleanup failure now fails the suite so a
  // leaked fixture surfaces at the source instead of a swallowed catch. The
  // competitionResult sweep is retained (defensive, scoped) even though this
  // suite no longer creates one — the show-results GET path could persist rows
  // in other runs, and a scoped delete is harmless when there are none.
  cleanup.add(
    () =>
      prisma.competitionResult.deleteMany({
        where: { OR: [{ horseId: horse?.id ?? -1 }, { showId: show?.id ?? -1 }] },
      }),
    'competitionResult',
  );
  cleanup.add(
    () => (extraShowIds.length ? prisma.show.deleteMany({ where: { id: { in: extraShowIds } } }) : undefined),
    'extraShows',
  );
  cleanup.add(() => prisma.show.delete({ where: { id: show.id } }), 'show');
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(
    () => (extraHorseIds.length ? prisma.horse.deleteMany({ where: { id: { in: extraHorseIds } } }) : undefined),
    'extraHorses',
  );
  cleanup.add(
    () => (riderIds.length ? prisma.rider.deleteMany({ where: { id: { in: riderIds } } }) : undefined),
    'riders',
  );
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `competition-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `competition${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'Competition',
      lastName: 'Tester',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-CompetitionHorse-${Date.now()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2021-01-01'),
      age: 4,
      userId: user.id,
    }),
  });

  show = await prisma.show.create({
    data: {
      name: `TestFixture-CompetitionShow-${Date.now()}`,
      discipline: 'Dressage',
      runDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      prize: 5000,
      entryFee: 100,
      levelMin: 1,
      levelMax: 10,
      status: 'open',
    },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

// ─── GET /api/v1/competition ─────────────────────────────────────────────────────

describe('GET /api/v1/competition', () => {
  it('returns 200 with list of open competitions for authenticated user', async () => {
    const res = await request(app)
      .get('/api/v1/competition')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/competition').set('Origin', ORIGIN);
    expect(res.status).toBe(401);
  });
});

// ─── GET /api/v1/competition/disciplines ────────────────────────────────────────

describe('GET /api/v1/competition/disciplines', () => {
  it('returns 200 with disciplines list for authenticated user', async () => {
    const res = await request(app)
      .get('/api/v1/competition/disciplines')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.disciplines)).toBe(true);
    expect(res.body.data.disciplines.length).toBeGreaterThan(0);
    expect(typeof res.body.data.total).toBe('number');
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/competition/disciplines').set('Origin', ORIGIN);
    expect(res.status).toBe(401);
  });
});

// ─── GET /api/v1/competition/show/:showId/results ───────────────────────────────

describe('GET /api/v1/competition/show/:showId/results', () => {
  it('returns 200 with results for valid show id', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/show/${show.id}/results`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.results)).toBe(true);
    expect(res.body.showId).toBe(show.id);
  });

  it('returns 200 with empty results for show with no entries', async () => {
    const emptyShow = await prisma.show.create({
      data: {
        name: `TestFixture-EmptyShow-${Date.now()}`,
        discipline: 'Dressage',
        runDate: new Date(),
        prize: 1000,
        entryFee: 50,
        levelMin: 1,
        levelMax: 10,
        status: 'open',
      },
    });
    // Register for scoped, fail-loud cleanup in afterAll (Equoria-1ohys) instead
    // of a swallowed inline delete.
    extraShowIds.push(emptyShow.id);

    const res = await request(app)
      .get(`/api/v1/competition/show/${emptyShow.id}/results`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
  });

  it('returns 400 for invalid show id format', async () => {
    const res = await request(app)
      .get('/api/v1/competition/show/not-a-number/results')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  // Equoria-mp5su (review F1): a show id above the Postgres Int range reached
  // Prisma and answered 500.
  it('returns 400 when showId is above the Postgres Int range', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/show/${maxPostgresInt + 1}/results`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Invalid show ID' });
  });

  it('accepts the top of the Int range as a show id (no such show, no results)', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/show/${maxPostgresInt}/results`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, showId: maxPostgresInt, results: [], show: null });
  });
});

// ─── GET /api/v1/competition/show/:showId/entries ───────────────────────────────

describe('GET /api/v1/competition/show/:showId/entries', () => {
  // Equoria-mp5su (review F2): the validator had no upper bound, so a show id
  // above the Postgres Int range reached Prisma and answered 500.
  it('returns 400 when showId is above the Postgres Int range', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/show/${maxPostgresInt + 1}/entries`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Invalid show ID' });
    expect(res.body.errors.map(e => e.path)).toEqual(['showId']);
  });

  it('accepts the top of the Int range as a show id (404 when no such show)', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/show/${maxPostgresInt}/entries`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Show not found' });
  });
});

// ─── GET /api/v1/competition/eligibility/:horseId/:discipline ───────────────────
describe('GET /api/v1/competition/eligibility/:horseId/:discipline', () => {
  it('returns 200 with eligibility for owned horse and valid discipline', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/eligibility/${horse.id}/Dressage`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.horseId).toBe(horse.id);
    expect(res.body.data.discipline).toBe('Dressage');
    expect(res.body.data.eligibility).toBeDefined();
  });

  it('returns 404 for horse not owned by user', async () => {
    const res = await request(app)
      .get('/api/v1/competition/eligibility/999999999/Dressage')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it('returns 400 for invalid discipline', async () => {
    const res = await request(app)
      .get(`/api/v1/competition/eligibility/${horse.id}/InvalidDisciplineXYZ`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get(`/api/v1/competition/eligibility/${horse.id}/Dressage`).set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/v1/competition/enter ─────────────────────────────────────────────

describe('POST /api/v1/competition/enter', () => {
  it('returns 400 when required fields are missing', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 when horseId does not belong to user', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: 999999999, showId: show.id });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 when showId does not exist', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: 999999999 });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  // Equoria-mp5su: a show id above the Postgres Int range reached Prisma and
  // answered 500; validation now refuses it as it refuses any bad show id.
  it('returns 400 when showId is above the Postgres Int range', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: maxPostgresInt + 1 });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Validation failed' });
    expect(res.body.errors.map(e => e.path)).toEqual(['showId']);
  });

  it('accepts the top of the Int range as a show id (404 when no such show)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: maxPostgresInt });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, code: 'showNotFound' });
  });

  // Equoria-mp5su (review F3): express-validator accepted a numeric string id
  // without coercing it, so the string reached Prisma ("Expected Int, provided
  // String") and answered 500. A body that carries the ids as text must enter
  // exactly as the numbers do.
  async function eligibleEntryFixture() {
    const entrant = await createTestHorse(
      prisma,
      {
        name: `TestFixture-CompetitionTextId-${randomBytes(4).toString('hex')}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(),
        age: 7,
        userId: user.id,
        ...healthyAndFed(),
      },
      extraHorseIds,
    );
    await giveEligibleRider(prisma, { horseId: entrant.id, userId: user.id }, riderIds);
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const freeShow = await prisma.show.create({
      data: {
        name: `TestFixture-CompetitionTextIdShow-${randomBytes(4).toString('hex')}`,
        discipline: 'Dressage',
        entryFee: 0,
        prize: 0,
        levelMin: 1,
        levelMax: 999,
        runDate: future,
        closeDate: future,
        openDate: new Date(Date.now() - 60 * 1000),
        status: 'open',
      },
    });
    extraShowIds.push(freeShow.id);
    return { entrant, freeShow };
  }

  async function postEntry(body) {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    return request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  }

  async function expectEntered(res, entrant, freeShow) {
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ horseId: entrant.id, showId: freeShow.id, entryFee: 0 });
    const rows = await prisma.showEntry.findMany({
      where: { showId: freeShow.id },
      select: { horseId: true, userId: true },
    });
    expect(rows).toEqual([{ horseId: entrant.id, userId: user.id }]);
  }

  it('enters a horse when the body carries showId as a numeric string', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: entrant.id, showId: String(freeShow.id) });
    await expectEntered(res, entrant, freeShow);
  });

  it('enters a horse when the body carries horseId as a numeric string', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: String(entrant.id), showId: freeShow.id });
    await expectEntered(res, entrant, freeShow);
  });

  it('enters a horse when the body carries both ids as numbers (control)', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: entrant.id, showId: freeShow.id });
    await expectEntered(res, entrant, freeShow);
  });

  // Equoria-mp5su (review G1): express-validator ran isInt on each element of
  // an array and toInt mapped over it, so showId [5] or ["5"] passed
  // validation, reached prisma.show.findUnique({ where: { id: [5] } }) and
  // answered 500. A body id must be one value, never a list.
  async function expectNotEntered(freeShow) {
    const rows = await prisma.showEntry.findMany({ where: { showId: freeShow.id } });
    expect(rows).toEqual([]);
  }

  it('returns 400 when showId is an array of numbers', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: entrant.id, showId: [freeShow.id] });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Validation failed' });
    expect(res.body.errors.map(e => e.path)).toEqual(['showId']);
    await expectNotEntered(freeShow);
  });

  it('returns 400 when showId is an array of numeric strings', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: entrant.id, showId: [String(freeShow.id)] });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Validation failed' });
    expect(res.body.errors.map(e => e.path)).toEqual(['showId']);
    await expectNotEntered(freeShow);
  });

  // horseId is the same shape of input; requireOwnership already refuses a
  // non-scalar id before any query, so it never reached Prisma.
  it('returns 400 when horseId is an array', async () => {
    const { entrant, freeShow } = await eligibleEntryFixture();
    const res = await postEntry({ horseId: [entrant.id], showId: freeShow.id });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Invalid horse ID' });
    await expectNotEntered(freeShow);
  });

  it('returns 401 without auth', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: show.id });

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/v1/competition/enter-show (removed — 410 Gone, Equoria-kacla) ─────
//
// The legacy instant enter-and-run path was removed: it returned competition
// results synchronously, contradicting the 7-day deferred model (nx8t1).
// Auth still runs first (so unauth → 401); for an authenticated caller the
// handler returns 410 unconditionally (no validation/ownership branch — the
// endpoint no longer does any work). Migrated, not skipped (CLAUDE.md).

describe('POST /api/v1/competition/enter-show (removed — 410 Gone)', () => {
  it('returns 410 Gone for an authenticated caller (no instant enter-and-run)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter-show')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});

    expect(res.status).toBe(410);
    expect(res.body.success).toBe(false);
    expect(res.body.results).toBeUndefined();
    expect(String(res.body.message)).toMatch(/7-day|deferred|\/api\/shows/i);
  });

  it('returns 410 Gone even with valid-looking body (endpoint removed)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter-show')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ showId: show.id, horseIds: [horse.id] });

    expect(res.status).toBe(410);
    expect(res.body.success).toBe(false);
    expect(res.body.results).toBeUndefined();
  });

  it('returns 401 without auth (auth gate runs before the deprecation handler)', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/competition/enter-show')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ showId: show.id, horseIds: [horse.id] });

    expect(res.status).toBe(401);
  });
});
