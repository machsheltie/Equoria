/**
 * Equoria-wnxpi: People Trusting, approved trait 12/20 (owner ruling Q-DESK-513,
 * 2026-12-07): "a brand-new groom, rider or trainer starts at familiarity 5
 * instead of 0."
 *
 * People Trusting acts only through the one horse–staff familiarity store
 * (Equoria-40uae), when a pair row is first created:
 *   - a genuinely new groom, rider or trainer pair starts at 5; without the trait,
 *     at 0;
 *   - only an active People Trusting (revealed, not dormant) acts; a hidden or
 *     dormant one is inert;
 *   - a returning person resumes the stored score: reassignment, a repeated
 *     request, a repeated open and two opens racing for the same pair never give
 *     the 5 again;
 *   - with an Adaptable horse's qualifying new rider the larger start applies:
 *     10, never 15;
 *   - nobody else's pair and the horse's global bondScore are untouched.
 *
 * Real database and real code: riders and trainers are assigned over the real
 * HTTP routes, grooms with the real assignment service and the real "groom horse"
 * press, days with the per-pair accrual the nightly pass runs. The races hold the
 * first open's uncommitted row and start the second open only once it is queued
 * behind it. Nothing is mocked. Game days used are in the past.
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
import { raceUnderLock } from '../modules/staff/__tests__/helpers/staffFixtures.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment, removeAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  accrueStaffFamiliarityTx,
  openStaffFamiliarityTx,
} from '../modules/horses/services/staffFamiliarityService.mjs';
import { getTraitDefinition, playerTraitDefinition, traitRosterIds } from '../modules/traits/index.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/** Noon Eastern on game day `n` of this file's calendar (all in the past; the horses are grown). */
const day = n => new Date(startOfGameDayIndex(todayIndex - 60 + n).getTime() + 12 * hourMs);

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;

/** Horse.epigeneticModifiers with the given active, hidden and dormant traits. */
const traitsOf = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const activeTrusting = traitsOf({ positive: ['peopleTrusting'] });
const hiddenTrusting = traitsOf({ hidden: ['peopleTrusting'] });
// Revealed once, switched off since: dormant is inert, like hidden.
const dormantTrusting = traitsOf({ positive: ['peopleTrusting'], dormant: ['peopleTrusting'] });

const staffKinds = ['groom', 'rider', 'trainer'];

function makeHorse(label, { modifiers = traitsOf(), bondScore = 0 } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-wnxpi-${label}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years (15 real weeks): grown on every past game day used here.
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore,
      // Independent with a Gentle groom, a Methodical rider and a Focused trainer:
      // no personality line in any day, so each day is the base 2.
      temperament: 'Independent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
}

const makeGroom = label =>
  prisma.groom.create({
    data: {
      name: `TestFixture-wnxpi-${label}-${RUN}`,
      personality: 'gentle',
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });

const makeRider = label =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `wnxpi-${label}-${RUN}`,
      personality: 'methodical',
      weeklyRate: 200,
      userId: user.id,
    },
  });

const makeTrainer = label =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `wnxpi-${label}-${RUN}`,
      personality: 'focused',
      skillLevel: 'expert',
      speciality: 'Dressage',
      userId: user.id,
    },
  });

const makeStaff = { groom: makeGroom, rider: makeRider, trainer: makeTrainer };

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

const assignRoute = { rider: '/api/v1/riders/assignments', trainer: '/api/v1/trainers/assignments' };
const staffKey = { groom: 'groomId', rider: 'riderId', trainer: 'trainerId' };

/** Assign through the live door; returns the assignment id. */
async function assign(kind, staffId, horseId) {
  if (kind === 'groom') {
    return (await createAssignment(staffId, horseId, user.id)).assignment.id;
  }
  const res = await send('post', assignRoute[kind], { [staffKey[kind]]: staffId, horseId });
  expect(res.status).toBe(201);
  return res.body.data.id;
}

/** Unassign through the live door. */
async function unassign(kind, assignmentId) {
  if (kind === 'groom') {
    await removeAssignment(assignmentId, user.id);
    return;
  }
  expect((await send('delete', `${assignRoute[kind]}/${assignmentId}`)).status).toBe(200);
}

/**
 * The pair as one shape for every kind: the groom pair (GroomHorseSynergy) keeps its
 * score in synergyScore and its days in sessionsTogether, and stores no starting score.
 */
async function pairOf(kind, horseId, staffId) {
  if (kind === 'groom') {
    const row = await prisma.groomHorseSynergy.findUnique({
      where: { groomIdHorseId: { groomId: staffId, horseId } },
    });
    return row && { id: row.id, score: row.synergyScore, days: row.sessionsTogether };
  }
  const row =
    kind === 'rider'
      ? await prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId: staffId } } })
      : await prisma.horseTrainerRelationship.findUnique({
          where: { horseTrainerPair: { horseId, trainerId: staffId } },
        });
  return row && { id: row.id, score: row.score, days: row.activeAssignmentDays, startingScore: row.startingScore };
}

const pairCount = (kind, horseId) =>
  ({
    groom: () => prisma.groomHorseSynergy.count({ where: { horseId } }),
    rider: () => prisma.horseRiderRelationship.count({ where: { horseId } }),
    trainer: () => prisma.horseTrainerRelationship.count({ where: { horseId } }),
  })[kind]();

/**
 * Assign and open the pair, as the game does: a rider or trainer pair opens on
 * assignment; a groom pair opens with the pair's first "groom horse" press, which
 * also gives that day (so a groom's score is the start plus that day's 2).
 */
async function assignAndOpen(kind, staffId, horseId, n) {
  const assignmentId = await assign(kind, staffId, horseId);
  if (kind === 'groom') {
    await groomHorse({ horseId, now: day(n) });
  }
  return assignmentId;
}

/** One day for a pair: a groom by the press, a rider or trainer by the nightly per-pair accrual. */
async function oneDay(kind, horseId, staffId, n) {
  if (kind === 'groom') {
    await groomHorse({ horseId, now: day(n) });
    return;
  }
  await prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now: day(n) }));
}

const openTx = (kind, horseId, staffId) => tx => openStaffFamiliarityTx(tx, { kind, horseId, staffId });

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfwnxpi-${suffix}`,
      email: `tfwnxpi-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Trusting',
      lastName: 'Horses',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const ids = () => [...horseIds];
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { horseId: { in: ids() } } }), 'riderAssignments');
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { horseId: { in: ids() } } }), 'trainerAssignments');
  // The pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('People Trusting is one canonical, positive, Uncommon roster trait', () => {
  it('appears once on the roster and in the reveal settings, positive and Uncommon', () => {
    expect(traitRosterIds.filter(id => id.toLowerCase() === 'peopletrusting')).toEqual(['peopleTrusting']);
    expect(getTraitDefinition('peopleTrusting')).toMatchObject({
      label: 'People Trusting',
      type: 'positive',
      rarity: 'uncommon',
    });
    expect(traitRevealSettings.traitPolarity.peopleTrusting).toBe('positive');
    expect(traitRevealSettings.traitRarity.peopleTrusting).toBe('uncommon');
    // Players read the authored name and never the rarity.
    expect(playerTraitDefinition('peopleTrusting')).toEqual(
      expect.objectContaining({ label: 'People Trusting', type: 'positive' }),
    );
    expect(playerTraitDefinition('peopleTrusting')).not.toHaveProperty('rarity');
  });
});

describe('a genuinely new person starts at 5', () => {
  it.each(staffKinds)('%s: People Trusting starts the new pair at 5, a plain horse at 0', async kind => {
    const trusting = await makeHorse(`new-${kind}`, { modifiers: activeTrusting });
    const plain = await makeHorse(`newControl-${kind}`);
    const person = await makeStaff[kind](`new-${kind}`);
    const control = await makeStaff[kind](`newControl-${kind}`);
    await assignAndOpen(kind, person.id, trusting.id, 1);
    await assignAndOpen(kind, control.id, plain.id, 1);
    if (kind === 'groom') {
      // Opened by the first press, which gives that day's base 2 on top of the start.
      expect(await pairOf(kind, trusting.id, person.id)).toMatchObject({ score: 7, days: 1 });
      expect(await pairOf(kind, plain.id, control.id)).toMatchObject({ score: 2, days: 1 });
    } else {
      expect(await pairOf(kind, trusting.id, person.id)).toMatchObject({ score: 5, startingScore: 5, days: 0 });
      expect(await pairOf(kind, plain.id, control.id)).toMatchObject({ score: 0, startingScore: 0, days: 0 });
    }
  });

  it('a groom pair opened before its first press starts at exactly 5', async () => {
    const horse = await makeHorse('groomOpen', { modifiers: activeTrusting });
    const groom = await makeGroom('groomOpen');
    await assign('groom', groom.id, horse.id);
    await prisma.$transaction(openTx('groom', horse.id, groom.id));
    expect(await pairOf('groom', horse.id, groom.id)).toMatchObject({ score: 5, days: 0 });
  });

  it.each([
    ['hidden', hiddenTrusting],
    ['dormant', dormantTrusting],
  ])('a %s People Trusting gives no start to a groom, a rider or a trainer', async (label, modifiers) => {
    const horse = await makeHorse(`inert-${label}`, { modifiers });
    for (const kind of staffKinds) {
      const person = await makeStaff[kind](`inert-${label}-${kind}`);
      await assignAndOpen(kind, person.id, horse.id, 2);
      expect((await pairOf(kind, horse.id, person.id)).score).toBe(kind === 'groom' ? 2 : 0);
    }
  });
});

describe('reassignment and retries never give the 5 again', () => {
  it.each(staffKinds)('%s: unassigned and reassigned, the pair resumes its own score', async kind => {
    const horse = await makeHorse(`resume-${kind}`, { modifiers: activeTrusting });
    const person = await makeStaff[kind](`resume-${kind}`);
    const first = await assignAndOpen(kind, person.id, horse.id, 3);
    await oneDay(kind, horse.id, person.id, 4);
    const before = await pairOf(kind, horse.id, person.id);
    // groom: 5 + two pressed days; rider/trainer: 5 + one day.
    expect(before.score).toBe(kind === 'groom' ? 9 : 7);

    await unassign(kind, first);
    expect(await pairOf(kind, horse.id, person.id)).toEqual(before);
    await assign(kind, person.id, horse.id);
    // Not restarted at 5, not given 5 more.
    expect(await pairOf(kind, horse.id, person.id)).toEqual(before);

    await oneDay(kind, horse.id, person.id, 5);
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(before.score + 2);
    expect(await pairCount(kind, horse.id)).toBe(1);
  });

  it.each(['rider', 'trainer'])('%s: a repeated assignment request is refused and changes nothing', async kind => {
    const horse = await makeHorse(`repeat-${kind}`, { modifiers: activeTrusting });
    const person = await makeStaff[kind](`repeat-${kind}`);
    await assign(kind, person.id, horse.id);
    await oneDay(kind, horse.id, person.id, 6);
    const before = await pairOf(kind, horse.id, person.id);
    expect(before.score).toBe(7);

    const again = await send('post', assignRoute[kind], { [staffKey[kind]]: person.id, horseId: horse.id });
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect(await pairOf(kind, horse.id, person.id)).toEqual(before);
    expect(await pairCount(kind, horse.id)).toBe(1);
  });

  it('a second "groom horse" press the same day is refused and gives nothing', async () => {
    const horse = await makeHorse('repeatGroom', { modifiers: activeTrusting });
    const groom = await makeGroom('repeatGroom');
    await assignAndOpen('groom', groom.id, horse.id, 7);
    const before = await pairOf('groom', horse.id, groom.id);
    expect(before.score).toBe(7);
    await expect(groomHorse({ horseId: horse.id, now: day(7) })).rejects.toThrow();
    expect(await pairOf('groom', horse.id, groom.id)).toEqual(before);
  });

  it.each(staffKinds)('%s: opening an existing pair again (a retried open) keeps its score', async kind => {
    const horse = await makeHorse(`reopen-${kind}`, { modifiers: activeTrusting });
    const person = await makeStaff[kind](`reopen-${kind}`);
    await assign(kind, person.id, horse.id);
    await prisma.$transaction(openTx(kind, horse.id, person.id));
    await prisma.$transaction(openTx(kind, horse.id, person.id));
    await prisma.$transaction(openTx(kind, horse.id, person.id));
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(5);
    expect(await pairCount(kind, horse.id)).toBe(1);
  });

  it.each(staffKinds)('%s: a pair opened before People Trusting was revealed gets no start later', async kind => {
    const horse = await makeHorse(`lateReveal-${kind}`, { modifiers: hiddenTrusting });
    const early = await makeStaff[kind](`lateRevealEarly-${kind}`);
    const first = await assignAndOpen(kind, early.id, horse.id, 8);
    const before = await pairOf(kind, horse.id, early.id);
    expect(before.score).toBe(kind === 'groom' ? 2 : 0);

    // People Trusting is revealed (the reveal engine's write: hidden -> positive).
    await prisma.horse.update({ where: { id: horse.id }, data: { epigeneticModifiers: activeTrusting } });
    await unassign(kind, first);
    const second = await assign(kind, early.id, horse.id);
    expect(await pairOf(kind, horse.id, early.id)).toEqual(before);

    // Only a person new to the horse after the reveal starts at 5. (A new rider or
    // trainer replaces the old one; a groom's place is freed first.)
    const later = await makeStaff[kind](`lateRevealLater-${kind}`);
    if (kind === 'groom') {
      await unassign(kind, second);
    }
    await assignAndOpen(kind, later.id, horse.id, 9);
    expect((await pairOf(kind, horse.id, later.id)).score).toBe(kind === 'groom' ? 7 : 5);
  });
});

describe('two opens racing for the same new pair', () => {
  it.each(staffKinds)('%s: the second open waits on the first and the pair starts once, at 5', async kind => {
    const horse = await makeHorse(`race-${kind}`, { modifiers: activeTrusting });
    const person = await makeStaff[kind](`race-${kind}`);
    // No assignment first: a rider or trainer assignment would already open the pair.
    // The open is the step every door runs inside its own transaction.
    expect(await pairOf(kind, horse.id, person.id)).toBeNull();
    let holderRow;
    const [racerRow] = await raceUnderLock(
      // The first open's row stays uncommitted while the second open queues behind it.
      async tx => {
        holderRow = await openTx(kind, horse.id, person.id)(tx);
      },
      [() => prisma.$transaction(openTx(kind, horse.id, person.id))],
    );
    expect(racerRow.id).toBe(holderRow.id);
    expect(await pairCount(kind, horse.id)).toBe(1);
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(5);
  });

  it.each(['rider', 'trainer'])('%s: two assignment requests at once open one pair at 5', async kind => {
    const horse = await makeHorse(`raceHttp-${kind}`, { modifiers: activeTrusting });
    const person = await makeStaff[kind](`raceHttp-${kind}`);
    const body = { [staffKey[kind]]: person.id, horseId: horse.id };
    const results = await Promise.all([send('post', assignRoute[kind], body), send('post', assignRoute[kind], body)]);
    expect(results.filter(res => res.status === 201)).toHaveLength(1);
    expect(await pairCount(kind, horse.id)).toBe(1);
    expect(await pairOf(kind, horse.id, person.id)).toMatchObject({ score: 5, startingScore: 5 });
  });
});

describe('stacking with Adaptable', () => {
  it("an Adaptable horse's qualifying new rider starts at 10, not 15; a new trainer or groom at 5", async () => {
    const horse = await makeHorse('stack', { modifiers: traitsOf({ positive: ['peopleTrusting', 'adaptable'] }) });
    const prior = await makeRider('stackPrior');
    await assign('rider', prior.id, horse.id);
    await prisma.horseRiderRelationship.update({
      where: { horseRiderPair: { horseId: horse.id, riderId: prior.id } },
      data: { score: 80 },
    });
    const rider = await makeRider('stackNew');
    await assign('rider', rider.id, horse.id);
    expect(await pairOf('rider', horse.id, rider.id)).toMatchObject({ score: 10, startingScore: 10 });

    // Adaptable's start is a rider rule; the others take People Trusting's 5.
    const trainer = await makeTrainer('stack');
    await assign('trainer', trainer.id, horse.id);
    expect(await pairOf('trainer', horse.id, trainer.id)).toMatchObject({ score: 5, startingScore: 5 });
    const groom = await makeGroom('stack');
    await assignAndOpen('groom', groom.id, horse.id, 10);
    expect((await pairOf('groom', horse.id, groom.id)).score).toBe(7);
  });
});

describe("nobody else's familiarity and the horse's global bond are untouched", () => {
  it("a new person's start leaves the other people's pairs and Horse.bondScore as they were", async () => {
    const horse = await makeHorse('others', { modifiers: activeTrusting, bondScore: 20 });
    const groom = await makeGroom('others');
    const oldRider = await makeRider('othersOld');
    const trainer = await makeTrainer('others');
    await assign('groom', groom.id, horse.id);
    await assign('rider', oldRider.id, horse.id);
    await assign('trainer', trainer.id, horse.id);
    // Long histories with the people already there.
    await prisma.groomHorseSynergy.create({
      data: { groomId: groom.id, horseId: horse.id, synergyScore: 40, sessionsTogether: 20 },
    });
    await prisma.horseRiderRelationship.update({
      where: { horseRiderPair: { horseId: horse.id, riderId: oldRider.id } },
      data: { score: 33 },
    });
    await prisma.horseTrainerRelationship.update({
      where: { horseTrainerPair: { horseId: horse.id, trainerId: trainer.id } },
      data: { score: 30 },
    });

    const newRider = await makeRider('othersNew');
    await assign('rider', newRider.id, horse.id);
    const newTrainer = await makeTrainer('othersNew');
    await assign('trainer', newTrainer.id, horse.id);

    expect(await pairOf('rider', horse.id, newRider.id)).toMatchObject({ score: 5 });
    expect(await pairOf('trainer', horse.id, newTrainer.id)).toMatchObject({ score: 5 });
    expect((await pairOf('groom', horse.id, groom.id)).score).toBe(40);
    expect((await pairOf('rider', horse.id, oldRider.id)).score).toBe(33);
    expect((await pairOf('trainer', horse.id, trainer.id)).score).toBe(30);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(20);
  });

  it('the first press with a new groom moves Horse.bondScore exactly as it does for a plain horse', async () => {
    // One groom for both horses, so the press's own bond rule is the same for each.
    const groom = await makeGroom('bond');
    const trusting = await makeHorse('bondTrusting', { modifiers: activeTrusting, bondScore: 20 });
    const plain = await makeHorse('bondPlain', { bondScore: 20 });
    await assignAndOpen('groom', groom.id, trusting.id, 11);
    await assignAndOpen('groom', groom.id, plain.id, 11);
    const [trustingBond, plainBond] = await Promise.all(
      [trusting, plain].map(async horse => (await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore),
    );
    expect(trustingBond).toBe(plainBond);
    // The 5 went to the pair only.
    expect((await pairOf('groom', trusting.id, groom.id)).score).toBe(7);
    expect((await pairOf('groom', plain.id, groom.id)).score).toBe(2);
  });
});
