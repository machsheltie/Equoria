/**
 * Equoria-dmuf0: Confident (approved trait 2/20; owner ruling 2026-12-07, Q-DESK-513 A):
 * "takes 1 point off any staff personality clash." After the pair's staff-personality points
 * are known, an active Confident moves a negative figure one step toward zero (today's -1
 * becomes 0), on its own "Confident" breakdown line. It never turns a neutral or suiting pair
 * into a better one, it counts once a day, and it is part of the personality points, so
 * Adaptable, Resilient and Aloof never stack a second recovery on top of it (orchestrator
 * note from Equoria-g3vpt). A hidden or dormant Confident is inert.
 *
 * Every kind of staff clash the rules know is covered: a groom whose personality the horse's
 * temperament dislikes (Nervous with Strict), an Excitable horse with an Energetic groom, a
 * Fearful or Insecure horse with a Daring or Competitive rider, and each negative trainer
 * pairing in the trainer compatibility table.
 *
 * Real database, real code: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders and trainers are assigned over the real HTTP
 * endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the nightly pass
 * runs. The owner's read is the real GET /api/v1/horses/:id/staff-familiarity. Every Confident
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
const withConfident = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) =>
  traits({ positive: ['confident', ...positive], negative, hidden, dormant });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, { temperament = 'Independent', modifiers = traits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-dmuf0-${uniqueLabel(label)}-${RUN}`,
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
      name: `TestFixture-dmuf0-${uniqueLabel(label)}-${RUN}`,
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
      lastName: `dmuf0-${uniqueLabel(label)}-${RUN}`,
      personality,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `dmuf0-${uniqueLabel(label)}-${RUN}`,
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
const confidentLine = { key: 'confident', label: 'Confident', points: 1 };

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfdmuf0-${suffix}`,
      email: `tfdmuf0-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Steady',
      lastName: 'Nerves',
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

// Every negative trainer pairing in the live table, so a new one cannot go uncovered.
const trainerClashes = Object.entries(trainerCompatibility).flatMap(([personality, row]) =>
  Object.entries(row)
    .filter(([, value]) => value < 0)
    .map(([temperament]) => ['trainer', personality, { temperament }]),
);

describe('Confident takes one point off every kind of staff clash', () => {
  it('the trainer table has clashes to test, so the trainer rows below are not vacuous', () => {
    expect(trainerClashes.length).toBeGreaterThanOrEqual(5);
  });

  it.each([
    ['groom', 'strict', { temperament: 'Nervous' }],
    ['groom', 'energetic', { modifiers: traits({ negative: ['excitable'] }) }],
    ['rider', 'daring', { modifiers: traits({ negative: ['fearful'] }) }],
    ['rider', 'competitive', { modifiers: traits({ negative: ['fearful'] }) }],
    ['rider', 'daring', { modifiers: traits({ negative: ['insecure'] }) }],
    ['rider', 'competitive', { modifiers: traits({ negative: ['insecure'] }) }],
    ...trainerClashes,
  ])('%s %s %j: one more than its control, on its own Confident line', async (kind, personality, options) => {
    const control = await oneDay(kind, personality, options, 1);
    const confident = await oneDay(
      kind,
      personality,
      { ...options, modifiers: withConfident(options.modifiers ?? traits()) },
      1,
    );
    // The control really clashes: its breakdown carries a -1 personality line.
    const clashLine = control.lastDailyBreakdown.find(e => e.points === -1 && e.key !== 'insecureFirstDays');
    expect(clashLine).toBeDefined();
    expect(confident.lastDailyGain).toBe(control.lastDailyGain + 1);
    expect(confident.score).toBe(control.score + 1);
    expect(confident.lastDailyBreakdown).toEqual([...control.lastDailyBreakdown, confidentLine]);
  });

  it('a Nervous horse with a Strict groom: 2 - 1 + 1 = 2', async () => {
    const row = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers: withConfident() }, 2);
    expect(row).toMatchObject({ score: 2, lastDailyGain: 2, activeAssignmentDays: 1 });
    expect(row.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityClash', label: 'Personalities clash', points: -1 },
      confidentLine,
    ]);
  });
});

describe('Confident never improves a neutral or suiting pair', () => {
  it.each([
    ['groom', 'gentle', { temperament: 'Independent' }],
    ['groom', 'energetic', { temperament: 'Independent' }],
    ['groom', 'gentle', { temperament: 'Nervous' }],
    ['groom', 'patient', { temperament: 'Nervous' }],
    ['rider', 'daring', {}],
    ['rider', 'methodical', { modifiers: traits({ negative: ['fearful'] }) }],
    ['trainer', 'patient', { temperament: 'Independent' }],
    ['trainer', 'encouraging', { temperament: 'Nervous' }],
    ['trainer', 'patient', { temperament: 'Nervous' }],
  ])('%s %s %j: Confident gains exactly what its control gains', async (kind, personality, options) => {
    const control = await oneDay(kind, personality, options, 3);
    const confident = await oneDay(
      kind,
      personality,
      { ...options, modifiers: withConfident(options.modifiers ?? traits()) },
      3,
    );
    expect(confident.lastDailyGain).toBe(control.lastDailyGain);
    expect(confident.lastDailyBreakdown).toEqual(control.lastDailyBreakdown);
    expect(keysOf(confident)).not.toContain('confident');
  });

  it('a Brave, Fearful horse with a Daring rider nets 0 personality points: no Confident line', async () => {
    const row = await oneDay(
      'rider',
      'daring',
      { modifiers: withConfident({ positive: ['brave'], negative: ['fearful'] }) },
      3,
    );
    expect(row).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', 'brave']);
  });
});

describe('Confident is applied once: nothing stacks a second recovery on top of it', () => {
  it.each([
    ['Adaptable', traits({ positive: ['adaptable'] }), 'adaptable'],
    ['Resilient', traits({ positive: ['resilient'] }), 'resilient'],
    ['Aloof', traits({ negative: ['aloof'] }), 'aloof'],
  ])('Confident + %s with a Strict groom: the clash is taken back once, to 2', async (_name, modifiers, key) => {
    const control = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers }, 4);
    const both = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers: withConfident(modifiers) }, 4);
    // Alone, the other trait takes the clash back on its own line; with Confident it has nothing left.
    expect(control).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(keysOf(control)).toEqual(['timeTogether', 'personalityClash', key]);
    expect(both).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(both.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityClash', label: 'Personalities clash', points: -1 },
      confidentLine,
    ]);
  });

  it('counts once per game day: a same-day groom retry is refused, the next day adds it again', async () => {
    const { horse, staff } = await pairedHorse('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: withConfident(),
    });
    await accrueDay('groom', horse.id, staff.id, 5);
    await expect(groomHorse({ horseId: horse.id, now: day(5) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    await accrueDay('groom', horse.id, staff.id, 6);
    expect(await pairOf.groom(horse.id, staff.id)).toMatchObject({
      score: 4,
      activeAssignmentDays: 2,
      lastDailyGain: 2,
    });
  });

  it('a rider pair accrues once per game day: a same-day accrual adds nothing', async () => {
    const { horse, staff } = await pairedHorse('rider', 'daring', {
      modifiers: withConfident({ negative: ['fearful'] }),
    });
    await accrueDay('rider', horse.id, staff.id, 7);
    const again = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'rider', horseId: horse.id, staffId: staff.id, now: day(7) }),
    );
    expect(again.accrued).toBe(false);
    expect(await pairOf.rider(horse.id, staff.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
  });
});

describe('a hidden or dormant Confident is inert', () => {
  it.each([
    ['hidden', traits({ hidden: ['confident'] })],
    ['dormant', traits({ dormant: ['confident'] })],
    ['listed positive but still hidden', traits({ positive: ['confident'], hidden: ['confident'] })],
    ['listed positive but dormant', traits({ positive: ['confident'], dormant: ['confident'] })],
  ])('%s: a Nervous horse with a Strict groom keeps the clash', async (_state, modifiers) => {
    const row = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers }, 8);
    expect(row).toMatchObject({ score: 1, lastDailyGain: 1 });
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash']);
  });
});

describe("the owner's read", () => {
  it('names the Confident line by its authored name, and never a hidden Confident', async () => {
    const active = await pairedHorse('groom', 'strict', { temperament: 'Nervous', modifiers: withConfident() });
    const hidden = await pairedHorse('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: traits({ hidden: ['confident'] }),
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
    // The day was in the past, so `today` previews the next press: the same 2.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 2 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164: words, never points.
    // Q-DESK-546 A (Equoria-07ymp): the owner's read never names a groom's personality fit,
    // so a groom row carries no personalityClash line. Old contract: it carried { key: 'personalityClash', label: 'Personalities clash' }.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Confident line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'confident', label: 'Confident' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/confident/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|weather|refus/i);

    const inert = await read(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/confident/i);
  });
});
