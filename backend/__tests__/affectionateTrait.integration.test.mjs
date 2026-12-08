/**
 * Equoria-mm0p1: Affectionate (approved trait 4/20). Owner ruling 2026-12-07,
 * Q-DESK-513 A (the number first set in Q-DESK-445): an active Affectionate horse
 * gains +2 familiarity a day with each assigned groom, rider or trainer; with a
 * groom only on days the player presses Groom horse. Hidden or dormant traits are
 * inert (owner ruling 2026-10-19).
 *
 * The +2 is one line of the pair's day (staffFamiliarityRules.dailyFamiliarityGain),
 * inside the shared 0..5 daily clamp, written only to that pair's own store
 * (staffFamiliarityService). It never touches the horse's global bondScore and
 * never reaches a person who is not assigned to the horse.
 *
 * Real database, real code, nothing mocked: riders and trainers are assigned and
 * unassigned through the real HTTP endpoints and accrue through the real nightly
 * pass; grooms are assigned with the real assignment service and accrue through
 * the real Groom horse press.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs
 * accrueAssignedStaffFamiliarity over every player's rows.
 *
 * @gameWideLock exclusive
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
import { getTraitDefinition, traitRosterIds } from '../modules/traits/index.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  accrueAssignedStaffFamiliarity,
  accrueStaffFamiliarityTx,
} from '../modules/horses/services/staffFamiliarityService.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/** Noon Eastern on game day `n` of this file's calendar (all in the past). */
const day = n => new Date(startOfGameDayIndex(todayIndex - 60 + n).getTime() + 12 * hourMs);

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;

const affectionateLine = { key: 'affectionate', label: 'Affectionate', points: 2 };
const timeTogetherLine = { key: 'timeTogether', label: 'Time together', points: 2 };

const fondTraits = () => ({ positive: ['affectionate'], negative: [], hidden: [] });
const noTraits = () => ({ positive: [], negative: [], hidden: [] });

async function makeHorse(label, { temperament = 'Independent', modifiers = noTraits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-mm0p1-${label}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years (15 real weeks): grown on every past game day used here.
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
      name: `TestFixture-mm0p1-${label}-${RUN}`,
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
      lastName: `mm0p1-${label}-${RUN}`,
      personality,
      weeklyRate: 200,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `mm0p1-${label}-${RUN}`,
      personality,
      skillLevel: 'expert',
      speciality: 'Dressage',
      userId: user.id,
    },
  });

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

async function assignRider(riderId, horseId) {
  const res = await send('post', '/api/v1/riders/assignments', { riderId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function assignTrainer(trainerId, horseId) {
  const res = await send('post', '/api/v1/trainers/assignments', { trainerId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

/** Each kind's pair, under the shared names (score, days). */
const pair = {
  groom: async (horseId, groomId) => {
    const row = await prisma.groomHorseSynergy.findUnique({
      where: { groomIdHorseId: { groomId, horseId } },
    });
    return row && { ...row, score: row.synergyScore, days: row.sessionsTogether };
  },
  rider: async (horseId, riderId) => {
    const row = await prisma.horseRiderRelationship.findUnique({
      where: { horseRiderPair: { horseId, riderId } },
    });
    return row && { ...row, days: row.activeAssignmentDays };
  },
  trainer: async (horseId, trainerId) => {
    const row = await prisma.horseTrainerRelationship.findUnique({
      where: { horseTrainerPair: { horseId, trainerId } },
    });
    return row && { ...row, days: row.activeAssignmentDays };
  },
};

const accrueOnce = (kind, horseId, staffId, now) =>
  prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now }));

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfmm0p1-${suffix}`,
      email: `tfmm0p1-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Fond',
      lastName: 'Friends',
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
  // The pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Affectionate is on the roster as a Common, positive trait', () => {
  it('is a canonical roster trait: positive, Common, shown as "Affectionate"', () => {
    expect(traitRosterIds).toContain('affectionate');
    expect(getTraitDefinition('affectionate')).toMatchObject({
      label: 'Affectionate',
      type: 'positive',
      rarity: 'common',
    });
  });
});

describe('each assigned groom, rider and trainer gains +2 a day', () => {
  it('rider and trainer: the nightly pass gives each assigned pair one +2 line, once per game day', async () => {
    const fond = await makeHorse('fondNightly', { modifiers: fondTraits() });
    const plain = await makeHorse('plainNightly');
    // Methodical riders and Focused trainers are neutral with an Independent horse.
    const rider = await makeRider('fondNightly', 'methodical');
    const trainer = await makeTrainer('fondNightly', 'focused');
    const plainRider = await makeRider('plainNightly', 'methodical');
    const plainTrainer = await makeTrainer('plainNightly', 'focused');
    await assignRider(rider.id, fond.id);
    await assignTrainer(trainer.id, fond.id);
    await assignRider(plainRider.id, plain.id);
    await assignTrainer(plainTrainer.id, plain.id);
    const horseBefore = await prisma.horse.findUnique({ where: { id: fond.id } });

    // Run twice on the same game day: the second run grants nothing.
    await accrueAssignedStaffFamiliarity({ now: day(1) });
    await accrueAssignedStaffFamiliarity({ now: new Date(day(1).getTime() + 3 * hourMs) });
    for (const row of [await pair.rider(fond.id, rider.id), await pair.trainer(fond.id, trainer.id)]) {
      expect(row).toMatchObject({ score: 4, days: 1, lastDailyGain: 4 });
      expect(row.lastDailyBreakdown).toEqual([timeTogetherLine, affectionateLine]);
    }
    for (const row of [await pair.rider(plain.id, plainRider.id), await pair.trainer(plain.id, plainTrainer.id)]) {
      expect(row).toMatchObject({ score: 2, days: 1, lastDailyGain: 2 });
      expect(row.lastDailyBreakdown).toEqual([timeTogetherLine]);
    }
    // A direct retry on the same game day is refused, for both kinds.
    expect(await accrueOnce('rider', fond.id, rider.id, day(1))).toEqual({
      accrued: false,
      reason: 'alreadyAccruedToday',
    });
    expect(await accrueOnce('trainer', fond.id, trainer.id, day(1))).toEqual({
      accrued: false,
      reason: 'alreadyAccruedToday',
    });

    // The pass writes the pairs only: the horse row, bond included, is untouched.
    const horseAfter = await prisma.horse.findUnique({ where: { id: fond.id } });
    expect(horseAfter.bondScore).toBe(horseBefore.bondScore);
    expect(horseAfter.updatedAt.getTime()).toBe(horseBefore.updatedAt.getTime());

    // The next game day gives the next +2.
    await accrueAssignedStaffFamiliarity({ now: day(2) });
    expect(await pair.rider(fond.id, rider.id)).toMatchObject({ score: 8, days: 2 });
    expect(await pair.trainer(fond.id, trainer.id)).toMatchObject({ score: 8, days: 2 });
  });

  it('groom: +2 only on a day the player presses Groom horse; a retry and the nightly pass add nothing', async () => {
    const fond = await makeHorse('fondGroom', { modifiers: fondTraits() });
    // A Gentle groom is neutral with an Independent horse.
    const groom = await makeGroom('fondGroom', 'gentle');
    await createAssignment(groom.id, fond.id, user.id);

    // The nightly pass never accrues a groom: no press, no pair, no +2.
    await accrueAssignedStaffFamiliarity({ now: day(3) });
    expect(await pair.groom(fond.id, groom.id)).toBeNull();

    await groomHorse({ horseId: fond.id, now: day(4) });
    const pressed = await pair.groom(fond.id, groom.id);
    expect(pressed).toMatchObject({ score: 4, days: 1, lastDailyGain: 4 });
    expect(pressed.lastDailyBreakdown).toEqual([timeTogetherLine, affectionateLine]);

    // A same-day retry, by the press or directly, adds nothing.
    await expect(groomHorse({ horseId: fond.id, now: day(4) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    expect(await accrueOnce('groom', fond.id, groom.id, day(4))).toEqual({
      accrued: false,
      reason: 'alreadyAccruedToday',
    });
    // A day without a press adds nothing, even when the nightly pass runs.
    await accrueAssignedStaffFamiliarity({ now: day(5) });
    expect(await pair.groom(fond.id, groom.id)).toMatchObject({ score: 4, days: 1 });

    await groomHorse({ horseId: fond.id, now: day(6) });
    expect(await pair.groom(fond.id, groom.id)).toMatchObject({ score: 8, days: 2, lastDailyGain: 4 });
  });

  it("the horse's global bond gets nothing from Affectionate: a twin without it gains the same bond", async () => {
    const fond = await makeHorse('fondTwin', { modifiers: fondTraits() });
    const plain = await makeHorse('plainTwin');
    const groom = await makeGroom('twins', 'gentle');
    await createAssignment(groom.id, fond.id, user.id);
    await createAssignment(groom.id, plain.id, user.id);

    await groomHorse({ horseId: fond.id, now: day(7) });
    await groomHorse({ horseId: plain.id, now: day(7) });

    const [fondAfter, plainAfter] = await Promise.all([
      prisma.horse.findUnique({ where: { id: fond.id } }),
      prisma.horse.findUnique({ where: { id: plain.id } }),
    ]);
    expect(fondAfter.bondScore).toBeGreaterThan(0);
    expect(fondAfter.bondScore).toBe(plainAfter.bondScore);
    // The +2 is on the fond horse's pair only; the same groom's other pair has none.
    expect((await pair.groom(fond.id, groom.id)).score).toBe(4);
    const plainPair = await pair.groom(plain.id, groom.id);
    expect(plainPair.score).toBe(2);
    expect(plainPair.lastDailyBreakdown).toEqual([timeTogetherLine]);
  });
});

describe('only an assigned person, only an active trait', () => {
  it('a replaced rider and an unassigned trainer gain nothing; the new rider gets the +2', async () => {
    const fond = await makeHorse('fondReplaced', { modifiers: fondTraits() });
    const first = await makeRider('fondFirst', 'methodical');
    const second = await makeRider('fondSecond', 'methodical');
    const trainer = await makeTrainer('fondAway', 'focused');
    await assignRider(first.id, fond.id);
    const trainerAssignment = await assignTrainer(trainer.id, fond.id);
    await accrueAssignedStaffFamiliarity({ now: day(8) });

    // The second rider replaces the first; the trainer is taken off the horse.
    await assignRider(second.id, fond.id);
    const removed = await send('delete', `/api/v1/trainers/assignments/${trainerAssignment.id}`);
    expect(removed.status).toBe(200);
    await accrueAssignedStaffFamiliarity({ now: day(9) });

    expect(await pair.rider(fond.id, first.id)).toMatchObject({ score: 4, days: 1 });
    expect(await pair.trainer(fond.id, trainer.id)).toMatchObject({ score: 4, days: 1 });
    const replacement = await pair.rider(fond.id, second.id);
    expect(replacement).toMatchObject({ score: 4, days: 1 });
    expect(replacement.lastDailyBreakdown).toEqual([timeTogetherLine, affectionateLine]);

    // Nor does a direct accrual reach an unassigned pair.
    expect(await accrueOnce('rider', fond.id, first.id, day(10))).toEqual({
      accrued: false,
      reason: 'notAssigned',
    });
    expect(await accrueOnce('trainer', fond.id, trainer.id, day(10))).toEqual({
      accrued: false,
      reason: 'notAssigned',
    });
    expect(await pair.rider(fond.id, first.id)).toMatchObject({ score: 4, days: 1 });
    expect(await pair.trainer(fond.id, trainer.id)).toMatchObject({ score: 4, days: 1 });
  });

  it('a hidden or dormant Affectionate is inert for groom, rider and trainer alike', async () => {
    const hiddenHorse = await makeHorse('hiddenFond', {
      modifiers: { positive: [], negative: [], hidden: ['affectionate'] },
    });
    const dormantHorse = await makeHorse('dormantFond', {
      modifiers: { positive: ['affectionate'], negative: [], hidden: [], dormant: ['affectionate'] },
    });
    const people = [];
    for (const [label, horse] of [
      ['hiddenFond', hiddenHorse],
      ['dormantFond', dormantHorse],
    ]) {
      const groom = await makeGroom(label, 'gentle');
      const rider = await makeRider(label, 'methodical');
      const trainer = await makeTrainer(label, 'focused');
      await createAssignment(groom.id, horse.id, user.id);
      await assignRider(rider.id, horse.id);
      await assignTrainer(trainer.id, horse.id);
      people.push({ horse, groom, rider, trainer });
    }

    await accrueAssignedStaffFamiliarity({ now: day(11) });
    for (const { horse } of people) {
      await groomHorse({ horseId: horse.id, now: day(11) });
    }

    for (const { horse, groom, rider, trainer } of people) {
      for (const row of [
        await pair.groom(horse.id, groom.id),
        await pair.rider(horse.id, rider.id),
        await pair.trainer(horse.id, trainer.id),
      ]) {
        expect(row).toMatchObject({ score: 2, days: 1, lastDailyGain: 2 });
        expect(row.lastDailyBreakdown).toEqual([timeTogetherLine]);
      }
    }
  });
});

describe('the daily clamp and transactions', () => {
  it('the +2 sits inside the 0..5 day and the 0..100 scale', async () => {
    // A Patient trainer suits a Nervous horse: 2 + 1 + 2 = 5, the most a day can give.
    const nervous = await makeHorse('fondNervous', { temperament: 'Nervous', modifiers: fondTraits() });
    const patient = await makeTrainer('fondNervous', 'patient');
    await assignTrainer(patient.id, nervous.id);
    // A rider pair two points from the top: the day's 4 is held to the 2 that fit.
    const nearTop = await makeHorse('fondNearTop', { modifiers: fondTraits() });
    const rider = await makeRider('fondNearTop', 'methodical');
    await assignRider(rider.id, nearTop.id);
    await prisma.horseRiderRelationship.update({
      where: { horseRiderPair: { horseId: nearTop.id, riderId: rider.id } },
      data: { score: 98 },
    });

    await accrueAssignedStaffFamiliarity({ now: day(12) });

    const suited = await pair.trainer(nervous.id, patient.id);
    expect(suited).toMatchObject({ score: 5, lastDailyGain: 5 });
    expect(suited.lastDailyBreakdown.map(line => line.key)).toEqual([
      'timeTogether',
      'personalityMatch',
      'affectionate',
    ]);
    const top = await pair.rider(nearTop.id, rider.id);
    expect(top).toMatchObject({ score: 100, lastDailyGain: 2 });
    expect(top.lastDailyBreakdown).toEqual([
      timeTogetherLine,
      affectionateLine,
      { key: 'dailyLimit', label: 'Top of the scale', points: -2 },
    ]);

    // At the top, a later day adds nothing and the breakdown still adds up.
    await accrueAssignedStaffFamiliarity({ now: day(13) });
    const full = await pair.rider(nearTop.id, rider.id);
    expect(full).toMatchObject({ score: 100, lastDailyGain: 0 });
    expect(full.lastDailyBreakdown.reduce((sum, line) => sum + line.points, 0)).toBe(0);
  });

  it('a rolled-back Affectionate day leaves no trace, and the day is still there to be had', async () => {
    const fond = await makeHorse('fondRollback', { modifiers: fondTraits() });
    const rider = await makeRider('fondRollback', 'methodical');
    await assignRider(rider.id, fond.id);
    const before = await pair.rider(fond.id, rider.id);

    await expect(
      prisma.$transaction(async tx => {
        const result = await accrueStaffFamiliarityTx(tx, {
          kind: 'rider',
          horseId: fond.id,
          staffId: rider.id,
          now: day(14),
        });
        expect(result).toMatchObject({ accrued: true, gain: 4 });
        expect(result.breakdown).toContainEqual(affectionateLine);
        throw new Error('the rest of the transaction failed');
      }),
    ).rejects.toThrow('the rest of the transaction failed');

    expect(await pair.rider(fond.id, rider.id)).toEqual(before);

    await accrueAssignedStaffFamiliarity({ now: day(14) });
    expect(await pair.rider(fond.id, rider.id)).toMatchObject({ score: 4, days: 1, lastDailyGain: 4 });
  });

  it('two accruals of one pair in flight on the same day grant the +2 once', async () => {
    const fond = await makeHorse('fondRace', { modifiers: fondTraits() });
    const trainer = await makeTrainer('fondRace', 'focused');
    await assignTrainer(trainer.id, fond.id);

    const results = await Promise.all([
      accrueOnce('trainer', fond.id, trainer.id, day(15)),
      accrueOnce('trainer', fond.id, trainer.id, day(15)),
    ]);
    expect(results.filter(result => result.accrued)).toHaveLength(1);
    expect(await pair.trainer(fond.id, trainer.id)).toMatchObject({ score: 4, days: 1 });
  });
});
