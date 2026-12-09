/**
 * Equoria-2014i: Resilient (approved trait 5/20; owner ruling 2026-12-07, Q-DESK-513 A, approved
 * as written in the bead): "no clash from Strict grooms or Competitive riders and trainers."
 * In daily familiarity, an active Resilient turns a negative staff-personality figure caused by a
 * Strict groom, a Competitive rider or a Competitive trainer into 0, on its own "Resilient"
 * breakdown line. It never improves a neutral or suiting pair, it leaves every other clash
 * (a Daring rider, an Energetic groom with an Excitable horse, any other trainer) and every
 * non-personality figure (Insecure's first-week base) alone, and it acts on what Confident and
 * Adaptable leave, so no clash is taken back twice. A hidden or dormant Resilient is inert.
 *
 * Real database, real code: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders and trainers are assigned over the real HTTP
 * endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the nightly pass
 * runs. The owner's read is the real GET /api/v1/horses/:id/staff-familiarity. Every Resilient
 * figure sits beside a control horse with the same temperament, traits and person. Nothing is
 * mocked.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time. No game-wide
 * pass runs here: every accrual names its own pair.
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
import { temperamentGroomSynergy } from '../modules/horses/services/temperamentService.mjs';
import { trainerCompatibility } from '../constants/trainerCompatibility.mjs';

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
const withResilient = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) =>
  traits({ positive: ['resilient', ...positive], negative, hidden, dormant });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, { temperament = 'Independent', modifiers = traits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-2014i-${uniqueLabel(label)}-${RUN}`,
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
      name: `TestFixture-2014i-${uniqueLabel(label)}-${RUN}`,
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
      lastName: `r2014i-${uniqueLabel(label)}-${RUN}`,
      personality,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `r2014i-${uniqueLabel(label)}-${RUN}`,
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

/** The control horse and the same horse with an active Resilient, one day each. */
async function controlAndResilient(kind, personality, options, n) {
  const control = await oneDay(kind, personality, options, n);
  const resilient = await oneDay(
    kind,
    personality,
    { ...options, modifiers: withResilient(options.modifiers ?? traits()) },
    n,
  );
  return { control, resilient };
}

const keysOf = row => row.lastDailyBreakdown.map(entry => entry.key);
const resilientLine = { key: 'resilient', label: 'Resilient', points: 1 };

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf2014i-${suffix}`,
      email: `tf2014i-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Steady',
      lastName: 'Footing',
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

// Every negative groom and trainer pairing in the live tables, so a new one cannot go uncovered.
const negativeCells = table =>
  Object.entries(table).flatMap(([outer, row]) =>
    Object.entries(row)
      .filter(([, value]) => value < 0)
      .map(([inner]) => [outer, inner]),
  );
const groomClashes = negativeCells(temperamentGroomSynergy).map(([temperament, personality]) => [
  'groom',
  personality,
  { temperament },
]);
const trainerClashes = negativeCells(trainerCompatibility).map(([personality, temperament]) => [
  'trainer',
  personality,
  { temperament },
]);
const isResilientPerson = (kind, personality) =>
  (kind === 'groom' && personality === 'strict') || (kind !== 'groom' && personality === 'competitive');

describe('Resilient: no clash from a Strict groom, a Competitive rider or a Competitive trainer', () => {
  it('the live tables have clashes of each kind to test, so the rows below are not vacuous', () => {
    expect(groomClashes.filter(([k, p]) => isResilientPerson(k, p)).length).toBeGreaterThanOrEqual(1);
    expect(trainerClashes.filter(([k, p]) => isResilientPerson(k, p)).length).toBeGreaterThanOrEqual(2);
    expect(trainerClashes.filter(([k, p]) => !isResilientPerson(k, p)).length).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ...groomClashes.filter(([k, p]) => isResilientPerson(k, p)),
    ['rider', 'competitive', { modifiers: traits({ negative: ['fearful'] }) }],
    ['rider', 'competitive', { modifiers: traits({ negative: ['insecure'] }) }],
    ...trainerClashes.filter(([k, p]) => isResilientPerson(k, p)),
  ])('%s %s %j: the clash becomes 0 on its own Resilient line', async (kind, personality, options) => {
    const { control, resilient } = await controlAndResilient(kind, personality, options, 1);
    // The control really clashes: its breakdown carries a -1 personality line.
    expect(control.lastDailyBreakdown).toContainEqual({
      key: 'personalityClash',
      label: 'Personalities clash',
      points: -1,
    });
    expect(resilient.lastDailyGain).toBe(control.lastDailyGain + 1);
    expect(resilient.score).toBe(control.score + 1);
    expect(resilient.lastDailyBreakdown).toEqual([...control.lastDailyBreakdown, resilientLine]);
  });

  it('a Nervous horse with a Strict groom: 2 - 1 + 1 = 2', async () => {
    const row = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers: withResilient() }, 2);
    expect(row).toMatchObject({ score: 2, lastDailyGain: 2, activeAssignmentDays: 1 });
    expect(row.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityClash', label: 'Personalities clash', points: -1 },
      resilientLine,
    ]);
  });
});

describe('Resilient leaves every other clash and figure alone', () => {
  it.each([
    ['rider', 'daring', { modifiers: traits({ negative: ['fearful'] }) }],
    ['rider', 'daring', { modifiers: traits({ negative: ['insecure'] }) }],
    ['groom', 'energetic', { modifiers: traits({ negative: ['excitable'] }) }],
    ...trainerClashes.filter(([k, p]) => !isResilientPerson(k, p)),
  ])('%s %s %j: the clash stands, exactly as its control', async (kind, personality, options) => {
    const { control, resilient } = await controlAndResilient(kind, personality, options, 3);
    expect(control.lastDailyBreakdown.some(e => e.points < 0)).toBe(true);
    expect(resilient.lastDailyGain).toBe(control.lastDailyGain);
    expect(resilient.lastDailyBreakdown).toEqual(control.lastDailyBreakdown);
    expect(keysOf(resilient)).not.toContain('resilient');
  });

  it("an Insecure horse's first-week base with a Competitive trainer stays +1: only the clash goes", async () => {
    const { control, resilient } = await controlAndResilient(
      'trainer',
      'competitive',
      { temperament: 'Nervous', modifiers: traits({ negative: ['insecure'] }) },
      3,
    );
    expect(keysOf(control)).toEqual(['timeTogether', 'insecureFirstDays', 'personalityClash']);
    expect(control).toMatchObject({ score: 0, lastDailyGain: 0 });
    expect(keysOf(resilient)).toEqual(['timeTogether', 'insecureFirstDays', 'personalityClash', 'resilient']);
    expect(resilient).toMatchObject({ score: 1, lastDailyGain: 1 });
  });
});

describe('Resilient never improves a neutral or suiting pair', () => {
  it.each([
    ['groom', 'strict', { temperament: 'Bold' }],
    ['groom', 'strict', { temperament: 'Independent' }],
    ['rider', 'competitive', {}],
    ['rider', 'competitive', { modifiers: traits({ positive: ['brave'] }) }],
    ['trainer', 'competitive', { temperament: 'Bold' }],
    ['trainer', 'competitive', { temperament: 'Independent' }],
  ])('%s %s %j: Resilient gains exactly what its control gains', async (kind, personality, options) => {
    const { control, resilient } = await controlAndResilient(kind, personality, options, 4);
    expect(resilient.lastDailyGain).toBe(control.lastDailyGain);
    expect(resilient.lastDailyBreakdown).toEqual(control.lastDailyBreakdown);
    expect(keysOf(resilient)).not.toContain('resilient');
  });
});

describe('the clash is taken back once: nothing stacks on Confident or Adaptable', () => {
  it.each([
    ['Confident', 'confident'],
    ['Adaptable', 'adaptable'],
  ])('Resilient + %s with a Strict groom: one recovery line, to 2', async (_name, other) => {
    const row = await oneDay(
      'groom',
      'strict',
      { temperament: 'Nervous', modifiers: withResilient({ positive: [other] }) },
      5,
    );
    expect(row).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', other]);
  });

  it('Resilient + Confident with a Competitive rider and a Fearful horse: Confident takes it back, Resilient adds nothing', async () => {
    const row = await oneDay(
      'rider',
      'competitive',
      { modifiers: withResilient({ positive: ['confident'], negative: ['fearful'] }) },
      5,
    );
    expect(row).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', 'confident']);
  });

  it('counts once per game day: a same-day groom retry is refused, the next day adds it again', async () => {
    const { horse, staff } = await pairedHorse('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: withResilient(),
    });
    await accrueDay('groom', horse.id, staff.id, 6);
    await expect(groomHorse({ horseId: horse.id, now: day(6) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    await accrueDay('groom', horse.id, staff.id, 7);
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({
      score: 4,
      activeAssignmentDays: 2,
      lastDailyGain: 2,
    });
  });
});

describe('a hidden or dormant Resilient is inert', () => {
  it.each([
    ['hidden', traits({ hidden: ['resilient'] })],
    ['dormant', traits({ dormant: ['resilient'] })],
    ['listed positive but still hidden', traits({ positive: ['resilient'], hidden: ['resilient'] })],
    ['listed positive but dormant', traits({ positive: ['resilient'], dormant: ['resilient'] })],
  ])('%s: a Nervous horse with a Strict groom keeps the clash', async (_state, modifiers) => {
    const row = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers }, 8);
    expect(row).toMatchObject({ score: 1, lastDailyGain: 1 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash']);
  });
});

describe("the owner's read", () => {
  it('names the Resilient line by its authored name, and never a hidden Resilient', async () => {
    const active = await pairedHorse('groom', 'strict', { temperament: 'Nervous', modifiers: withResilient() });
    const hidden = await pairedHorse('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: traits({ hidden: ['resilient'] }),
    });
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
    expect(groomRow).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 2 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164: words, never points.
    // Q-DESK-546 A (Equoria-07ymp): the owner's read never names a groom's personality fit,
    // so a groom row carries no personalityClash line. Old contract: it carried { key: 'personalityClash', label: 'Personalities clash' }.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Resilient line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'resilient', label: 'Resilient' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/resilient/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|injur|weather|burnout|refus/i);

    const inert = await read(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/resilient/i);
  });
});
