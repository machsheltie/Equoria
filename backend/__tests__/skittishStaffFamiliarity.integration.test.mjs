/**
 * Equoria-y1tql: Skittish (approved trait 10/20; owner ruling 2026-12-07, Q-DESK-513 A,
 * approved as written in the bead): "Energetic grooms and Daring riders -1 familiarity, Patient
 * handling +1". With an active Skittish horse:
 *   - an Energetic groom: -1 a day; a Patient groom: +1 a day; a Gentle groom: nothing;
 *   - a Daring rider: -1 a day; a Competitive rider: nothing from Skittish;
 *   - each on its own "Skittish" line; an active Aloof cancels it;
 *   - a hidden or dormant Skittish is inert, and the owner's read never names it.
 *
 * Every horse is Stubborn, which is neutral with Energetic, Patient and Gentle grooms, so each
 * figure sits beside a control horse with the same person and no Skittish (+2 a day).
 * Trainers carry no Skittish term; that is proven in the pure rule test
 * (modules/horses/__tests__/skittishFamiliarityRule.test.mjs).
 *
 * Real database, real code: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders are assigned over the real HTTP endpoint and
 * accrue through accrueStaffFamiliarityTx, the per-pair accrual the nightly pass runs. The
 * owner's read is the real GET /api/v1/horses/:id/staff-familiarity. Nothing is mocked. Game
 * days used are in the past; no game-wide pass runs here.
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
const skittish = () => traits({ negative: ['skittish'] });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, modifiers) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-y1tql-${uniqueLabel(label)}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years: grown on every past game day used here.
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament: 'Stubborn',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

const makeStaff = {
  groom: (label, personality) =>
    prisma.groom.create({
      data: {
        name: `TestFixture-y1tql-${uniqueLabel(label)}-${RUN}`,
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
        lastName: `y1tql-${uniqueLabel(label)}-${RUN}`,
        personality,
        userId: user.id,
      },
    }),
};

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
    return row && { ...row, score: row.synergyScore };
  },
  rider: (horseId, riderId) =>
    prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } }),
};

async function assign(kind, staffId, horseId) {
  if (kind === 'groom') {
    await createAssignment(staffId, horseId, user.id);
    return;
  }
  const res = await post(`/api/v1/${kind}s/assignments`, { [`${kind}Id`]: staffId, horseId });
  expect(res.status).toBe(201);
}

async function accrueDay(kind, horseId, staffId, n) {
  if (kind === 'groom') {
    await groomHorse({ horseId, now: day(n) });
    return;
  }
  const result = await prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now: day(n) }));
  expect(result.accrued).toBe(true);
}

async function pairedHorse(kind, personality, modifiers) {
  const horse = await makeHorse(`${kind}-${personality}`, modifiers);
  const staff = await makeStaff[kind](`${kind}-${personality}`, personality);
  await assign(kind, staff.id, horse.id);
  return { horse, staff };
}

/** `days` consecutive game days for a new pair, then the pair's row. */
async function daysTogether(kind, personality, modifiers, days = 1) {
  const { horse, staff } = await pairedHorse(kind, personality, modifiers);
  for (let n = 1; n <= days; n += 1) {
    await accrueDay(kind, horse.id, staff.id, n);
  }
  return pairOf[kind](horse.id, staff.id);
}

const keysOf = row => row.lastDailyBreakdown.map(entry => entry.key);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfy1tql-${suffix}`,
      email: `tfy1tql-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Startle',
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
  // The rider pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('grooms: Energetic -1, Patient +1, Gentle nothing', () => {
  it.each([
    ['energetic', 1, -1],
    ['patient', 3, 1],
  ])('a %s groom: %p a day, on its own Skittish line', async (personality, gain, points) => {
    const control = await daysTogether('groom', personality, traits());
    const row = await daysTogether('groom', personality, skittish());
    expect(control.score).toBe(2);
    expect(row.score).toBe(gain);
    expect(row.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'skittish', label: 'Skittish', points },
    ]);
  });

  it('a Gentle groom: +2, no Skittish line', async () => {
    const row = await daysTogether('groom', 'gentle', skittish());
    expect(row.score).toBe(2);
    expect(keysOf(row)).toEqual(['timeTogether']);
  });

  it('every pressed day counts once: three days with a Patient groom give 9', async () => {
    const row = await daysTogether('groom', 'patient', skittish(), 3);
    expect(row.score).toBe(9);
  });

  it('an active Aloof cancels it either way', async () => {
    for (const personality of ['energetic', 'patient']) {
      const row = await daysTogether('groom', personality, traits({ negative: ['skittish', 'aloof'] }));
      expect(row.score).toBe(2);
      expect(keysOf(row)).toEqual(['timeTogether', 'skittish', 'aloof']);
    }
  });
});

describe('riders: Daring -1, others nothing from Skittish', () => {
  it('a Daring rider: 1 a day, on its own Skittish line', async () => {
    const control = await daysTogether('rider', 'daring', traits());
    const row = await daysTogether('rider', 'daring', skittish());
    expect(control.score).toBe(2);
    expect(row.score).toBe(1);
    expect(keysOf(row)).toEqual(['timeTogether', 'skittish']);
  });

  it('a Competitive or Methodical rider: +2, no Skittish line', async () => {
    for (const personality of ['competitive', 'methodical']) {
      const row = await daysTogether('rider', personality, skittish());
      expect(row.score).toBe(2);
      expect(keysOf(row)).toEqual(['timeTogether']);
    }
  });
});

describe('hidden or dormant Skittish is inert', () => {
  it.each([
    ['hidden', traits({ hidden: ['skittish'] })],
    ['dormant', traits({ dormant: ['skittish'] })],
  ])('%s: Energetic and Patient grooms and a Daring rider all give the plain +2', async (_name, modifiers) => {
    for (const [kind, personality] of [
      ['groom', 'energetic'],
      ['groom', 'patient'],
      ['rider', 'daring'],
    ]) {
      const row = await daysTogether(kind, personality, modifiers);
      expect(row.score).toBe(2);
      expect(keysOf(row)).toEqual(['timeTogether']);
    }
  });
});

describe("the owner's read", () => {
  it('names the Skittish line by its authored name, words only, and never a hidden Skittish', async () => {
    const active = await pairedHorse('groom', 'energetic', skittish());
    const hidden = await pairedHorse('groom', 'energetic', traits({ hidden: ['skittish'] }));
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
    expect(groomRow).toMatchObject({ score: 1 });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 1 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Skittish line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'skittish', label: 'Skittish' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/skittish/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|weather/i);

    const inert = await read(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/skittish/i);
  });
});
