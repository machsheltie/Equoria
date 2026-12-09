/**
 * Equoria-04snf: Fearful (approved trait 6/20; owner ruling 2026-12-07, Q-DESK-513 A, approved
 * as written in the bead): "clashing-groom familiarity capped at +1 a day". When an active
 * Fearful horse's day with its groom still ends as a staff-personality clash, that day's final
 * familiarity gain is at most +1, on its own "Fearful" breakdown line. Suiting and neutral
 * grooms are not capped, riders and trainers are not grooms, a clash that Confident has
 * already taken back is no longer a clash, and a hidden or dormant Fearful is inert. Fearful's
 * rider clash (Daring and Competitive riders, -1 a day, Q-DESK-445) is unchanged.
 *
 * Every capped figure sits beside a control horse with the same temperament, traits and
 * person, without Fearful. Affectionate (+2) lifts the control above +1, so the cap shows.
 *
 * Real database, real code: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders and trainers are assigned over the real HTTP
 * endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the nightly pass
 * runs. The owner's read is the real GET /api/v1/horses/:id/staff-familiarity. Nothing is
 * mocked. Game days used are in the past; no game-wide pass runs here.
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

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, { temperament = 'Independent', modifiers = traits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-04snf-${uniqueLabel(label)}-${RUN}`,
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

const makeStaff = {
  groom: (label, personality) =>
    prisma.groom.create({
      data: {
        name: `TestFixture-04snf-${uniqueLabel(label)}-${RUN}`,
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
        lastName: `04snf-${uniqueLabel(label)}-${RUN}`,
        personality,
        userId: user.id,
      },
    }),
  trainer: (label, personality) =>
    prisma.trainer.create({
      data: {
        firstName: 'TestFixture',
        lastName: `04snf-${uniqueLabel(label)}-${RUN}`,
        personality,
        speciality: 'Dressage',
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
    return row && { ...row, score: row.synergyScore, activeAssignmentDays: row.sessionsTogether };
  },
  rider: (horseId, riderId) =>
    prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } }),
  trainer: (horseId, trainerId) =>
    prisma.horseTrainerRelationship.findUnique({ where: { horseTrainerPair: { horseId, trainerId } } }),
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

async function pairedHorse(kind, personality, horseOptions) {
  const horse = await makeHorse(`${kind}-${personality}`, horseOptions);
  const staff = await makeStaff[kind](`${kind}-${personality}`, personality);
  await assign(kind, staff.id, horse.id);
  return { horse, staff };
}

/** `days` consecutive game days for a new pair, then the pair's row. */
async function daysTogether(kind, personality, horseOptions, days = 1) {
  const { horse, staff } = await pairedHorse(kind, personality, horseOptions);
  for (let n = 1; n <= days; n += 1) {
    await accrueDay(kind, horse.id, staff.id, n);
  }
  return pairOf[kind](horse.id, staff.id);
}

const keysOf = row => row.lastDailyBreakdown.map(entry => entry.key);
const pointsOf = row => row.lastDailyBreakdown.reduce((sum, entry) => sum + entry.points, 0);
const affectionate = traits({ positive: ['affectionate'] });
const fearfulAffectionate = traits({ positive: ['affectionate'], negative: ['fearful'] });

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf04snf-${suffix}`,
      email: `tf04snf-${suffix}@example.com`,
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

describe('a clashing groom caps an active Fearful horse at +1 a day', () => {
  it('Nervous with a Strict groom and Affectionate: control 2 - 1 + 2 = 3; Fearful 1, on its own line', async () => {
    const control = await daysTogether('groom', 'strict', { temperament: 'Nervous', modifiers: affectionate });
    const fearful = await daysTogether('groom', 'strict', { temperament: 'Nervous', modifiers: fearfulAffectionate });
    expect(control).toMatchObject({ score: 3, lastDailyGain: 3 });
    expect(fearful).toMatchObject({ score: 1, lastDailyGain: 1, activeAssignmentDays: 1 });
    expect(fearful.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityClash', label: 'Personalities clash', points: -1 },
      { key: 'affectionate', label: 'Affectionate', points: 2 },
      { key: 'fearful', label: 'Fearful', points: -2 },
    ]);
  });

  it('an Excitable horse with an Energetic groom is a clash too: 1 a day', async () => {
    const control = await daysTogether('groom', 'energetic', {
      modifiers: traits({ positive: ['affectionate'], negative: ['excitable'] }),
    });
    const fearful = await daysTogether('groom', 'energetic', {
      modifiers: traits({ positive: ['affectionate'], negative: ['excitable', 'fearful'] }),
    });
    expect(control.lastDailyGain).toBe(3);
    expect(fearful.lastDailyGain).toBe(1);
    expect(keysOf(fearful)).toEqual(['timeTogether', 'excitable', 'affectionate', 'fearful']);
  });

  it('the cap holds every day, once a day: three presses on three days give 3', async () => {
    const row = await daysTogether('groom', 'strict', { temperament: 'Nervous', modifiers: fearfulAffectionate }, 3);
    expect(row).toMatchObject({ score: 3, lastDailyGain: 1, activeAssignmentDays: 3 });
    expect(pointsOf(row)).toBe(1);
  });
});

describe('what the cap leaves alone', () => {
  it('a suiting groom (Nervous with Patient): 2 + 1 + 2 = 5, uncapped', async () => {
    const row = await daysTogether('groom', 'patient', { temperament: 'Nervous', modifiers: fearfulAffectionate });
    expect(row.lastDailyGain).toBe(5);
    expect(keysOf(row)).not.toContain('fearful');
  });

  it('a neutral groom (Independent with Strict): 2 + 2 = 4, uncapped', async () => {
    const row = await daysTogether('groom', 'strict', { modifiers: fearfulAffectionate });
    expect(row.lastDailyGain).toBe(4);
    expect(keysOf(row)).not.toContain('fearful');
  });

  it.each([['daring'], ['competitive']])(
    'a %s rider still clashes (-1) but is not a groom: 2 - 1 + 2 = 3',
    async personality => {
      const row = await daysTogether('rider', personality, { modifiers: fearfulAffectionate });
      expect(row.lastDailyGain).toBe(3);
      expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', 'affectionate']);
    },
  );

  it('an Intuitive or Methodical rider is no clash for a Fearful horse: 2 + 2 = 4', async () => {
    for (const personality of ['intuitive', 'methodical']) {
      const row = await daysTogether('rider', personality, { modifiers: fearfulAffectionate });
      expect(row.lastDailyGain).toBe(4);
    }
  });

  it('a clashing trainer (Competitive with Nervous) is not a groom: 3', async () => {
    const row = await daysTogether('trainer', 'competitive', {
      temperament: 'Nervous',
      modifiers: fearfulAffectionate,
    });
    expect(row.lastDailyGain).toBe(3);
    expect(keysOf(row)).not.toContain('fearful');
  });

  it('a clash Confident has taken back is no longer a clash: 2 - 1 + 1 + 2 = 4', async () => {
    const row = await daysTogether('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: traits({ positive: ['affectionate', 'confident'], negative: ['fearful'] }),
    });
    expect(row.lastDailyGain).toBe(4);
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', 'confident', 'affectionate']);
  });
});

describe('a hidden or dormant Fearful is inert', () => {
  it.each([
    ['hidden', traits({ positive: ['affectionate'], hidden: ['fearful'] })],
    ['dormant', traits({ positive: ['affectionate'], dormant: ['fearful'] })],
    [
      'listed negative but still hidden',
      traits({ positive: ['affectionate'], negative: ['fearful'], hidden: ['fearful'] }),
    ],
    [
      'listed negative but dormant',
      traits({ positive: ['affectionate'], negative: ['fearful'], dormant: ['fearful'] }),
    ],
  ])('%s: a Nervous horse with a Strict groom gains 3', async (_state, modifiers) => {
    const row = await daysTogether('groom', 'strict', { temperament: 'Nervous', modifiers });
    expect(row.lastDailyGain).toBe(3);
    expect(keysOf(row)).toEqual(['timeTogether', 'personalityClash', 'affectionate']);
  });
});

describe("the owner's read", () => {
  it('names the Fearful line by its authored name, words only, and never a hidden Fearful', async () => {
    const active = await pairedHorse('groom', 'strict', { temperament: 'Nervous', modifiers: fearfulAffectionate });
    const hidden = await pairedHorse('groom', 'strict', {
      temperament: 'Nervous',
      modifiers: traits({ positive: ['affectionate'], hidden: ['fearful'] }),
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
    expect(groomRow).toMatchObject({ score: 1, activeAssignmentDays: 1 });
    // The day was in the past, so `today` previews the next press: the same capped 1.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 1 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-546 A (Equoria-07ymp): the owner's read never names a groom's personality fit,
    // so a groom row carries no personalityClash line. Old contract: it carried { key: 'personalityClash', label: 'Personalities clash' }.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Fearful line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'fearful', label: 'Fearful' }.
    expect(groomRow.today.breakdown).toEqual([
      { key: 'timeTogether', label: 'Time together' },
      { key: 'affectionate', label: 'Affectionate' },
    ]);
    expect(JSON.stringify(groomRow)).not.toMatch(/fearful/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|weather/i);

    const inert = await read(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/fearful/i);
  });
});
