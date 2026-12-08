/**
 * Equoria-40uae: horse–staff familiarity accrues once per Eastern game day, only
 * while the person is actively assigned (owner rulings 2026-12-02 and Q-DESK-445,
 * 2026-12-07: 0..5 a day per pair; grooms only on days the player presses "groom
 * horse", riders and trainers once per Eastern day while assigned).
 *
 * A groom's familiarity is the one canonical groom–horse pair, GroomHorseSynergy
 * (Equoria-car5d.3): its synergyScore is the familiarity and its sessionsTogether
 * the days gained. There is no second groom pair store.
 *
 * Real database, real code: grooms are assigned with the real assignment service
 * and groomed with the real "groom horse" press (over HTTP where the action
 * itself is the point); riders and trainers are assigned through the real HTTP
 * endpoints and accrue through the real nightly accrual. Nothing is mocked.
 *
 * Covered here: the groom press accrues the one groom pair and never writes the
 * wrong store; same-day retries; the nightly rider/trainer accrual, its idempotency
 * and its per-kind isolation (a failed read of one kind's pairs spares the other
 * and fails the night's run);
 * unassignment and reassignment (the gap does not count); two different people;
 * score bounds; the daily traits (Insecure days 1-7 / 8, Affectionate, Aloof,
 * Resilient, Adaptable) and inert hidden/dormant traits; personality
 * compatibility; and transaction rollback. Starting scores (People Trusting,
 * Adaptable) and the owner's read are in staffFamiliarityAssignPaths.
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
import { prismaRejectionOf } from './helpers/expectPrismaRejection.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';
import { CronJobMonitor } from '../services/jobs/cronJobMonitor.mjs';
import dailyStaffFamiliarityJob from '../services/jobs/dailyStaffFamiliarityJob.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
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

/** The canonical groom pair, with its familiarity under the shared names (score, days). */
async function groomPair(horseId, groomId) {
  const row = await prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });
  return row && { ...row, score: row.synergyScore, activeAssignmentDays: row.sessionsTogether };
}

const pair = {
  groom: groomPair,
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
  it('an assignment opens no groom pair; the first press opens the canonical pair and adds the day to it only', async () => {
    const { horse, groom } = await groomedHorse('press', 'patient', { temperament: 'Nervous' });
    // As the canonical pair always was: no row until the pair is first groomed.
    expect(await pair.groom(horse.id, groom.id)).toBeNull();

    await groomHorse({ horseId: horse.id, now: day(1) });

    const after = await prisma.groomHorseSynergy.findUnique({
      where: { groomIdHorseId: { groomId: groom.id, horseId: horse.id } },
    });
    // Nervous horse, Patient groom: base 2 + a good personality fit 1.
    expect(after).toMatchObject({
      synergyScore: 3,
      sessionsTogether: 1,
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
    expect(await pair.groom(horse.id, groom.id)).toBeNull();
  });
});

describe('one groom pair store: a real Groom Horse action (Equoria-40uae after Equoria-car5d.3)', () => {
  const groomPress = horseId => send('post', `/api/v1/grooms/care/${horseId}/groom`, {});

  it('writes one familiarity gain to the canonical groom pair; a same-day retry accrues none', async () => {
    const { horse, groom } = await groomedHorse('httpPress', 'patient', { temperament: 'Nervous' });
    // No hidden likes or dislikes (q331), so the horse-wide bond is exactly the +5 rule:
    // a drawn profile could like or dislike this Nervous horse or its breed.
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id, items: [] } });

    const pressed = await groomPress(horse.id);
    expect(pressed.status).toBe(200);
    // The horse-wide bond keeps its own rule (+5 a grooming, q87) for the foal and badge rules.
    expect(pressed.body.data.bond).toBe(5);

    const pairs = await prisma.groomHorseSynergy.findMany({ where: { horseId: horse.id } });
    expect(pairs).toHaveLength(1);
    // One gain by the familiarity rules (Q-DESK-445): base 2 + a good fit 1 = 3,
    // not the earlier pair formula's 5 x (1 + synergy).
    expect(pairs[0]).toMatchObject({
      groomId: groom.id,
      synergyScore: 3,
      sessionsTogether: 1,
      lastAccruedGameDay: gameDayIndex(new Date()),
      lastDailyGain: 3,
    });
    expect(pairs[0].lastDailyBreakdown.map(line => line.key)).toEqual(['timeTogether', 'personalityMatch']);

    const retry = await groomPress(horse.id);
    expect(retry.status).toBe(409);
    expect(retry.body).toMatchObject({ success: false, data: { code: 'alreadyGroomedToday' } });
    const direct = await prisma.$transaction(tx =>
      accrueStaffFamiliarityTx(tx, { kind: 'groom', horseId: horse.id, staffId: groom.id, now: new Date() }),
    );
    expect(direct).toEqual({ accrued: false, reason: 'alreadyAccruedToday' });
    expect(await prisma.groomHorseSynergy.findMany({ where: { horseId: horse.id } })).toEqual(pairs);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(5);
  });

  it('has no second groom familiarity store, and the read shows the canonical pair', async () => {
    // The draft's separate groom table is gone from the client and the database.
    expect(prisma.horseGroomRelationship).toBeUndefined();
    const [{ exists }] = await prisma.$queryRaw`
      SELECT to_regclass('public.horse_groom_relationships') IS NOT NULL AS "exists"`;
    expect(exists).toBe(false);

    const { horse, groom } = await groomedHorse('oneMeter', 'gentle', { temperament: 'Calm' });
    await groomHorse({ horseId: horse.id, now: day(7) });
    await groomHorse({ horseId: horse.id, now: day(8) });
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}/staff-familiarity`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    const groomViews = res.body.data.relationships.filter(r => r.staffType === 'groom');
    const canonical = await groomPair(horse.id, groom.id);
    expect(groomViews).toEqual([
      expect.objectContaining({
        staff: { id: groom.id, name: groom.name },
        score: canonical.synergyScore,
        activeAssignmentDays: canonical.sessionsTogether,
      }),
    ]);
    // Calm suits every groom: 3 a day, two days.
    expect(canonical).toMatchObject({ synergyScore: 6, sessionsTogether: 2 });
  });

  it('the nightly familiarity pass never accrues a groom: a groom pair grows only by the press', async () => {
    const pressed = await groomedHorse('nightlyPressed', 'gentle', { temperament: 'Calm' });
    const unpressed = await groomedHorse('nightlyUnpressed', 'gentle', { temperament: 'Calm' });
    await groomHorse({ horseId: pressed.horse.id, now: day(30) });
    const before = await prisma.groomHorseSynergy.findMany({
      where: { horseId: { in: [pressed.horse.id, unpressed.horse.id] } },
    });
    expect(before).toHaveLength(1);

    const summary = await accrueAssignedStaffFamiliarity({ now: day(31) });

    // No groom count in the pass, numeric top-level errors count (Equoria-40uae.1),
    // no pair opened for the groom never pressed, and the pressed pair untouched.
    expect(summary).not.toHaveProperty('groom');
    expect(summary.errors).toBe(0);
    // The pass reports exactly its game day, the errors count and the two
    // accruing kinds; no other key (a groom count included) slips in.
    expect(Object.keys(summary).sort()).toEqual(['errors', 'gameDay', 'rider', 'trainer']);
    expect(
      await prisma.groomHorseSynergy.findMany({
        where: { horseId: { in: [pressed.horse.id, unpressed.horse.id] } },
      }),
    ).toEqual(before);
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
    expect(summary.errors).toBe(0);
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

// Review v2-1 I-1 and v2-2 I-2: reading one kind's pairs failing must not cost
// the other kind its day, and must fail the night's run (the run log says
// 'error', as incrementWeeklyCareerWeeks does), never record it as a success.
// The fault is a real database error on the real rider query, with nothing
// mocked: a second connection (rowLockBarrier's barrier client, outside the
// pool under test) holds the rider assignment table, the pass's rider read
// queues behind it, and the test cancels exactly that queued statement with
// pg_cancel_backend, the same failure a dropped connection or a cancelled
// statement gives production. The lock is released at once, so the trainer read
// meets a healthy database.
//
// The pass runs through the real cron monitor under the registry's own job name
// and advisory lock, as the schedule runs it. The monitor checks the owner's
// nightly-job hold; this file's exclusive game-wide lock (leading docblock)
// prevents other locked backend suites (including hold suites) from running concurrently.
describe('a kind whose pairs cannot be read fails the nightly run', () => {
  const runLogIds = [];

  afterAll(async () => {
    await prisma.cronRunLog.deleteMany({ where: { id: { in: runLogIds } } });
  });

  it('the run fails naming the unread kind, and the other kind still gains its day', async () => {
    const horse = await makeHorse('kindFault');
    const rider = await makeRider('kindFault', 'methodical');
    const trainer = await makeTrainer('kindFault', 'focused');
    await assignRider(rider.id, horse.id);
    await assignTrainer(trainer.id, horse.id);

    const { jobName, applyLock, lockKey } = dailyStaffFamiliarityJob;
    const monitor = new CronJobMonitor();
    const startedAt = new Date(Date.now() - 1000);
    const barrierClient = createBarrierClient();
    let outcome;
    let run;
    try {
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$executeRaw`LOCK TABLE "rider_assignments" IN ACCESS EXCLUSIVE MODE`,
      );
      try {
        run = monitor
          .runWithHeartbeat(jobName, () => accrueAssignedStaffFamiliarity({ now: day(37) }), {
            applyLock,
            lockKey,
          })
          .then(
            result => ({ result }),
            error => ({ error }),
          );
        const riderRead = await queuedRiderRead(barrierClient, barrier.pid);
        await barrierClient.$queryRaw`SELECT pg_cancel_backend(${riderRead}::int) AS cancelled`;
      } finally {
        await barrier.release();
      }
      outcome = await run;
    } finally {
      // If the barrier step failed, the run is still going: let it finish before
      // the fixtures are cleaned up (its own outcome is asserted below).
      await Promise.allSettled([run]);
      await barrierClient.$disconnect();
      const runs = await prisma.cronRunLog.findMany({
        where: { jobName, startedAt: { gte: startedAt } },
        select: { id: true },
      });
      runLogIds.push(...runs.map(r => r.id));
    }

    // The pass rejected, naming the rider kind only, and the trainer kind's
    // counts are in the message.
    expect(outcome.error).toBeInstanceOf(Error);
    expect(outcome.error.message).toMatch(/\brider pairs could not be read\b/);
    expect(outcome.error.message).not.toMatch(/\btrainer pairs could not be read\b/);
    expect(outcome.error.message).toMatch(/rider: unread; trainer: \d+ accrued, \d+ skipped, 0 failed/);

    // The cron wrapper recorded the night as an error, in its heartbeat and in
    // the persisted run log.
    expect(monitor.heartbeats.get(jobName)).toMatchObject({ status: 'error' });
    const logged = await prisma.cronRunLog.findMany({
      where: { id: { in: runLogIds } },
      select: { status: true, errorMessage: true },
    });
    expect(logged).toEqual([{ status: 'error', errorMessage: outcome.error.message }]);

    // Nothing accrued for the rider pair; the trainer pair still gained its day.
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 0, activeAssignmentDays: 0 });
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });

    // Were the pass run again that game day, the riders would gain their day and
    // the trainers nothing twice: the pass is idempotent per game day.
    const rerun = await accrueAssignedStaffFamiliarity({ now: day(37) });
    expect(rerun.errors).toBe(0);
    expect(rerun.rider).toMatchObject({ failed: 0, pairsUnread: false });
    expect(await pair.rider(horse.id, rider.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
    expect(await pair.trainer(horse.id, trainer.id)).toMatchObject({ score: 2, activeAssignmentDays: 1 });
  }, 60_000);
});

/**
 * The pid of the nightly pass's rider-pair read, queued behind the barrier on
 * the rider assignment table. Only `assignedPairs('rider')` inside
 * `accrueAssignedStaffFamiliarity` filters active rider assignments by the
 * rider's `retired` flag (`"j0"."retired" = $2` in the SQL Prisma sends).
 * Other test files call the same pass and run the same query (among them
 * staffFamiliarityAssignPaths, staffFamiliarityNightlyErrors and
 * affectionateTrait). The doctrine check
 * `scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs` catalogues
 * `accrueAssignedStaffFamiliarity`, so every file that calls it, this one
 * included, holds the game-wide lock exclusive (leading docblock); that is
 * what guarantees no other test file queues a matching read behind this
 * barrier.
 */
async function queuedRiderRead(barrierClient, barrierPid, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await barrierClient.$queryRaw`
      SELECT pid::int AS pid FROM pg_stat_activity
      WHERE ${barrierPid}::int = ANY (pg_blocking_pids(pid))
        AND query LIKE '%rider_assignments%'
        AND query LIKE '%isActive%'
        AND query LIKE '%"retired" = %'
        AND query NOT LIKE '%pg_stat_activity%'
      ORDER BY pid`;
    if (rows.length === 1) {
      return Number(rows[0].pid);
    }
    if (rows.length > 1) {
      throw new Error(`Expected one queued rider-pair read behind pid ${barrierPid}; saw ${rows.length}`);
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for the rider-pair read to queue behind pid ${barrierPid}`);
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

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
    // The trainer clash comes from the one trainer matrix (constants/trainerCompatibility.mjs).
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
  it('the score stops at 100, and the database refuses anything outside the bounds', async () => {
    const { horse, groom } = await groomedHorse('ceiling', 'patient', { temperament: 'Nervous' });
    await prisma.groomHorseSynergy.create({ data: { groomId: groom.id, horseId: horse.id, synergyScore: 99 } });
    await groomHorse({ horseId: horse.id, now: day(50) });
    const capped = await pair.groom(horse.id, groom.id);
    expect(capped.score).toBe(100);
    // Equoria-40uae fix round 1. OLD CONTRACT: the stored gain was the day's
    // uncapped gain (3) while the score only moved 1, so the page said "+3 today"
    // for a score that barely moved. NEW: the stored gain is what the score moved by (1).
    expect(capped.lastDailyGain).toBe(1);

    // Asserted on the refusal's own data, not .rejects.toThrow() (see
    // __tests__/helpers/expectPrismaRejection.mjs): 23514 is check_violation.
    expect(
      await prismaRejectionOf(
        prisma.groomHorseSynergy.update({ where: { id: capped.id }, data: { lastDailyGain: 6 } }),
      ),
    ).toBe('23514 on groom_horse_synergies_lastDailyGain_range');
    const rider = await makeRider('ceiling', 'methodical');
    await assignRider(rider.id, horse.id);
    const riderRow = await pair.rider(horse.id, rider.id);
    for (const score of [101, -1]) {
      expect(
        await prismaRejectionOf(prisma.horseRiderRelationship.update({ where: { id: riderRow.id }, data: { score } })),
      ).toBe('23514 on horse_rider_relationships_score_range');
    }
    expect(
      await prismaRejectionOf(
        prisma.horseRiderRelationship.update({ where: { id: riderRow.id }, data: { lastDailyGain: 6 } }),
      ),
    ).toBe('23514 on horse_rider_relationships_lastDailyGain_range');
    expect((await pair.groom(horse.id, groom.id)).score).toBe(100);
  });

  // Equoria-zchsq. OLD CONTRACT: a groom pair stored at 110 (from before the 0..100
  // scale) was read as 100. NEW RULING (the bead's database check, migration
  // 20261208090000_groom_pair_score_range): the database refuses any score above
  // 100 and the migration capped stored ones, so 110 can no longer be planted
  // (refusal proved in grooms/__tests__/groomPairScoreRange). The same outcome is
  // kept for a full pair carrying many sessions.
  it('a groom pair already at the 100 ceiling with many sessions gains nothing', async () => {
    const { horse, groom } = await groomedHorse('overScale', 'patient', { temperament: 'Nervous' });
    await prisma.groomHorseSynergy.create({
      data: { groomId: groom.id, horseId: horse.id, synergyScore: 100, sessionsTogether: 20 },
    });
    await groomHorse({ horseId: horse.id, now: day(61) });
    expect(await pair.groom(horse.id, groom.id)).toMatchObject({
      synergyScore: 100,
      sessionsTogether: 21,
      lastDailyGain: 0,
    });
  });

  it('at 100 the recorded gain is 0, and the breakdown says why (Equoria-40uae)', async () => {
    const { horse, groom } = await groomedHorse('ceilingZero', 'patient', { temperament: 'Nervous' });
    await prisma.groomHorseSynergy.create({ data: { groomId: groom.id, horseId: horse.id, synergyScore: 100 } });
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
