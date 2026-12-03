/**
 * Equoria-40uae: horse–staff familiarity accrues once per Eastern game day, only
 * while the person is actively assigned (owner ruling 2026-12-02).
 *
 * Real database, real code: grooms are assigned with the real assignment service
 * and groomed with the real "groom horse" press; riders and trainers are assigned
 * through the real HTTP endpoints and accrue through the real nightly accrual.
 * Nothing is mocked.
 *
 * Covered here: the groom press accrues the groom pair and never writes the wrong
 * store; same-day retries; the nightly rider/trainer accrual and its idempotency;
 * unassignment and reassignment (the gap does not count); two different people;
 * score bounds; the daily traits (Insecure days 1-7 / 8, Affectionate, Aloof,
 * Resilient, Adaptable) and inert hidden/dormant traits; personality
 * compatibility; and transaction rollback. Starting scores (People Trusting,
 * Adaptable) and the owner's read are in staffFamiliarityAssignPaths.
 *
 * Game days used are in the past, so no fixture row is ever ahead of real time.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { prismaRejectionOf } from './helpers/expectPrismaRejection.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  accrueAssignedStaffFamiliarity,
  accrueStaffFamiliarityTx,
} from '../modules/horses/services/staffFamiliarityService.mjs';
import { trainerCompatibility } from '../constants/trainerCompatibility.mjs';
import { trainerCompatibility as trainerModifiersMatrix } from '../modules/trainers/services/trainerModifiers.mjs';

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

const noTraits = () => ({ positive: [], negative: [], hidden: [] });

async function makeHorse(label, { temperament = 'Independent', modifiers = noTraits() } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-40uae-${label}-${RUN}`,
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
      name: `TestFixture-40uae-${label}-${RUN}`,
      speciality: 'general',
      personality,
      skillLevel: 'expert',
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });

const makeRider = (label, personality) =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae-${label}-${RUN}`,
      personality,
      weeklyRate: 200,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae-${label}-${RUN}`,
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

const pair = {
  groom: (horseId, groomId) =>
    prisma.horseGroomRelationship.findUnique({ where: { horseGroomPair: { horseId, groomId } } }),
  rider: (horseId, riderId) =>
    prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } }),
  trainer: (horseId, trainerId) =>
    prisma.horseTrainerRelationship.findUnique({
      where: { horseTrainerPair: { horseId, trainerId } },
    }),
};

/** A horse with one groom of `personality`, assigned through the real service. */
async function groomedHorse(label, personality, horseOptions) {
  const horse = await makeHorse(label, horseOptions);
  const groom = await makeGroom(label, personality);
  await createAssignment(groom.id, horse.id, user.id);
  return { horse, groom };
}

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf40uae-acc-${suffix}`,
      email: `tf40uae-acc-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Familiar',
      lastName: 'Faces',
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

describe('the groom pair grows with the daily "groom horse" press', () => {
  it('a new assignment opens the pair at 0, and one press adds the day to the pair only', async () => {
    const { horse, groom } = await groomedHorse('press', 'patient', { temperament: 'Nervous' });
    const opened = await pair.groom(horse.id, groom.id);
    expect(opened).toMatchObject({ score: 0, startingScore: 0, activeAssignmentDays: 0 });
    expect(opened.lastAccruedGameDay).toBeNull();

    await groomHorse({ horseId: horse.id, now: day(1) });

    const after = await pair.groom(horse.id, groom.id);
    // Nervous horse, Patient groom: base 2 + a good personality fit 1.
    expect(after).toMatchObject({
      score: 3,
      activeAssignmentDays: 1,
      lastAccruedGameDay: gameDayIndex(day(1)),
      lastDailyGain: 3,
    });
    expect(after.lastDailyBreakdown.map(line => line.key)).toEqual(['timeTogether', 'personalityMatch']);

    // The global bond follows its own rule, recorded on the interaction; the
    // assignment's legacy bond column is untouched.
    const interaction = await prisma.groomInteraction.findFirst({
      where: { foalId: horse.id },
      select: { bondingChange: true },
    });
    const horseAfter = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(horseAfter.bondScore).toBe(interaction.bondingChange);
    const assignment = await prisma.groomAssignment.findFirst({ where: { foalId: horse.id } });
    expect(assignment.bondScore).toBe(0);
  });

  it('a same-day retry adds nothing, and the next game day adds again', async () => {
    const { horse, groom } = await groomedHorse('retry', 'gentle');
    await groomHorse({ horseId: horse.id, now: day(2) });
    await expect(groomHorse({ horseId: horse.id, now: day(2) })).rejects.toMatchObject({
      code: 'alreadyGroomedToday',
    });
    const direct = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: horse.id, staffId: groom.id, now: day(2) }),
    );
    expect(direct).toEqual({ accrued: false, reason: 'alreadyAccruedToday' });
    expect(await pair.groom(horse.id, groom.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });

    await groomHorse({ horseId: horse.id, now: day(3) });
    expect(await pair.groom(horse.id, groom.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });
  });

  it('an accrual writes only the pair: the horse row is left exactly as it was', async () => {
    const { horse, groom } = await groomedHorse('store', 'gentle', { temperament: 'Calm' });
    const before = await prisma.horse.findUnique({ where: { id: horse.id } });
    const result = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: horse.id, staffId: groom.id, now: day(4) }),
    );
    // Calm suits every groom: 2 + 1.
    expect(result).toMatchObject({ accrued: true, gain: 3, score: 3, activeAssignmentDays: 1 });
    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after.bondScore).toBe(before.bondScore);
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });

  it('personality compatibility: the same Nervous horse gains 3 with a Patient groom and 1 with a Strict one', async () => {
    const patient = await groomedHorse('patient', 'patient', { temperament: 'Nervous' });
    const strict = await groomedHorse('strict', 'strict', { temperament: 'Nervous' });
    await groomHorse({ horseId: patient.horse.id, now: day(5) });
    await groomHorse({ horseId: strict.horse.id, now: day(5) });
    expect((await pair.groom(patient.horse.id, patient.groom.id)).score).toBe(3);
    expect((await pair.groom(strict.horse.id, strict.groom.id)).score).toBe(1);
  });

  it('a groom who is no longer assigned gains nothing', async () => {
    const { horse, groom } = await groomedHorse('ended', 'gentle');
    await prisma.groomAssignment.updateMany({
      where: { foalId: horse.id, groomId: groom.id },
      data: { isActive: false, endDate: day(6) },
    });
    const result = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: horse.id, staffId: groom.id, now: day(6) }),
    );
    expect(result).toEqual({ accrued: false, reason: 'notAssigned' });
    expect(await pair.groom(horse.id, groom.id)).toMatchObject({ score: 0, activeAssignmentDays: 0 });
  });
});

describe('riders and trainers accrue in the nightly familiarity pass', () => {
  it('accrues each assigned pair once per game day, however often it runs', async () => {
    const horse = await makeHorse('nightly');
    const rider = await makeRider('nightly', 'methodical');
    const trainer = await makeTrainer('nightly', 'focused');
    await assignRider(rider.id, horse.id);
    await assignTrainer(trainer.id, horse.id);

    await accrueAssignedStaffFamiliarity({ now: day(10) });
    await accrueAssignedStaffFamiliarity({ now: new Date(day(10).getTime() + 3 * hourMs) });
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });

    const summary = await accrueAssignedStaffFamiliarity({ now: day(11) });
    expect(summary.gameDay).toBe(gameDayIndex(day(11)));
    expect(summary.rider.failed).toBe(0);
    expect(summary.trainer.failed).toBe(0);
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });
  });

  it('stops while unassigned, resumes the same row on reassignment, and the gap is not a day', async () => {
    const horse = await makeHorse('gap');
    const first = await makeRider('gapFirst', 'methodical');
    const second = await makeRider('gapSecond', 'intuitive');
    await assignRider(first.id, horse.id);
    await accrueAssignedStaffFamiliarity({ now: day(20) });

    // A second rider replaces the first (the assign path ends the first assignment).
    await assignRider(second.id, horse.id);
    await accrueAssignedStaffFamiliarity({ now: day(21) });
    await accrueAssignedStaffFamiliarity({ now: day(22) });
    const firstAway = await pair.rider(horse.id, first.id);
    expect(firstAway).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    // Two different people, two different records.
    expect(await pair.rider(horse.id, second.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });

    // The first rider returns: same row, same score, no start bonus again.
    await assignRider(first.id, horse.id);
    const back = await pair.rider(horse.id, first.id);
    expect(back.id).toBe(firstAway.id);
    expect(back).toMatchObject({ score: 2, startingScore: 0, activeAssignmentDays: 1 });
    expect(back.lastAssignedAt.getTime()).toBeGreaterThan(firstAway.lastAssignedAt.getTime());

    await accrueAssignedStaffFamiliarity({ now: day(23) });
    expect(await pair.rider(horse.id, first.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });
    // The replaced second rider is now the one away.
    expect(await pair.rider(horse.id, second.id)).toMatchObject({ score: 4, activeAssignmentDays: 2 });
  });

  it("a rider on another player's staff gains nothing from this horse", async () => {
    const horse = await makeHorse('foreign');
    const rider = await makeRider('foreign', 'methodical');
    await assignRider(rider.id, horse.id);
    const stranger = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `tf40uae-str-${RUN}`,
        email: `tf40uae-str-${RUN}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Some',
        lastName: 'Stranger',
      },
    });
    cleanup.add(() => prisma.user.deleteMany({ where: { id: stranger.id } }), 'stranger');
    // The horse is sold; the old assignment row is still marked active.
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: stranger.id } });
    await accrueAssignedStaffFamiliarity({ now: day(24) });
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 0, activeAssignmentDays: 0 });
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: user.id } });
  });
});

describe('daily traits act on the pair, in order; hidden and dormant traits are inert', () => {
  it('Insecure: +1 on active days 1-7, +2 from day 8, and a gap does not use up a day', async () => {
    const horse = await makeHorse('insecure', {
      modifiers: { positive: [], negative: ['insecure'], hidden: [] },
    });
    const trainer = await makeTrainer('insecure', 'focused');
    const assignment = await assignTrainer(trainer.id, horse.id);
    const gains = [];
    for (const n of [30, 31, 32]) {
      const r = await prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, { kind: 'trainer', horseId: horse.id, staffId: trainer.id, now: day(n) }),
      );
      gains.push(r.gain);
    }
    // Away for days 33-35: unassigned, so those days are not counted.
    await send('delete', `/api/v1/trainers/assignments/${assignment.id}`);
    for (const n of [33, 34, 35]) {
      const r = await prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, { kind: 'trainer', horseId: horse.id, staffId: trainer.id, now: day(n) }),
      );
      expect(r).toEqual({ accrued: false, reason: 'notAssigned' });
    }
    await assignTrainer(trainer.id, horse.id);
    for (const n of [36, 37, 38, 39, 40, 41]) {
      const r = await prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, { kind: 'trainer', horseId: horse.id, staffId: trainer.id, now: day(n) }),
      );
      gains.push(r.gain);
    }
    expect(gains).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({
      score: 11,
      activeAssignmentDays: 9,
    });
  });

  it('Affectionate adds +2; Aloof cancels a good fit but keeps the base', async () => {
    const fond = await groomedHorse('affectionate', 'gentle', {
      modifiers: { positive: ['affectionate'], negative: [], hidden: [] },
    });
    const distant = await groomedHorse('aloof', 'patient', {
      temperament: 'Nervous',
      modifiers: { positive: [], negative: ['aloof'], hidden: [] },
    });
    await groomHorse({ horseId: fond.horse.id, now: day(42) });
    await groomHorse({ horseId: distant.horse.id, now: day(42) });
    expect((await pair.groom(fond.horse.id, fond.groom.id)).score).toBe(4);
    const aloof = await pair.groom(distant.horse.id, distant.groom.id);
    expect(aloof.score).toBe(2);
    expect(aloof.lastDailyBreakdown.map(line => line.key)).toEqual(['timeTogether', 'personalityMatch', 'aloof']);
  });

  it("Resilient cancels a Strict groom's clash; Adaptable cancels a Competitive trainer's clash", async () => {
    // The trainer clash comes from the one trainer matrix: the trainers module
    // re-exports the same object, not a copy.
    expect(trainerModifiersMatrix).toBe(trainerCompatibility);
    const steady = await groomedHorse('resilient', 'strict', {
      temperament: 'Nervous',
      modifiers: { positive: ['resilient'], negative: [], hidden: [] },
    });
    await groomHorse({ horseId: steady.horse.id, now: day(43) });
    expect((await pair.groom(steady.horse.id, steady.groom.id)).score).toBe(2);

    const horse = await makeHorse('adaptableDaily', {
      temperament: 'Nervous',
      modifiers: { positive: ['adaptable'], negative: [], hidden: [] },
    });
    const trainer = await makeTrainer('adaptableDaily', 'competitive');
    await assignTrainer(trainer.id, horse.id);
    await accrueAssignedStaffFamiliarity({ now: day(43) });
    const adapted = await pair.trainer(horse.id, trainer.id);
    expect(adapted.score).toBe(2);
    expect(adapted.lastDailyBreakdown.map(line => line.key)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
  });

  it('a Fearful horse clashes with a Daring rider; a hidden or dormant trait changes nothing', async () => {
    const fearful = await makeHorse('fearful', {
      modifiers: { positive: [], negative: ['fearful'], hidden: [] },
    });
    const daring = await makeRider('fearful', 'daring');
    await assignRider(daring.id, fearful.id);

    const inert = await makeHorse('inert', {
      temperament: 'Nervous',
      modifiers: {
        positive: [],
        negative: [],
        hidden: ['affectionate', 'fearful', 'insecure'],
        dormant: ['aloof'],
      },
    });
    const daringToo = await makeRider('inert', 'daring');
    await assignRider(daringToo.id, inert.id);
    const strictGroom = await makeGroom('inertStrict', 'strict');
    await createAssignment(strictGroom.id, inert.id, user.id);

    await accrueAssignedStaffFamiliarity({ now: day(44) });
    await groomHorse({ horseId: inert.id, now: day(44) });

    expect((await pair.rider(fearful.id, daring.id)).score).toBe(1);
    // Hidden Fearful/Insecure: no rider clash; hidden Affectionate: no +2.
    expect((await pair.rider(inert.id, daringToo.id)).score).toBe(2);
    // Dormant Aloof does not cancel the Strict groom's clash with a Nervous horse.
    const groomPair = await pair.groom(inert.id, strictGroom.id);
    expect(groomPair.score).toBe(1);
    expect(groomPair.lastDailyBreakdown.map(line => line.key)).toEqual(['timeTogether', 'personalityClash']);
  });
});

describe('bounds and transactions', () => {
  it('the score stops at 100, and the database refuses anything outside 0..100', async () => {
    const { horse, groom } = await groomedHorse('ceiling', 'patient', { temperament: 'Nervous' });
    await prisma.horseGroomRelationship.update({
      where: { horseGroomPair: { horseId: horse.id, groomId: groom.id } },
      data: { score: 99 },
    });
    await groomHorse({ horseId: horse.id, now: day(50) });
    const capped = await pair.groom(horse.id, groom.id);
    expect(capped.score).toBe(100);
    // Equoria-40uae fix round 1. OLD CONTRACT: the stored gain was the day's
    // uncapped gain (3) while the score only moved 1, so the page said "+3 today"
    // for a score that barely moved. NEW: the stored gain is what the score moved by (1).
    expect(capped.lastDailyGain).toBe(1);

    // Asserted on the refusal's own data, not .rejects.toThrow() (see
    // __tests__/helpers/expectPrismaRejection.mjs): 23514 is check_violation.
    for (const score of [101, -1]) {
      expect(
        await prismaRejectionOf(prisma.horseGroomRelationship.update({ where: { id: capped.id }, data: { score } })),
      ).toBe('23514 on horse_groom_relationships_score_range');
    }
    expect(
      await prismaRejectionOf(
        prisma.horseGroomRelationship.update({ where: { id: capped.id }, data: { lastDailyGain: 6 } }),
      ),
    ).toBe('23514 on horse_groom_relationships_lastDailyGain_range');
    expect((await pair.groom(horse.id, groom.id)).score).toBe(100);
  });

  it('at 100 the recorded gain is 0, and the breakdown says why (Equoria-40uae)', async () => {
    const { horse, groom } = await groomedHorse('ceilingZero', 'patient', { temperament: 'Nervous' });
    await prisma.horseGroomRelationship.update({
      where: { horseGroomPair: { horseId: horse.id, groomId: groom.id } },
      data: { score: 100 },
    });
    await groomHorse({ horseId: horse.id, now: day(60) });

    const full = await pair.groom(horse.id, groom.id);
    expect(full.score).toBe(100);
    expect(full.lastDailyGain).toBe(0);
    const lines = full.lastDailyBreakdown;
    expect(lines.reduce((sum, line) => sum + line.points, 0)).toBe(0);
    expect(lines.at(-1)).toEqual({ key: 'dailyLimit', label: 'Top of the scale', points: -3 });
  });

  it('an accrual in a transaction that fails leaves no trace', async () => {
    const horse = await makeHorse('rollback');
    const rider = await makeRider('rollback', 'methodical');
    await assignRider(rider.id, horse.id);
    const before = await pair.rider(horse.id, rider.id);

    await expect(
      prisma.$transaction(async tx => {
        const result = await accrueStaffFamiliarityTx(tx, {
          kind: 'rider',
          horseId: horse.id,
          staffId: rider.id,
          now: day(51),
        });
        expect(result.accrued).toBe(true);
        throw new Error('the rest of the transaction failed');
      }),
    ).rejects.toThrow('the rest of the transaction failed');

    const after = await pair.rider(horse.id, rider.id);
    expect(after).toEqual(before);

    // The day is still there to be had once nothing fails.
    await accrueAssignedStaffFamiliarity({ now: day(51) });
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
  });

  it('two accruals of one pair in flight on the same day add one day', async () => {
    const horse = await makeHorse('race');
    const trainer = await makeTrainer('race', 'focused');
    await assignTrainer(trainer.id, horse.id);
    const run = () =>
      prisma.$transaction(tx =>
        accrueStaffFamiliarityTx(tx, { kind: 'trainer', horseId: horse.id, staffId: trainer.id, now: day(52) }),
      );
    const results = await Promise.all([run(), run()]);
    expect(results.filter(r => r.accrued)).toHaveLength(1);
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
  });
});
