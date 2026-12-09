/**
 * Equoria-p0jtz: an active Excitable horse finds an Energetic groom incompatible, -1 a
 * day to that pair's familiarity (owner ruling 2026-12-07, Q-DESK-444). Every other groom
 * personality gets nothing from Excitable; a hidden or dormant Excitable is inert.
 *
 * Real database, real code: grooms are assigned with the real assignment service and
 * groomed with the real "groom horse" press, so the gain goes through the shared
 * familiarity accrual (staffFamiliarityService) onto the one canonical groom pair, and the
 * owner's read is the real GET /api/v1/horses/:id/staff-familiarity. Nothing is mocked.
 *
 * Temperaments: Independent is neutral with Energetic and Gentle grooms (base 2 alone);
 * Spirited suits an Energetic groom (+1), so there Excitable's -1 offsets the good fit.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';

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

const traits = ({ negative = [], positive = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const excitable = () => traits({ negative: ['excitable'] });

async function groomedHorse(label, personality, { temperament = 'Independent', modifiers = traits() } = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-p0jtz-${label}-${RUN}`,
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
  const groom = await prisma.groom.create({
    data: {
      name: `TestFixture-p0jtz-${label}-${RUN}`,
      personality,
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });
  await createAssignment(groom.id, horse.id, user.id);
  return { horse, groom };
}

const groomPair = (horseId, groomId) =>
  prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });
const keysOf = row => row.lastDailyBreakdown.map(line => line.key);

const readFamiliarity = horseId =>
  request(app)
    .get(`/api/v1/horses/${horseId}/staff-familiarity`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfp0jtz-${suffix}`,
      email: `tfp0jtz-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Lively',
      lastName: 'Grooming',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const ids = () => [...horseIds];
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: ids() } } }), 'foalActivities');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Excitable and an Energetic groom (Equoria-p0jtz)', () => {
  it('active Excitable with an Energetic groom gains 1 a day (base 2, Excitable -1), once per day', async () => {
    const lively = await groomedHorse('energetic', 'energetic', { modifiers: excitable() });
    const plain = await groomedHorse('energeticPlain', 'energetic');
    await groomHorse({ horseId: lively.horse.id, now: day(1) });
    await groomHorse({ horseId: plain.horse.id, now: day(1) });

    const livelyPair = await groomPair(lively.horse.id, lively.groom.id);
    expect(livelyPair).toMatchObject({ synergyScore: 1, sessionsTogether: 1, lastDailyGain: 1 });
    expect(livelyPair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'excitable', label: 'Excitable', points: -1 },
    ]);
    expect((await groomPair(plain.horse.id, plain.groom.id)).synergyScore).toBe(2);

    // A same-day retry is refused; the next day adds the same -1 once more.
    await expect(groomHorse({ horseId: lively.horse.id, now: day(1) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    await groomHorse({ horseId: lively.horse.id, now: day(2) });
    expect(await groomPair(lively.horse.id, lively.groom.id)).toMatchObject({
      synergyScore: 2,
      sessionsTogether: 2,
      lastDailyGain: 1,
    });
  });

  it('a Spirited horse suits an Energetic groom (+1), and Excitable offsets it (-1)', async () => {
    const lively = await groomedHorse('spirited', 'energetic', { temperament: 'Spirited', modifiers: excitable() });
    const plain = await groomedHorse('spiritedPlain', 'energetic', { temperament: 'Spirited' });
    await groomHorse({ horseId: lively.horse.id, now: day(3) });
    await groomHorse({ horseId: plain.horse.id, now: day(3) });
    const livelyPair = await groomPair(lively.horse.id, lively.groom.id);
    expect(livelyPair.synergyScore).toBe(2);
    expect(keysOf(livelyPair)).toEqual(['timeTogether', 'personalityMatch', 'excitable']);
    expect((await groomPair(plain.horse.id, plain.groom.id)).synergyScore).toBe(3);
  });

  it('Gentle, Patient and Strict grooms get nothing from Excitable; the Energetic control does', async () => {
    const control = await groomedHorse('control', 'energetic', { modifiers: excitable() });
    const others = [];
    for (const personality of ['gentle', 'patient', 'strict']) {
      const lively = await groomedHorse(`${personality}Lively`, personality, { modifiers: excitable() });
      const plain = await groomedHorse(`${personality}Plain`, personality);
      others.push({ personality, lively, plain });
    }
    for (const { horse } of [control, ...others.flatMap(o => [o.lively, o.plain])]) {
      await groomHorse({ horseId: horse.id, now: day(4) });
    }
    expect((await groomPair(control.horse.id, control.groom.id)).synergyScore).toBe(1);
    for (const { lively, plain } of others) {
      const livelyPair = await groomPair(lively.horse.id, lively.groom.id);
      const plainPair = await groomPair(plain.horse.id, plain.groom.id);
      expect(livelyPair.synergyScore).toBe(plainPair.synergyScore);
      expect(keysOf(livelyPair)).not.toContain('excitable');
      expect(livelyPair.lastDailyBreakdown).toEqual(plainPair.lastDailyBreakdown);
    }
  });

  it('a hidden or dormant Excitable with an Energetic groom is inert; an active one is not', async () => {
    const control = await groomedHorse('activeControl', 'energetic', { modifiers: excitable() });
    const hidden = await groomedHorse('hidden', 'energetic', { modifiers: traits({ hidden: ['excitable'] }) });
    const dormant = await groomedHorse('dormant', 'energetic', { modifiers: traits({ dormant: ['excitable'] }) });
    for (const { horse } of [control, hidden, dormant]) {
      await groomHorse({ horseId: horse.id, now: day(5) });
    }
    expect((await groomPair(control.horse.id, control.groom.id)).synergyScore).toBe(1);
    for (const { horse, groom } of [hidden, dormant]) {
      const row = await groomPair(horse.id, groom.id);
      expect(row.synergyScore).toBe(2);
      expect(keysOf(row)).toEqual(['timeTogether']);
    }
  });

  it("the owner's read shows the day by its authored name, and never a hidden Excitable", async () => {
    const lively = await groomedHorse('readActive', 'energetic', { modifiers: excitable() });
    const hidden = await groomedHorse('readHidden', 'energetic', { modifiers: traits({ hidden: ['excitable'] }) });
    await groomHorse({ horseId: lively.horse.id, now: day(6) });
    await groomHorse({ horseId: hidden.horse.id, now: day(6) });

    const active = await readFamiliarity(lively.horse.id);
    expect(active.status).toBe(200);
    // The pressed day was a past game day, so `today` previews the next press: -1 again.
    const [groomRow] = active.body.data.relationships.filter(r => r.staffType === 'groom');
    expect(groomRow).toMatchObject({ score: 1, activeAssignmentDays: 1 });
    // Q-DESK-546 A (Equoria-07ymp fix round 1): a groom row carries no day's gain, which differs
    // by personality fit. Old contract: today: { accrued: false, gain: 1 }; the stored day keeps it.
    expect(groomRow.today).toMatchObject({ accrued: false });
    expect(groomRow.today).not.toHaveProperty('gain');
    // Q-DESK-505 + q164 (Equoria-tj2j9): the owner's read carries each line's words, never its points
    // (old contract: the Excitable line carried points -1).
    // Q-DESK-546 A (Equoria-07ymp fix round 1): the Excitable line shows on a groom row only with an
    // Energetic groom (a pairing line), so it is withheld until the stars reveal fit. Old contract:
    // the breakdown contained { key: 'excitable', label: 'Excitable' }.
    expect(groomRow.today.breakdown).toEqual([{ key: 'timeTogether', label: 'Time together' }]);
    expect(JSON.stringify(groomRow)).not.toMatch(/excitable/i);

    const inert = await readFamiliarity(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/excitable/i);
  });
});

/**
 * Equoria-40uae.3 (owner rulings 2026-12-07, both "as built"):
 *   - Q-DESK-506 A: Adaptable helps only when an Excitable horse's day with an Energetic
 *     groom actually ends as a clash. Calm suits an Energetic groom (+1), so Excitable's
 *     -1 nets the personality points to 0 and Adaptable adds nothing: the day is 2.
 *     Independent is neutral, so the -1 is a clash and Adaptable cancels it: also 2.
 *   - Q-DESK-507 A: Aloof also cancels Excitable's -1 with an Energetic groom, so that
 *     horse gains 2 a day.
 * Same real path as above: real assignment, real "groom horse" press, real canonical pair.
 */
describe('Adaptable and Aloof beside Excitable with an Energetic groom (Equoria-40uae.3)', () => {
  const excitableWith = (...positive) => traits({ positive, negative: ['excitable'] });
  const excitableAloof = () => traits({ negative: ['excitable', 'aloof'] });

  it('Q-DESK-506 A: a Calm Excitable + Adaptable horse gains 2 a day, the same as without Adaptable', async () => {
    const adaptable = await groomedHorse('calmAdaptable', 'energetic', {
      temperament: 'Calm',
      modifiers: excitableWith('adaptable'),
    });
    const control = await groomedHorse('calmControl', 'energetic', { temperament: 'Calm', modifiers: excitable() });
    await groomHorse({ horseId: adaptable.horse.id, now: day(7) });
    await groomHorse({ horseId: control.horse.id, now: day(7) });

    const adaptablePair = await groomPair(adaptable.horse.id, adaptable.groom.id);
    expect(adaptablePair).toMatchObject({ synergyScore: 2, sessionsTogether: 1, lastDailyGain: 2 });
    expect(adaptablePair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'personalityMatch', label: 'Personalities suit each other', points: 1 },
      { key: 'excitable', label: 'Excitable', points: -1 },
    ]);
    const controlPair = await groomPair(control.horse.id, control.groom.id);
    expect(controlPair).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(controlPair.lastDailyBreakdown).toEqual(adaptablePair.lastDailyBreakdown);
  });

  it('Q-DESK-506 A: an Independent Excitable + Adaptable horse has a real clash, and Adaptable cancels it (2, against 1)', async () => {
    const adaptable = await groomedHorse('independentAdaptable', 'energetic', {
      modifiers: excitableWith('adaptable'),
    });
    const control = await groomedHorse('independentControl', 'energetic', { modifiers: excitable() });
    await groomHorse({ horseId: adaptable.horse.id, now: day(8) });
    await groomHorse({ horseId: control.horse.id, now: day(8) });

    const adaptablePair = await groomPair(adaptable.horse.id, adaptable.groom.id);
    expect(adaptablePair).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(adaptablePair.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'excitable', label: 'Excitable', points: -1 },
      { key: 'adaptable', label: 'Adaptable', points: 1 },
    ]);
    expect(await groomPair(control.horse.id, control.groom.id)).toMatchObject({ synergyScore: 1, lastDailyGain: 1 });
  });

  it('Q-DESK-507 A: an Excitable + Aloof horse gains 2 a day with an Energetic groom', async () => {
    const aloof = await groomedHorse('aloof', 'energetic', { modifiers: excitableAloof() });
    await groomHorse({ horseId: aloof.horse.id, now: day(9) });
    const first = await groomPair(aloof.horse.id, aloof.groom.id);
    expect(first).toMatchObject({ synergyScore: 2, sessionsTogether: 1, lastDailyGain: 2 });
    expect(first.lastDailyBreakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'excitable', label: 'Excitable', points: -1 },
      { key: 'aloof', label: 'Aloof', points: 1 },
    ]);

    await groomHorse({ horseId: aloof.horse.id, now: day(10) });
    expect(await groomPair(aloof.horse.id, aloof.groom.id)).toMatchObject({
      synergyScore: 4,
      sessionsTogether: 2,
      lastDailyGain: 2,
    });
  });
});
