/**
 * Equoria-r9t0h: Insecure (approved trait 7/20; owner rulings Q-DESK-445 and Q-DESK-513 A,
 * 2026-12-07): "first 7 days with any new groom, rider or trainer the daily base is +1 instead
 * of +2"; Daring and Competitive riders are a -1 a day bad match for an Insecure horse.
 *
 * The rule itself shipped with the familiarity store (Equoria-40uae). This file proves the
 * bead's acceptance on the real paths for every staff kind:
 *   - days 1-7 of a pair's active assignment use base +1, day 8 on +2;
 *   - the count is active assignment days of that horse/person pair: a day the groom is not
 *     pressed, or the rider or trainer is not assigned, uses up nothing;
 *   - a returning person resumes the pair's own count, and a different person starts a fresh
 *     count of its own;
 *   - the rider clash: Daring and Competitive -1, Methodical and Intuitive 0;
 *   - a hidden or dormant Insecure is inert: base +2 from day 1, no clash.
 *
 * Neutral pairings throughout (Independent horse; Gentle groom, Methodical rider, Focused
 * trainer all neutral for it), so each day's gain is the base alone.
 *
 * Real database, real code: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders and trainers are assigned and unassigned over the
 * real HTTP endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the
 * nightly pass runs. Nothing is mocked. Game days used are in the past.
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
import { createAssignment, removeAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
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
const insecure = () => traits({ negative: ['insecure'] });
const neutral = Object.freeze({ groom: 'gentle', rider: 'methodical', trainer: 'focused' });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

function makeHorse(label, modifiers) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-r9t0h-${uniqueLabel(label)}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years: grown on every past game day used here.
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament: 'Independent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

const makeStaff = {
  groom: (label, personality) =>
    prisma.groom.create({
      data: {
        name: `TestFixture-r9t0h-${uniqueLabel(label)}-${RUN}`,
        personality,
        sessionRate: 40,
        startAge: 20,
        userId: user.id,
      },
    }),
  rider: (label, personality) =>
    prisma.rider.create({
      data: {
        firstName: 'TestFixture',
        lastName: `r9t0h-${uniqueLabel(label)}-${RUN}`,
        personality,
        weeklyRate: 200,
        userId: user.id,
      },
    }),
  trainer: (label, personality) =>
    prisma.trainer.create({
      data: {
        firstName: 'TestFixture',
        lastName: `r9t0h-${uniqueLabel(label)}-${RUN}`,
        personality,
        skillLevel: 'expert',
        speciality: 'Dressage',
        userId: user.id,
      },
    }),
};

async function send(method, path, body) {
  const csrf = await fetchCsrf(app);
  const agent = request(app);
  return agent[method](path)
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

/** Assign; returns a function that ends this assignment. */
async function assign(kind, staffId, horseId) {
  if (kind === 'groom') {
    const { assignment } = await createAssignment(staffId, horseId, user.id, { replacePrimary: true });
    return () => removeAssignment(assignment.id, user.id);
  }
  const res = await send('post', `/api/v1/${kind}s/assignments`, { [`${kind}Id`]: staffId, horseId });
  expect(res.status).toBe(201);
  const active = await prisma[`${kind}Assignment`].findFirst({
    where: { horseId, [`${kind}Id`]: staffId, isActive: true },
  });
  return async () => {
    const ended = await send('delete', `/api/v1/${kind}s/assignments/${active.id}`);
    expect(ended.status).toBe(200);
  };
}

/** One day's accrual for a pair; returns that day's gain. */
async function accrueDay(kind, horseId, staffId, n) {
  if (kind === 'groom') {
    await groomHorse({ horseId, now: day(n) });
    return (await pairOf.groom(horseId, staffId)).lastDailyGain;
  }
  const result = await prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now: day(n) }));
  expect(result.accrued).toBe(true);
  return result.gain;
}

async function gainsOver(kind, horseId, staffId, dayNumbers) {
  const gains = [];
  for (const n of dayNumbers) {
    gains.push(await accrueDay(kind, horseId, staffId, n));
  }
  return gains;
}

const keysOf = row => row.lastDailyBreakdown.map(entry => entry.key);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfr9t0h-${suffix}`,
      email: `tfr9t0h-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Shy',
      lastName: 'Mare',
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

describe.each(['groom', 'rider', 'trainer'])('Insecure with a %s', kind => {
  it('days 1-7 use base +1 on their own Insecure line; day 8 is back to +2', async () => {
    const horse = await makeHorse(`${kind}-days`, insecure());
    const staff = await makeStaff[kind](`${kind}-days`, neutral[kind]);
    await assign(kind, staff.id, horse.id);
    expect(await gainsOver(kind, horse.id, staff.id, [1, 2, 3, 4, 5, 6, 7])).toEqual([1, 1, 1, 1, 1, 1, 1]);
    const seventh = await pairOf[kind](horse.id, staff.id);
    expect(keysOf(seventh)).toEqual(['timeTogether', 'insecureFirstDays']);
    expect(seventh.lastDailyBreakdown[1]).toMatchObject({ label: 'Insecure', points: -1 });
    expect(await gainsOver(kind, horse.id, staff.id, [8, 9])).toEqual([2, 2]);
    const ninth = await pairOf[kind](horse.id, staff.id);
    expect(keysOf(ninth)).toEqual(['timeTogether']);
    expect(ninth).toMatchObject({ score: 11, activeAssignmentDays: 9 });
  }, 120_000);

  it('a gap uses up no day, a returning person resumes the count, a new person starts its own', async () => {
    const horse = await makeHorse(`${kind}-gap`, insecure());
    const first = await makeStaff[kind](`${kind}-first`, neutral[kind]);
    const second = await makeStaff[kind](`${kind}-second`, neutral[kind]);
    const endFirst = await assign(kind, first.id, horse.id);
    // Days 1-3 together, then a week apart (days 4-10): not pressed / not assigned.
    expect(await gainsOver(kind, horse.id, first.id, [1, 2, 3])).toEqual([1, 1, 1]);
    await endFirst();
    if (kind !== 'groom') {
      const away = await prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, { kind, horseId: horse.id, staffId: first.id, now: day(5) }),
      );
      expect(away).toEqual({ accrued: false, reason: 'notAssigned' });
    }
    // Someone new meanwhile: its own first days, at +1.
    const endSecond = await assign(kind, second.id, horse.id);
    expect(await gainsOver(kind, horse.id, second.id, [6, 7])).toEqual([1, 1]);
    await endSecond();
    // The first returns: it resumes at its day 4, so days 4-7 are +1 and day 8 is +2.
    await assign(kind, first.id, horse.id);
    expect(await gainsOver(kind, horse.id, first.id, [11, 12, 13, 14, 15])).toEqual([1, 1, 1, 1, 2]);
    expect(await pairOf[kind](horse.id, first.id)).toMatchObject({ score: 9, activeAssignmentDays: 8 });
    expect(await pairOf[kind](horse.id, second.id)).toMatchObject({ score: 2, activeAssignmentDays: 2 });
  }, 120_000);

  it('a hidden or dormant Insecure is inert: +2 from day 1', async () => {
    for (const modifiers of [traits({ hidden: ['insecure'] }), traits({ dormant: ['insecure'] })]) {
      const horse = await makeHorse(`${kind}-inert`, modifiers);
      const staff = await makeStaff[kind](`${kind}-inert`, neutral[kind]);
      await assign(kind, staff.id, horse.id);
      expect(await gainsOver(kind, horse.id, staff.id, [1, 2])).toEqual([2, 2]);
      expect(keysOf(await pairOf[kind](horse.id, staff.id))).toEqual(['timeTogether']);
    }
  }, 120_000);
});

describe('the Insecure rider clash (Q-DESK-445)', () => {
  it.each([
    ['daring', [0, 1]],
    ['competitive', [0, 1]],
    ['methodical', [1, 2]],
    ['intuitive', [1, 2]],
  ])(
    'a %s rider: day 1 and day 8 gains',
    async (personality, [dayOne, dayEight]) => {
      const horse = await makeHorse(`clash-${personality}`, insecure());
      const rider = await makeStaff.rider(`clash-${personality}`, personality);
      await assign('rider', rider.id, horse.id);
      const gains = await gainsOver('rider', horse.id, rider.id, [1, 2, 3, 4, 5, 6, 7, 8]);
      expect([gains[0], gains[7]]).toEqual([dayOne, dayEight]);
    },
    120_000,
  );

  it('a hidden or dormant Insecure has no clash with a Daring rider', async () => {
    for (const modifiers of [traits({ hidden: ['insecure'] }), traits({ dormant: ['insecure'] })]) {
      const horse = await makeHorse('clash-inert', modifiers);
      const rider = await makeStaff.rider('clash-inert', 'daring');
      await assign('rider', rider.id, horse.id);
      expect(await gainsOver('rider', horse.id, rider.id, [1])).toEqual([2]);
    }
  }, 120_000);
});
