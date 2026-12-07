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
    expect(groomRow.today).toMatchObject({ accrued: false, gain: 1 });
    expect(groomRow.today.breakdown).toContainEqual({ key: 'excitable', label: 'Excitable', points: -1 });

    const inert = await readFamiliarity(hidden.horse.id);
    expect(inert.status).toBe(200);
    expect(JSON.stringify(inert.body)).not.toMatch(/excitable/i);
  });
});
