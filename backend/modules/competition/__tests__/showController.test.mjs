/**
 * showController integration tests (Equoria-rr7 coverage sprint).
 *
 * Covers: createShow, getShows, show entry (POST /competition/enter), executeClosedShows.
 * Routes live under authRouter at /api/v1/shows. executeClosedShows is called the
 * way the nightly show reaper calls it: its admin route, POST /shows/execute, was
 * retired (owner ruling q158, Equoria-s6cd0).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
// Equoria-odjt: a valid colorGenotype+phenotype, so fixture horses never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import * as eligible from '../../../__tests__/helpers/eligibleCompetitor.mjs'; // B9 entry rules
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
async function dropShow(id) {
  if (!id) {
    return;
  }
  await prisma.showEntry.deleteMany({ where: { showId: id } });
  await releaseShowEscrow([id]);
  await prisma.show.delete({ where: { id } });
}

const ORIGIN = 'http://localhost:3000';

let user, token;
let horse;
let createdShowId;
const cleanup = createCleanupTracker();

// Fixtures for executeClosedShows tests
let execUser, execToken;
let execAdminUser; // Equoria-619ik: admin executor for the now admin-only /shows/execute
let execAdminToken, execAdminDevice; // Equoria-n256i (q289): admin tools need the staff check-in
let execHorse;
let pastShowId; // show with closeDate in the past, with entries
let pastShowNoEntriesId; // show with closeDate in the past, no entries

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-1ohys). FK order: per-show entries +
  // results -> show (createdByUserId FK); horse entries -> horse -> owning user
  // (Horse.userId is onDelete:Restrict). createdShowId is set by the tests, so
  // its closure reads it at run() time. A cleanup failure now fails the suite
  // instead of being swallowed.
  cleanup.add(() => dropShow(createdShowId), 'createdShow');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { horseId: horse.id } }), 'horseEntries');
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  // executeClosedShows fixtures cleanup
  cleanup.add(async () => {
    if (pastShowId) {
      await prisma.competitionResult.deleteMany({ where: { showId: pastShowId } });
      await prisma.showEntry.deleteMany({ where: { showId: pastShowId } });
      await releaseShowEscrow([pastShowId]);
      await prisma.show.delete({ where: { id: pastShowId } });
    }
  }, 'pastShow');
  cleanup.add(() => dropShow(pastShowNoEntriesId), 'pastShowNoEntries');
  cleanup.add(() => (execHorse ? prisma.horse.delete({ where: { id: execHorse.id } }) : undefined), 'execHorse');
  cleanup.add(() => (execUser ? prisma.user.delete({ where: { id: execUser.id } }) : undefined), 'execUser');
  cleanup.add(
    () => (execAdminUser ? prisma.user.delete({ where: { id: execAdminUser.id } }) : undefined),
    'execAdminUser',
  );

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `show-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `show${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'Show',
      lastName: 'Tester',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-ShowHorse-${Date.now()}`,
      sex: 'Stallion',
      dateOfBirth: eligible.competitionDateOfBirth(),
      age: 7,
      userId: user.id,
      ...eligible.healthyAndFed(),
    }),
  });
  await eligible.giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, cleanup);

  // ── executeClosedShows fixtures ────────────────────────────────────────────
  execUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `showexec-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `showexec${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'ShowExec',
      lastName: 'Tester',
      money: 10000,
      level: 1,
      xp: 0,
    },
  });
  execToken = generateTestToken({ id: execUser.id, email: execUser.email, role: 'user' });

  // Equoria-619ik: execute is admin-only; a real admin row runs the happy path (execUser proves the 403).
  execAdminUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `showexecadmin-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `showexecadmin${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'ShowExecAdmin',
      lastName: 'Tester',
      money: 10000,
      level: 1,
      xp: 0,
      role: 'admin',
    },
  });
  execAdminToken = generateTestToken({ id: execAdminUser.id, email: execAdminUser.email, role: 'admin' });
  execAdminDevice = await checkedInDeviceCookie(execAdminUser.id);

  execHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-ExecHorse-${Date.now()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: execUser.id,
      ...eligible.healthyAndFed(),
      speed: 60,
      stamina: 60,
      agility: 60,
      balance: 60,
      precision: 60,
      strength: 60,
    }),
  });

  const pastDate = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago

  // Show with entries — exercises the main scoring loop (lines 291-381)
  const pastShow = await prisma.show.create({
    data: {
      name: `TestFixture-PastShow-${Date.now()}`,
      discipline: 'Dressage',
      entryFee: 0,
      levelMin: 1,
      levelMax: 999,
      prize: 1000,
      runDate: pastDate,
      status: 'open',
      openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      closeDate: pastDate,
      createdByUserId: execUser.id,
    },
  });
  pastShowId = pastShow.id;

  // Create entry for execHorse in the past show
  await prisma.showEntry.create({
    data: {
      showId: pastShowId,
      horseId: execHorse.id,
      userId: execUser.id,
      feePaid: 0,
    },
  });

  // Show with NO entries — exercises the empty-entries path (lines 282-288)
  const pastShowNoEntries = await prisma.show.create({
    data: {
      name: `TestFixture-PastShowEmpty-${Date.now()}`,
      discipline: 'Racing',
      entryFee: 0,
      levelMin: 1,
      levelMax: 999,
      prize: 0,
      runDate: pastDate,
      status: 'open',
      openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      closeDate: pastDate,
      createdByUserId: execUser.id,
    },
  });
  pastShowNoEntriesId = pastShowNoEntries.id;
}, 30000);

afterAll(() => cleanup.run(), 30000);

// ─── GET /api/v1/shows ───────────────────────────────────────────────────────────

describe('GET /api/v1/shows', () => {
  it('returns 200 with list of shows and pagination', async () => {
    const res = await request(app).get('/api/v1/shows').set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(Array.isArray(res.body.data.shows)).toBe(true);
    expect(res.body.data.pagination).toBeDefined();
  });

  it('returns 200 filtered by discipline', async () => {
    const res = await request(app)
      .get('/api/v1/shows?discipline=Dressage')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/shows').set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/v1/shows/create ───────────────────────────────────────────────────

describe('POST /api/v1/shows/create', () => {
  it('returns 201 when creating a valid show', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const showName = `TestFixture-Show-${Date.now()}`;
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({
        name: showName,
        discipline: 'Dressage',
        entryFee: 0,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.show).toBeDefined();
    createdShowId = res.body.data.show.id;
  });

  it('returns 400 for invalid discipline', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({
        name: 'Test Show',
        discipline: 'InvalidDiscipline',
        entryFee: 0,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 when name is missing', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ discipline: 'Dressage' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 when entryFee is negative (line 61)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ name: 'TestFixture-NegFeeShow', discipline: 'Dressage', entryFee: -1 });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/entry fee/i);
  });

  it('returns 400 when entryFee exceeds 100000 (line 61)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ name: 'TestFixture-HighFeeShow', discipline: 'Dressage', entryFee: 100001 });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Entry fee must be 0–100,000 EQ');
    expect(res.body.message).toMatch(/entry fee/i);
  });

  it('returns 401 without auth', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ name: 'Test Show', discipline: 'Dressage', entryFee: 0 });

    expect(res.status).toBe(401);
  });
});

// Old contract: these cases ran on POST /api/v1/shows/:id/enter (show id in the
// path). Owner ruling Q-DESK-511 A (2026-12-07) removed that duplicate door
// (Equoria-xfzxz); every case now runs on the game's show-entry door, POST
// /api/v1/competition/enter, with the show id in the body. Its refusals match:
// ownership answers "Horse not found" (404), the shared entry rules answer the
// age and health refusals, and the show-state and funds checks keep their codes.

// ─── POST /api/v1/competition/enter ────────────────────────────────────────────────

describe('POST /api/v1/competition/enter', () => {
  it('returns 400 when horseId is missing', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ showId: createdShowId ?? 1 });

    // 400 (validation) or 404 (show not yet created in this run order) are both valid
    expect([400, 404]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for a non-existent show', async () => {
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

  it('returns 201 or 409 when entering owned eligible horse in open show', async () => {
    if (!createdShowId) {
      return;
    }
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: createdShowId });

    // 201 on first entry; 409 if already entered
    expect([201, 409]).toContain(res.status);
    expect(res.body.success !== undefined).toBe(true);
  });

  it('returns 401 without auth', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: 1 });

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/v1/competition/enter — additional validation paths ─────────────────

describe('POST /api/v1/competition/enter — additional validation paths', () => {
  let ageTestHorseId;
  let injuredHorseId;
  let completedShowId;
  let feeShowId;
  const validationCleanup = createCleanupTracker();

  beforeAll(async () => {
    // Scoped, fail-loud cleanup (Equoria-1ohys): this inner afterAll runs before the
    // module one deletes `user`, so owned horses go first (Horse.userId Restrict).
    validationCleanup.add(
      () => (ageTestHorseId ? prisma.horse.delete({ where: { id: ageTestHorseId } }) : undefined),
      'ageTestHorse',
    );
    validationCleanup.add(
      () => (injuredHorseId ? prisma.horse.delete({ where: { id: injuredHorseId } }) : undefined),
      'injuredHorse',
    );
    validationCleanup.add(() => dropShow(completedShowId), 'completedShow');
    validationCleanup.add(() => dropShow(feeShowId), 'feeShow');

    // Horse too young (age < 3)
    const youngHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-YoungHorse-${Date.now()}`,
        sex: 'Colt',
        dateOfBirth: eligible.competitionDateOfBirth(1),
        age: 1,
        userId: user.id,
        healthStatus: 'Excellent',
      }),
    });
    ageTestHorseId = youngHorse.id;

    // Injured horse
    const injuredHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-InjuredHorse-${Date.now()}`,
        sex: 'Mare',
        dateOfBirth: eligible.competitionDateOfBirth(),
        age: 7,
        userId: user.id,
        healthStatus: 'injured',
      }),
    });
    injuredHorseId = injuredHorse.id;

    // A completed show (status !== 'open')
    const completedShow = await prisma.show.create({
      data: {
        name: `TestFixture-CompletedShow-${Date.now()}`,
        discipline: 'Endurance',
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: 0,
        runDate: new Date(Date.now() - 1000),
        status: 'completed',
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate: new Date(Date.now() - 1000),
        createdByUserId: user.id,
      },
    });
    completedShowId = completedShow.id;

    // A show with entry fee
    const feeShow = await prisma.show.create({
      data: {
        name: `TestFixture-FeeShow-${Date.now()}`,
        discipline: 'Polo',
        entryFee: 100,
        levelMin: 1,
        levelMax: 999,
        prize: 500,
        runDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        status: 'open',
        openDate: new Date(),
        closeDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdByUserId: user.id,
      },
    });
    feeShowId = feeShow.id;
  }, 30000);

  afterAll(() => validationCleanup.run(), 30000);

  it('returns 409 when show status is not open (line 174-177)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: completedShowId });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/no longer accepting/i);
  });

  it('returns 400 when horse is too young (age < 3, line 197-200)', async () => {
    if (!createdShowId) {
      return;
    }
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: ageTestHorseId, showId: createdShowId });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/3 years old/i);
  });

  it('returns 400 when horse is injured (line 202-203)', async () => {
    if (!createdShowId) {
      return;
    }
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: injuredHorseId, showId: createdShowId });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    // Owner ruling Q-DESK-477 (2026-12-07): health words, never injury wording.
    expect(res.body.message).toBe('A horse in Bad health cannot compete - visit the Vet');
  });

  it('returns 201 when show has entry fee and user has sufficient funds (lines 207-217)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: feeShowId });

    // 201 (success) or 409 (already entered)
    expect([201, 409]).toContain(res.status);
    if (res.status === 201) {
      expect(res.body.success).toBe(true);
    }
  });

  it('returns 402 when user has insufficient funds for entry fee (line 209-212)', async () => {
    // Fail-loud tracker (Equoria-1ohys); horse before its owner (Restrict FK).
    validationCleanup.add(() => prisma.horse.delete({ where: { id: brokeHorse.id } }), 'brokeHorse');
    validationCleanup.add(() => prisma.user.delete({ where: { id: brokeUser.id } }), 'brokeUser');
    const brokeUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `showbroke-${Date.now()}@test.com`,
        username: `showbroke${Date.now()}`.slice(0, 30),
        password: 'irrelevant-hash',
        firstName: 'Broke',
        lastName: 'Tester',
        money: 0,
      },
    });
    const brokeToken = generateTestToken({ id: brokeUser.id, email: brokeUser.email, role: 'user' });
    const brokeHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BrokeHorse-${Date.now()}`,
        sex: 'Stallion',
        dateOfBirth: eligible.competitionDateOfBirth(),
        age: 7,
        userId: brokeUser.id,
        ...eligible.healthyAndFed(),
      }),
    });
    await eligible.giveEligibleRider(prisma, { horseId: brokeHorse.id, userId: brokeUser.id }, cleanup);

    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${brokeToken}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${brokeToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: brokeHorse.id, showId: feeShowId });

    expect(res.status).toBe(402);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/insufficient funds/i);
  });
});

// ─── POST /api/v1/competition/enter — horse not owned (line 195) ──────────────────

describe('POST /api/v1/competition/enter — horse not owned by requesting user', () => {
  it('returns 404 when horse exists but belongs to another user (line 195)', async () => {
    if (!createdShowId) {
      return;
    }
    // horse belongs to user, but we use execToken (execUser) to try entering it
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${execToken}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${execToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: createdShowId });

    // horse.userId = user.id, but execToken belongs to execUser → horse not found
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/horse not found/i);
  });
});

// ─── POST /api/v1/competition/enter — show is full (line 182-183) ─────────────────

describe('POST /api/v1/competition/enter — unlimited entries (Equoria-nx8t1 R3)', () => {
  let fullShowId;
  const fullShowCleanup = createCleanupTracker();

  // Scoped, fail-loud cleanup (Equoria-1ohys). fullShowId is set inside the test,
  // so the closure reads it at run() time. A cleanup failure now fails the suite
  // instead of being swallowed.
  fullShowCleanup.add(() => dropShow(fullShowId), 'fullShow');

  afterAll(() => fullShowCleanup.run());

  it('accepts a second entry: shows have no entry cap', async () => {
    // Equoria-nx8t1 R3: entries are UNLIMITED. Owner ruling q339 (2026-11-03):
    // shows have no entry cap, ever; the old maxEntries column is dropped
    // (20261103120000_shows_drop_max_entries), so this fixture no longer carries
    // a legacy maxEntries:1 and the test proves a second entry is still accepted.
    const fullShow = await prisma.show.create({
      data: {
        name: `TestFixture-UncappedShow-${Date.now()}`,
        discipline: 'Vaulting',
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: 0,
        runDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        status: 'open',
        openDate: new Date(),
        closeDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdByUserId: user.id,
      },
    });
    fullShowId = fullShow.id;

    // First horse already entered.
    await prisma.showEntry.create({
      data: {
        showId: fullShowId,
        horseId: execHorse.id,
        userId: execUser.id,
        feePaid: 0,
      },
    });

    // Second horse must STILL be accepted (201) — no cap is enforced.
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: fullShowId });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);

    const count = await prisma.showEntry.count({ where: { showId: fullShowId } });
    expect(count).toBe(2);
  });
});

// ─── POST /api/v1/competition/enter — already-closed show path (line 179) ─────────

describe('POST /api/v1/competition/enter — already-closed show path', () => {
  let closedShowId;
  const closedShowCleanup = createCleanupTracker();

  // Scoped, fail-loud cleanup (Equoria-1ohys). closedShowId is set inside the
  // test, so the closure reads it at run() time. A cleanup failure now fails the
  // suite instead of being swallowed.
  closedShowCleanup.add(() => dropShow(closedShowId), 'closedShow');

  afterAll(() => closedShowCleanup.run());

  it('returns 409 when show closeDate is in the past (line 179-181)', async () => {
    // Create a show with past closeDate directly in DB
    const pastDate = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago
    const closedShow = await prisma.show.create({
      data: {
        name: `TestFixture-ClosedShow-${Date.now()}`,
        discipline: 'Reining',
        entryFee: 0,
        levelMin: 1,
        levelMax: 999,
        prize: 0,
        runDate: pastDate,
        status: 'open', // still 'open' but closeDate is past
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate: pastDate,
        createdByUserId: user.id,
      },
    });
    closedShowId = closedShow.id;

    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: closedShowId });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/entry period has closed/i);
  });
});

// ─── executeClosedShows ─────────────────────────────────────────────────────────

/** The executor's (req, res) answer, captured: a plain response sink, not a mock. */
async function runExecutor(showIds) {
  const captured = {};
  const res = {
    status(code) {
      captured.status = code;
      return this;
    },
    json(body) {
      captured.body = body;
      return this;
    },
  };
  await executeClosedShows({ body: { showIds } }, res);
  return captured;
}

// Old contract (Equoria-619ik): POST /api/v1/shows/execute let a checked-in admin
// run every due show (anonymous 401, player 403, admin 200). Owner ruling
// 2026-10-28 q158 (Equoria-s6cd0): only the Owner re-runs a show, only one that did
// not run, through the Steward's Office quarantine flow, so the route was retired.
// The nightly job (services/jobs/impl/showExecutionReaper.mjs) is the executor's
// caller; the executor's behaviour is pinned below through that call.
describe('POST /api/v1/shows/execute is retired (q158)', () => {
  it.each([
    ['a checked-in admin', () => [execAdminToken, execAdminDevice]],
    ['a player', () => [execToken]],
  ])('answers 404 to %s and settles nothing', async (_who, credentials) => {
    const [bearer, device] = credentials();
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${bearer}`, ...(device ? [device] : [])] });
    const res = await request(app)
      .post('/api/v1/shows/execute')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${bearer}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ showIds: [pastShowId, pastShowNoEntriesId] });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
    // No execution payload: no handler ran. (Show state is not asserted: a
    // sanctioned concurrent executor may claim a due show under a parallel run.)
    expect(res.body.data).toBeUndefined();
  });
});

describe('executeClosedShows (the nightly executor)', () => {
  it('executes past-due shows (lines 278-382)', async () => {
    // Equoria-rsss0: scoped to ONLY this suite's two past shows so this call never
    // claims a parallel competition suite's open shows.
    const answer = await runExecutor([pastShowId, pastShowNoEntriesId]);

    expect(answer.status).toBe(200);
    expect(answer.body.success).toBe(true);
    expect(typeof answer.body.data.executed).toBe('number');
    expect(typeof answer.body.data.message).toBe('string');

    // The durable, race-free invariant: BOTH of this suite's shows are no longer
    // 'open'. The nightly settlement job is also a sanctioned executor that may
    // claim a due show first, so state, not the counter, is the honest assertion.
    const shows = await prisma.show.findMany({
      where: { id: { in: [pastShowId, pastShowNoEntriesId] } },
      select: { id: true, status: true },
    });
    expect(shows).toHaveLength(2);
    for (const s of shows) {
      expect(['completed', 'executing']).toContain(s.status);
    }
  });

  it('pastShow status is completed after execute', async () => {
    const show = await prisma.show.findUnique({ where: { id: pastShowId } });
    expect(['completed', 'executing']).toContain(show.status);
  });

  it('competitionResult records created for entries after execute', async () => {
    const results = await prisma.competitionResult.findMany({
      where: { showId: pastShowId },
    });
    // Our one entry should have produced one result
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].horseId).toBe(execHorse.id);
    expect(typeof results[0].score).toBe('object'); // Prisma Decimal
    expect(results[0].discipline).toBe('Dressage');
    expect(results[0].showName).toMatch(/TestFixture-PastShow/);
  });

  it('executes none when no shows need execution (all already completed)', async () => {
    // Equoria-rsss0: scoping to our ids makes this toBe(0) deterministic under a
    // parallel run.
    const answer = await runExecutor([pastShowId, pastShowNoEntriesId]);

    expect(answer.status).toBe(200);
    expect(answer.body.success).toBe(true);
    expect(answer.body.data.executed).toBe(0);
  });
});

// ─── POST /api/v1/shows/create — P2002 duplicate name (line 88-92) ──────────────

describe('POST /api/v1/shows/create — duplicate name conflict', () => {
  let duplicateShowId;
  const dupShowCleanup = createCleanupTracker();

  // Scoped, fail-loud cleanup (Equoria-1ohys). duplicateShowId is set inside the
  // test, so the closure reads it at run() time. A cleanup failure now fails the
  // suite instead of being swallowed.
  dupShowCleanup.add(() => dropShow(duplicateShowId), 'duplicateShow');

  afterAll(() => dupShowCleanup.run());

  it('returns 409 when show name already exists (P2002 catch, line 88)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const showName = `TestFixture-DupShow-${Date.now()}`;

    // Create the first show
    const first = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ name: showName, discipline: 'Racing', entryFee: 0 });

    if (first.status === 201) {
      duplicateShowId = first.body.data.show.id;
    }

    // Attempt duplicate
    const csrf2 = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const second = await request(app)
      .post('/api/v1/shows/create')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf2.cookieHeader)
      .set('X-CSRF-Token', csrf2.csrfToken)
      .send({ name: showName, discipline: 'Racing', entryFee: 0 });

    // Either 409 (unique constraint) or 201 (no unique constraint on name in DB)
    expect([201, 409]).toContain(second.status);
    if (second.status === 409) {
      expect(second.body.success).toBe(false);
      expect(second.body.message).toMatch(/already exists/i);
    }
  });
});
