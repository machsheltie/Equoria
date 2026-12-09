/**
 * Equoria-s5zpx: Brave (approved trait 1/20; owner ruling 2026-12-07, Q-DESK-513 A):
 * "Daring riders and Energetic grooms +1 familiarity." An active Brave horse gains one more
 * familiarity a day with an Energetic groom or a Daring rider. Every other groom and rider
 * personality, and every trainer, gets nothing from Brave. It is a staff-personality term,
 * so an active Aloof cancels it like any other (orchestrator note from Equoria-g3vpt,
 * Q-DESK-513). A hidden or dormant Brave is inert, and the day stays within 0..5.
 *
 * Real database, real code: grooms are assigned with the real assignment service and
 * pressed with the real "groom horse" action; riders and trainers are assigned over the
 * real HTTP endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the
 * nightly pass runs. The owner's read is the real GET /api/v1/horses/:id/staff-familiarity.
 * Every Brave figure sits beside a control horse with the same temperament and person, so
 * the +1 is never just a suiting pairing. Nothing is mocked.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time. No
 * game-wide pass runs here: every accrual names its own pair.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import { accrueStaffFamiliarityTx } from '../modules/horses/services/staffFamiliarityService.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/** Noon Eastern on game day `n` of this file's calendar (all in the past). */
const day = n => new Date(startOfGameDayIndex(todayIndex - 40 + n).getTime() + 12 * hourMs);

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const brave = (more = {}) => traits({ ...more, positive: ['brave', ...(more.positive ?? [])] });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, { temperament = 'Independent', modifiers = traits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-s5zpx-${uniqueLabel(label)}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years: grown on every past game day used here.
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament,
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

const makeGroom = (label, personality) =>
  prisma.groom.create({
    data: {
      name: `TestFixture-s5zpx-${uniqueLabel(label)}-${RUN}`,
      personality,
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });

const makeRider = (label, personality) =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `s5zpx-${uniqueLabel(label)}-${RUN}`,
      personality,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `s5zpx-${uniqueLabel(label)}-${RUN}`,
      personality,
      speciality: 'Dressage',
      userId: user.id,
    },
  });

async function post(path, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const pairOf = {
  groom: async (horseId, groomId) => {
    const row = await prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });
    return row && { ...row, score: row.synergyScore, activeAssignmentDays: row.sessionsTogether };
  },
  rider: (horseId, riderId) =>
    prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } }),
  trainer: (horseId, trainerId) =>
    prisma.horseTrainerRelationship.findUnique({ where: { horseTrainerPair: { horseId, trainerId } } }),
};

const makeStaff = { groom: makeGroom, rider: makeRider, trainer: makeTrainer };

/** Assign `staffId` to `horseId` through the real path for its kind. */
async function assign(kind, staffId, horseId) {
  if (kind === 'groom') {
    await createAssignment(staffId, horseId, user.id);
    return;
  }
  const res = await post(`/api/v1/${kind}s/assignments`, { [`${kind}Id`]: staffId, horseId });
  expect(res.status).toBe(201);
}

/** One game day for the pair, through the real path for its kind. */
async function accrueDay(kind, horseId, staffId, n) {
  if (kind === 'groom') {
    await groomHorse({ horseId, now: day(n) });
    return;
  }
  const result = await prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now: day(n) }));
  expect(result.accrued).toBe(true);
}

/** A horse with one person of `kind` and `personality`, assigned through the real path. */
async function pairedHorse(kind, personality, horseOptions) {
  const horse = await makeHorse(`${kind}-${personality}`, horseOptions);
  const staff = await makeStaff[kind](`${kind}-${personality}`, personality);
  await assign(kind, staff.id, horse.id);
  return { horse, staff };
}

/** One day for the pair, then the pair's row. */
async function oneDay(kind, personality, horseOptions, n) {
  const { horse, staff } = await pairedHorse(kind, personality, horseOptions);
  await accrueDay(kind, horse.id, staff.id, n);
  return pairOf[kind](horse.id, staff.id);
}

const keysOf = row => row.lastDailyBreakdown.map(entry => entry.key);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfs5zpx-${suffix}`,
      email: `tfs5zpx-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Steady',
      lastName: 'Company',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const ids = () => [...horseIds];
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: ids() } } }), 'foalActivities');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { userId: user.id } }), 'riderAssignments');
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { userId: user.id } }), 'trainerAssignments');
  // The rider and trainer pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Brave with an Energetic groom or a Daring rider: +1 a day', () => {
  it.each([
    ['groom', 'energetic'],
    ['rider', 'daring'],
  ])('%s %s: Brave gains one more than its control, on its own Brave line', async (kind, personality) => {
    const control = await oneDay(kind, personality, {}, 1);
    const braveRow = await oneDay(kind, personality, { modifiers: brave() }, 1);
    // Independent is neutral with an Energetic groom, and riders have no general table.
    expect(control).toMatchObject({ score: 2, lastDailyGain: 2, activeAssignmentDays: 1 });
    expect(braveRow).toMatchObject({ score: 3, lastDailyGain: 3, activeAssignmentDays: 1 });
    expect(braveRow.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'brave', label: 'Brave', points: 1 },
    ]);
  });

  it('a Spirited horse already suits an Energetic groom (+1); Brave adds its own +1 on top', async () => {
    const control = await oneDay('groom', 'energetic', { temperament: 'Spirited' }, 2);
    const braveRow = await oneDay('groom', 'energetic', { temperament: 'Spirited', modifiers: brave() }, 2);
    expect(control.lastDailyGain).toBe(3);
    expect(braveRow.lastDailyGain).toBe(4);
    expect(keysOf(braveRow)).toEqual(['timeTogether', 'personalityMatch', 'brave']);
  });

  it('counts once per game day: a same-day groom retry is refused, the next day adds +1 again', async () => {
    const { horse, staff } = await pairedHorse('groom', 'energetic', { modifiers: brave() });
    await accrueDay('groom', horse.id, staff.id, 3);
    await expect(groomHorse({ horseId: horse.id, now: day(3) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({ score: 3, activeAssignmentDays: 1 });
    await accrueDay('groom', horse.id, staff.id, 4);
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({
      score: 6,
      activeAssignmentDays: 2,
      lastDailyGain: 3,
    });
  });

  it('the day stays within 0..5: Affectionate and a suiting Energetic groom are capped', async () => {
    const row = await oneDay(
      'groom',
      'energetic',
      { temperament: 'Spirited', modifiers: brave({ positive: ['affectionate'] }) },
      5,
    );
    // Base 2 + suit 1 + Brave 1 + Affectionate 2 = 6, capped at 5.
    expect(row).toMatchObject({ score: 5, lastDailyGain: 5 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityMatch', 'brave', 'affectionate', 'dailyLimit']);
  });
});

describe('every other groom and rider personality, and every trainer, gets nothing from Brave', () => {
  it.each([
    ['groom', 'gentle'],
    ['groom', 'patient'],
    ['groom', 'strict'],
    ['rider', 'methodical'],
    ['rider', 'intuitive'],
    ['rider', 'competitive'],
    ['trainer', 'focused'],
    ['trainer', 'encouraging'],
    ['trainer', 'technical'],
    ['trainer', 'competitive'],
    ['trainer', 'patient'],
  ])('%s %s: Brave gains exactly what its control gains', async (kind, personality) => {
    const control = await oneDay(kind, personality, {}, 6);
    const braveRow = await oneDay(kind, personality, { modifiers: brave() }, 6);
    expect(braveRow.lastDailyGain).toBe(control.lastDailyGain);
    expect(braveRow.lastDailyBreakdown).toEqual(control.lastDailyBreakdown);
    expect(keysOf(braveRow)).not.toContain('brave');
  });
});

describe('a hidden or dormant Brave is inert', () => {
  it.each([
    ['hidden', traits({ hidden: ['brave'] })],
    ['dormant', traits({ dormant: ['brave'] })],
    ['listed positive but still hidden', traits({ positive: ['brave'], hidden: ['brave'] })],
    ['listed positive but still dormant', traits({ positive: ['brave'], dormant: ['brave'] })],
  ])('%s: an Energetic groom and a Daring rider each give the base 2 alone', async (_state, modifiers) => {
    const groomRow = await oneDay('groom', 'energetic', { modifiers }, 7);
    const riderRow = await oneDay('rider', 'daring', { modifiers }, 7);
    for (const row of [groomRow, riderRow]) {
      expect(row).toMatchObject({ score: 2, lastDailyGain: 2 });
      expect(keysOf(row)).toEqual(['timeTogether']);
    }
  });
});

describe('Aloof cancels the Brave pairing like any staff-personality term (Q-DESK-513)', () => {
  it.each([
    ['groom', 'energetic'],
    ['rider', 'daring'],
  ])(
    '%s %s: Brave + Aloof gains the base 2; the Brave line is taken back by an Aloof line',
    async (kind, personality) => {
      const row = await oneDay(kind, personality, { modifiers: brave({ negative: ['aloof'] }) }, 8);
      expect(row).toMatchObject({ score: 2, lastDailyGain: 2 });
      expect(row.lastDailyBreakdown).toEqual([
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'brave', label: 'Brave', points: 1 },
        { key: 'aloof', label: 'Aloof', points: -1 },
      ]);
    },
  );
});

describe("the owner's read", () => {
  it('names the Brave line by its authored name, and never a hidden Brave', async () => {
    const active = await pairedHorse('groom', 'energetic', { modifiers: brave() });
    const hidden = await pairedHorse('groom', 'energetic', { modifiers: traits({ hidden: ['brave'] }) });
    await accrueDay('groom', active.horse.id, active.staff.id, 9);
    await accrueDay('groom', hidden.horse.id, hidden.staff.id, 9);

    const read = horseId =>
      request(app)
        .get(`/api/v1/horses/${horseId}/staff-familiarity`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', ORIGIN);

    const res = await read(active.horse.id);
    expect(res.status).toBe(200);
    const [groomRow] = res.body.data.relationships.filter(r => r.staffType === 'groom');
    expect(groomRow).toMatchObject({ score: 3, activeAssignmentDays: 1 });
    // The day was in the past, so `today` previews the next press: the same 3.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 3 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164: words, never points.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Brave line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'brave', label: 'Brave' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/brave/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|weather|refus/i);

    const inert = await read(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/brave/i);
  });
});
