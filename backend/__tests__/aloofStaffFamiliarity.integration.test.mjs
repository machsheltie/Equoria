/**
 * Equoria-g3vpt: Aloof (approved trait 8/20; owner ruling 2026-12-07, Q-DESK-513 A):
 * "staff personalities never raise or lower its familiarity; other trait effects still
 * apply." Aloof is negative and Uncommon. For an active Aloof horse every groom, rider and
 * trainer personality term nets exactly 0, while the base +2 a day and the horse's other
 * trait effects (Affectionate, Insecure's first days, People Trusting's start) still act.
 * A hidden or dormant Aloof is inert.
 *
 * The rule itself was built with the familiarity system (Equoria-40uae,
 * staffFamiliarityRules.mjs step 7). This file proves it end to end, for every staff kind,
 * through the real paths: grooms are assigned with the real assignment service and pressed
 * with the real "groom horse" action; riders and trainers are assigned over the real HTTP
 * endpoints and accrue through accrueStaffFamiliarityTx, the per-pair accrual the nightly
 * pass runs. The owner's read is the real GET /api/v1/horses/:id/staff-familiarity.
 * Nothing is mocked.
 *
 * Personality cases (each beside a non-Aloof control with the same temperament and
 * person, so a passing Aloof figure is never just a neutral pairing):
 *   - groom (temperamentGroomSynergy): Nervous + Patient suits (+1), Independent + Gentle
 *     is neutral (0), Nervous + Strict clashes (-1);
 *   - trainer (trainerCompatibility): Nervous + Encouraging suits (+1), Independent +
 *     Focused is neutral (0), Nervous + Competitive clashes (-1);
 *   - rider: there is no general rider table, so a rider pairing is neutral (0) unless the
 *     horse is Fearful or Insecure, which clashes (-1) with a Daring or Competitive rider.
 *     No live rule yet makes a rider pairing suit a horse (+1), so there is no positive
 *     rider case to neutralize.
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
import { getTraitDefinition } from '../modules/traits/index.mjs';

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
const aloof = (more = {}) => traits({ ...more, negative: ['aloof', ...(more.negative ?? [])] });

let labelCount = 0;
const uniqueLabel = label => `${label}${(labelCount += 1)}`;

async function makeHorse(label, { temperament = 'Independent', modifiers = traits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-g3vpt-${uniqueLabel(label)}-${RUN}`,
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
      name: `TestFixture-g3vpt-${uniqueLabel(label)}-${RUN}`,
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
      lastName: `g3vpt-${uniqueLabel(label)}-${RUN}`,
      personality,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `g3vpt-${uniqueLabel(label)}-${RUN}`,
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
const pointsOf = row => row.lastDailyBreakdown.reduce((sum, entry) => sum + entry.points, 0);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfg3vpt-${suffix}`,
      email: `tfg3vpt-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Cool',
      lastName: 'Distance',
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

describe('Aloof on the roster (Equoria-g3vpt)', () => {
  it('is the canonical aloof id, negative and Uncommon', () => {
    expect(getTraitDefinition('aloof')).toMatchObject({ label: 'Aloof', type: 'negative', rarity: 'uncommon' });
  });
});

/**
 * Each case: [kind, staff personality, horse temperament, horse's other active traits,
 * control's daily gain, control's breakdown keys]. The Aloof horse gains the base 2 in
 * every case.
 */
const personalityCases = [
  ['groom', 'patient', 'Nervous', [], 3, ['timeTogether', 'personalityMatch']],
  ['groom', 'gentle', 'Independent', [], 2, ['timeTogether']],
  ['groom', 'strict', 'Nervous', [], 1, ['timeTogether', 'personalityClash']],
  ['trainer', 'encouraging', 'Nervous', [], 3, ['timeTogether', 'personalityMatch']],
  ['trainer', 'focused', 'Independent', [], 2, ['timeTogether']],
  ['trainer', 'competitive', 'Nervous', [], 1, ['timeTogether', 'personalityClash']],
  ['rider', 'daring', 'Independent', [], 2, ['timeTogether']],
  ['rider', 'daring', 'Independent', ['fearful'], 1, ['timeTogether', 'personalityClash']],
  ['rider', 'competitive', 'Independent', ['fearful'], 1, ['timeTogether', 'personalityClash']],
];

describe('an active Aloof horse: staff personalities never raise or lower its familiarity', () => {
  it.each(personalityCases)(
    '%s %s with a %s horse (other traits %j): control gains %i, Aloof gains 2',
    async (kind, personality, temperament, otherTraits, controlGain, controlKeys) => {
      const control = await oneDay(kind, personality, { temperament, modifiers: traits({ negative: otherTraits }) }, 1);
      const distant = await oneDay(kind, personality, { temperament, modifiers: aloof({ negative: otherTraits }) }, 1);

      // The control proves the pairing really is a match, neutral or a clash.
      expect(control).toMatchObject({ score: controlGain, lastDailyGain: controlGain, activeAssignmentDays: 1 });
      expect(keysOf(control)).toEqual(controlKeys);

      // Aloof: the personality term nets exactly 0; only the base +2 is left.
      expect(distant).toMatchObject({ score: 2, lastDailyGain: 2, activeAssignmentDays: 1 });
      expect(pointsOf(distant)).toBe(2);
      const personalityPoints = distant.lastDailyBreakdown
        .filter(entry => entry.key !== 'timeTogether')
        .reduce((sum, entry) => sum + entry.points, 0);
      expect(personalityPoints).toBe(0);
      if (controlGain === 2) {
        // Nothing to cancel: no Aloof line at all.
        expect(distant.lastDailyBreakdown).toEqual([{ key: 'timeTogether', label: 'Time together', points: 2 }]);
      } else {
        // The pairing's own line stays visible, and the Aloof line takes it back exactly.
        expect(distant.lastDailyBreakdown).toEqual([
          ...control.lastDailyBreakdown,
          { key: 'aloof', label: 'Aloof', points: 2 - controlGain },
        ]);
      }
    },
  );

  it('holds day after day: a suiting groom and a clashing trainer both add 2 a day for three days', async () => {
    const suited = await pairedHorse('groom', 'patient', { temperament: 'Nervous', modifiers: aloof() });
    const clashed = await pairedHorse('trainer', 'competitive', { temperament: 'Nervous', modifiers: aloof() });
    for (const n of [2, 3, 4]) {
      await accrueDay('groom', suited.horse.id, suited.staff.id, n);
      await accrueDay('trainer', clashed.horse.id, clashed.staff.id, n);
    }
    expect(await pairOf.groom(suited.horse.id, suited.staff.id)).toMatchObject({ score: 6, activeAssignmentDays: 3 });
    expect(await pairOf.trainer(clashed.horse.id, clashed.staff.id)).toMatchObject({
      score: 6,
      activeAssignmentDays: 3,
    });
  });
});

describe("Aloof leaves the horse's other trait effects alone", () => {
  it('Affectionate still adds +2 with a suiting groom, a clashing trainer and a rider', async () => {
    const affectionate = () => aloof({ positive: ['affectionate'] });
    const groom = await oneDay('groom', 'patient', { temperament: 'Nervous', modifiers: affectionate() }, 5);
    const trainer = await oneDay('trainer', 'competitive', { temperament: 'Nervous', modifiers: affectionate() }, 5);
    const rider = await oneDay('rider', 'methodical', { modifiers: affectionate() }, 5);

    // Base 2 + Affectionate 2; the personality term nets 0.
    expect(groom).toMatchObject({ score: 4, lastDailyGain: 4 });
    expect(keysOf(groom)).toEqual(['timeTogether', 'personalityMatch', 'affectionate', 'aloof']);
    expect(trainer).toMatchObject({ score: 4, lastDailyGain: 4 });
    expect(keysOf(trainer)).toEqual(['timeTogether', 'personalityClash', 'affectionate', 'aloof']);
    expect(rider).toMatchObject({ score: 4, lastDailyGain: 4 });
    expect(keysOf(rider)).toEqual(['timeTogether', 'affectionate']);
    for (const row of [groom, trainer, rider]) {
      expect(row.lastDailyBreakdown).toContainEqual({ key: 'affectionate', label: 'Affectionate', points: 2 });
    }
  });

  it("Insecure's first-week base +1 still applies, and its rider clash is cancelled like any other", async () => {
    // Insecure + Aloof with a Competitive rider: base 1 in the first seven days, the
    // Insecure rider clash (-1) cancelled by Aloof.
    const rider = await oneDay('rider', 'competitive', { modifiers: aloof({ negative: ['insecure'] }) }, 6);
    expect(rider).toMatchObject({ score: 1, lastDailyGain: 1 });
    expect(rider.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'insecureFirstDays', label: 'Insecure', points: -1 },
      { key: 'personalityClash', label: 'Personalities clash', points: -1 },
      { key: 'aloof', label: 'Aloof', points: 1 },
    ]);
  });

  it('People Trusting still starts a brand-new rider and trainer at 5; Aloof then adds the base 2', async () => {
    const modifiers = aloof({ positive: ['peopleTrusting'] });
    const horse = await makeHorse('trusting', { temperament: 'Nervous', modifiers });
    const rider = await makeRider('trusting', 'daring');
    const trainer = await makeTrainer('trusting', 'encouraging');
    await assign('rider', rider.id, horse.id);
    await assign('trainer', trainer.id, horse.id);
    expect(await pairOf.rider(horse.id, rider.id)).toMatchObject({ score: 5, startingScore: 5 });
    expect(await pairOf.trainer(horse.id, trainer.id)).toMatchObject({ score: 5, startingScore: 5 });

    await accrueDay('rider', horse.id, rider.id, 7);
    await accrueDay('trainer', horse.id, trainer.id, 7);
    // The Encouraging trainer suits a Nervous horse (+1), cancelled by Aloof.
    expect(await pairOf.rider(horse.id, rider.id)).toMatchObject({ score: 7, lastDailyGain: 2 });
    expect(await pairOf.trainer(horse.id, trainer.id)).toMatchObject({ score: 7, lastDailyGain: 2 });
  });
});

describe('a hidden or dormant Aloof is inert', () => {
  it.each([
    ['hidden', traits({ hidden: ['aloof'] })],
    ['dormant', traits({ dormant: ['aloof'] })],
    ['listed negative but still hidden', traits({ negative: ['aloof'], hidden: ['aloof'] })],
  ])('%s: the personality term counts in full for every staff kind', async (_state, modifiers) => {
    const groomMatch = await oneDay('groom', 'patient', { temperament: 'Nervous', modifiers }, 8);
    const groomClash = await oneDay('groom', 'strict', { temperament: 'Nervous', modifiers }, 8);
    const trainerMatch = await oneDay('trainer', 'encouraging', { temperament: 'Nervous', modifiers }, 8);
    const trainerClash = await oneDay('trainer', 'competitive', { temperament: 'Nervous', modifiers }, 8);
    const riderClash = await oneDay(
      'rider',
      'daring',
      { modifiers: { ...modifiers, negative: [...modifiers.negative, 'fearful'] } },
      8,
    );

    expect([groomMatch, groomClash, trainerMatch, trainerClash, riderClash].map(row => row.lastDailyGain)).toEqual([
      3, 1, 3, 1, 1,
    ]);
    for (const row of [groomMatch, groomClash, trainerMatch, trainerClash, riderClash]) {
      expect(keysOf(row)).not.toContain('aloof');
    }
  });
});

describe("the owner's read of an Aloof horse", () => {
  it('shows the personality line taken back by an Aloof line, in the authored name only', async () => {
    const { horse, staff } = await pairedHorse('groom', 'patient', { temperament: 'Nervous', modifiers: aloof() });
    await accrueDay('groom', horse.id, staff.id, 9);

    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/staff-familiarity`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    const [groomRow] = res.body.data.relationships.filter(r => r.staffType === 'groom');
    expect(groomRow).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    // The day was in the past, so `today` previews the next press: the same 2.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 2 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164 (Equoria-tj2j9): the owner's read carries each line's words, never its points
    // (old contract: the same lines with points 2, 1 and -1).
    // Q-DESK-546 A (Equoria-07ymp): the owner's read never names a groom's personality fit,
    // so a groom row carries no personalityMatch line. Old contract: it carried { key: 'personalityMatch', label: 'Personalities suit each other' }.
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Aloof line shows on a groom row only because of
    // the groom's personality pairing, so it is withheld until the stars reveal fit. Old contract:
    // the breakdown also carried { key: 'aloof', label: 'Aloof' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/aloof/i);
    expect(JSON.stringify(res.body)).not.toMatch(/stress|weather/i);
  });
});
