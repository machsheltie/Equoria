/**
 * Equoria-wmriz: Outgoing, approved trait 3/20. Owner rulings Q-DESK-600 A
 * (2026-12-11: a staff effect and nothing in shows) and Q-DESK-679 A (2026-12-14):
 * "Outgoing horses are friendly with strangers: a new groom, rider or trainer starts
 * at +10 familiarity with an Outgoing horse."
 *
 * Outgoing acts only through the one horse-staff familiarity store (Equoria-40uae),
 * when a pair row is first created:
 *   - a genuinely new groom, rider or trainer pair starts at 10; without the trait,
 *     at 0;
 *   - only an active Outgoing (revealed, not dormant) acts; hidden or dormant is inert;
 *   - a pair that already exists, and a returning person, keep their stored score
 *     (reassignment, a repeated open, a pair opened before the reveal, two opens racing);
 *   - the start is a floor like People Trusting's 5 and Adaptable's 10: the larger
 *     applies, never the sum, and it is given once (later days are the ordinary 2);
 *   - nobody else's pair and the horse's global bondScore are untouched.
 * The score scale is 0..100, so a start of 10 never needs clamping.
 * Shows (Conformation, Parade, ridden): see outgoingNoShowEffect.test.mjs.
 *
 * Real database and real code: riders and trainers are assigned over the real HTTP
 * routes, grooms with the real assignment service and the real "groom horse" press,
 * days with the per-pair accrual the nightly pass runs. Nothing is mocked.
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
import {
  getTraitDefinition,
  playerTraitDefinition,
  traitEffectMatrix,
  traitRosterIds,
} from '../modules/traits/index.mjs';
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
const activeOutgoing = traitsOf({ positive: ['outgoing'] });
const hiddenOutgoing = traitsOf({ hidden: ['outgoing'] });
// Revealed once, switched off since: dormant is inert, like hidden.
const dormantOutgoing = traitsOf({ positive: ['outgoing'], dormant: ['outgoing'] });

const staffKinds = ['groom', 'rider', 'trainer'];

function makeHorse(label, { modifiers = traitsOf(), bondScore = 0 } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-wmriz-${label}-${RUN}`,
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
      name: `TestFixture-wmriz-${label}-${RUN}`,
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
      lastName: `wmriz-${label}-${RUN}`,
      personality: 'methodical',
      userId: user.id,
    },
  });

const makeTrainer = label =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `wmriz-${label}-${RUN}`,
      personality: 'focused',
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
      username: `tfwmriz-${suffix}`,
      email: `tfwmriz-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Outgoing',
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

const outgoingAndAdaptable = traitsOf({ positive: ['outgoing', 'adaptable'] });
const outgoingAndTrusting = traitsOf({ positive: ['outgoing', 'peopleTrusting'] });

describe('Outgoing is one canonical, positive, Uncommon roster trait with a staff effect only', () => {
  it('appears once on the roster, positive and Uncommon; Social and Antisocial are not keys', () => {
    expect(traitRosterIds.filter(id => id.toLowerCase() === 'outgoing')).toEqual(['outgoing']);
    expect(getTraitDefinition('outgoing')).toMatchObject({ label: 'Outgoing', type: 'positive', rarity: 'uncommon' });
    expect(traitRevealSettings.traitPolarity.outgoing).toBe('positive');
    expect(traitRevealSettings.traitRarity.outgoing).toBe('uncommon');
    for (const key of ['social', 'antisocial']) {
      expect(traitRosterIds.filter(id => id.toLowerCase() === key)).toEqual([]);
      expect(getTraitDefinition(key)).toBeNull();
    }
    expect(playerTraitDefinition('outgoing')).not.toHaveProperty('rarity');
  });

  it('its one effect is the new-staff familiarity start, none in any show', () => {
    const row = traitEffectMatrix.outgoing;
    expect(row.status).toBe('active');
    expect(row.effects.map(effect => [effect.id, effect.loop])).toEqual([
      ['outgoingNewStaffStart', 'staffFamiliarity'],
    ]);
  });
});

describe('a genuinely new person starts at 10', () => {
  it.each(staffKinds)('%s: Outgoing starts the new pair at 10, a plain horse at 0', async kind => {
    const outgoing = await makeHorse(`new-${kind}`, { modifiers: activeOutgoing });
    const plain = await makeHorse(`newControl-${kind}`);
    const person = await makeStaff[kind](`new-${kind}`);
    const control = await makeStaff[kind](`newControl-${kind}`);
    await assignAndOpen(kind, person.id, outgoing.id, 1);
    await assignAndOpen(kind, control.id, plain.id, 1);
    if (kind === 'groom') {
      // Opened by the first press, which gives that day's base 2 on top of the start.
      expect(await pairOf(kind, outgoing.id, person.id)).toMatchObject({ score: 12, days: 1 });
      expect(await pairOf(kind, plain.id, control.id)).toMatchObject({ score: 2, days: 1 });
    } else {
      expect(await pairOf(kind, outgoing.id, person.id)).toMatchObject({ score: 10, startingScore: 10, days: 0 });
      expect(await pairOf(kind, plain.id, control.id)).toMatchObject({ score: 0, startingScore: 0, days: 0 });
    }
  });

  it('a groom pair opened before its first press starts at exactly 10', async () => {
    const horse = await makeHorse('groomOpen', { modifiers: activeOutgoing });
    const groom = await makeGroom('groomOpen');
    await assign('groom', groom.id, horse.id);
    await prisma.$transaction(openTx('groom', horse.id, groom.id));
    expect(await pairOf('groom', horse.id, groom.id)).toMatchObject({ score: 10, days: 0 });
  });

  it.each([
    ['hidden', hiddenOutgoing],
    ['dormant', dormantOutgoing],
  ])('a %s Outgoing gives no start to a groom, a rider or a trainer', async (label, modifiers) => {
    const horse = await makeHorse(`inert-${label}`, { modifiers });
    for (const kind of staffKinds) {
      const person = await makeStaff[kind](`inert-${label}-${kind}`);
      await assignAndOpen(kind, person.id, horse.id, 2);
      expect((await pairOf(kind, horse.id, person.id)).score).toBe(kind === 'groom' ? 2 : 0);
    }
  });

  it.each(staffKinds)('%s: the start is given once; later days are the ordinary 2', async kind => {
    const horse = await makeHorse(`once-${kind}`, { modifiers: activeOutgoing });
    const person = await makeStaff[kind](`once-${kind}`);
    await assignAndOpen(kind, person.id, horse.id, 3);
    await oneDay(kind, horse.id, person.id, 4);
    await oneDay(kind, horse.id, person.id, 5);
    // groom: 10 + three pressed days; rider/trainer: 10 + two days.
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(kind === 'groom' ? 16 : 14);
  });
});

describe('existing pairs and returning people are unchanged', () => {
  it.each(staffKinds)('%s: unassigned and reassigned, the pair resumes its own score', async kind => {
    const horse = await makeHorse(`resume-${kind}`, { modifiers: activeOutgoing });
    const person = await makeStaff[kind](`resume-${kind}`);
    const first = await assignAndOpen(kind, person.id, horse.id, 3);
    await oneDay(kind, horse.id, person.id, 4);
    const before = await pairOf(kind, horse.id, person.id);
    expect(before.score).toBe(kind === 'groom' ? 14 : 12);

    await unassign(kind, first);
    expect(await pairOf(kind, horse.id, person.id)).toEqual(before);
    await assign(kind, person.id, horse.id);
    // Not restarted at 10, not given 10 more.
    expect(await pairOf(kind, horse.id, person.id)).toEqual(before);
    await oneDay(kind, horse.id, person.id, 5);
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(before.score + 2);
    expect(await pairCount(kind, horse.id)).toBe(1);
  });

  it.each(staffKinds)('%s: opening an existing pair again (a retried open) keeps its score', async kind => {
    const horse = await makeHorse(`reopen-${kind}`, { modifiers: activeOutgoing });
    const person = await makeStaff[kind](`reopen-${kind}`);
    await assign(kind, person.id, horse.id);
    await prisma.$transaction(openTx(kind, horse.id, person.id));
    await prisma.$transaction(openTx(kind, horse.id, person.id));
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(10);
    expect(await pairCount(kind, horse.id)).toBe(1);
  });

  it.each(staffKinds)('%s: a pair opened before Outgoing was revealed gets no start later', async kind => {
    const horse = await makeHorse(`lateReveal-${kind}`, { modifiers: hiddenOutgoing });
    const early = await makeStaff[kind](`lateRevealEarly-${kind}`);
    const first = await assignAndOpen(kind, early.id, horse.id, 8);
    const before = await pairOf(kind, horse.id, early.id);
    expect(before.score).toBe(kind === 'groom' ? 2 : 0);

    // Outgoing is revealed (the reveal engine's write: hidden -> positive).
    await prisma.horse.update({ where: { id: horse.id }, data: { epigeneticModifiers: activeOutgoing } });
    await unassign(kind, first);
    const second = await assign(kind, early.id, horse.id);
    expect(await pairOf(kind, horse.id, early.id)).toEqual(before);

    // Only a person new to the horse after the reveal starts at 10.
    const later = await makeStaff[kind](`lateRevealLater-${kind}`);
    if (kind === 'groom') {
      await unassign(kind, second);
    }
    await assignAndOpen(kind, later.id, horse.id, 9);
    expect((await pairOf(kind, horse.id, later.id)).score).toBe(kind === 'groom' ? 12 : 10);
  });
});

describe('two opens racing for the same new pair', () => {
  it.each(staffKinds)('%s: the second open waits on the first and the pair starts once, at 10', async kind => {
    const horse = await makeHorse(`race-${kind}`, { modifiers: activeOutgoing });
    const person = await makeStaff[kind](`race-${kind}`);
    expect(await pairOf(kind, horse.id, person.id)).toBeNull();
    let holderRow;
    const [racerRow] = await raceUnderLock(
      async tx => {
        holderRow = await openTx(kind, horse.id, person.id)(tx);
      },
      [() => prisma.$transaction(openTx(kind, horse.id, person.id))],
    );
    expect(racerRow.id).toBe(holderRow.id);
    expect(await pairCount(kind, horse.id)).toBe(1);
    expect((await pairOf(kind, horse.id, person.id)).score).toBe(10);
  });
});

describe('no double application with the other start rules (the larger applies)', () => {
  it('Outgoing with People Trusting starts every kind at 10, not 15', async () => {
    const horse = await makeHorse('stackTrusting', { modifiers: outgoingAndTrusting });
    for (const kind of staffKinds) {
      const person = await makeStaff[kind]('stackTrusting');
      await assignAndOpen(kind, person.id, horse.id, 10);
      expect((await pairOf(kind, horse.id, person.id)).score).toBe(kind === 'groom' ? 12 : 10);
    }
  });

  it('Outgoing with Adaptable: a qualifying new rider starts at 10, not 20; a new trainer at 10', async () => {
    const horse = await makeHorse('stackAdaptable', { modifiers: outgoingAndAdaptable });
    const prior = await makeRider('stackPrior');
    await assign('rider', prior.id, horse.id);
    await prisma.horseRiderRelationship.update({
      where: { horseRiderPair: { horseId: horse.id, riderId: prior.id } },
      data: { score: 80 },
    });
    const rider = await makeRider('stackNew');
    await assign('rider', rider.id, horse.id);
    expect(await pairOf('rider', horse.id, rider.id)).toMatchObject({ score: 10, startingScore: 10 });
    const trainer = await makeTrainer('stackAdaptable');
    await assign('trainer', trainer.id, horse.id);
    expect(await pairOf('trainer', horse.id, trainer.id)).toMatchObject({ score: 10, startingScore: 10 });
  });
});

describe("nobody else's familiarity and the horse's global bond are untouched", () => {
  it("a new person's start leaves the other people's pairs and Horse.bondScore as they were", async () => {
    const horse = await makeHorse('others', { modifiers: activeOutgoing, bondScore: 20 });
    const groom = await makeGroom('others');
    const oldRider = await makeRider('othersOld');
    const trainer = await makeTrainer('others');
    await assign('groom', groom.id, horse.id);
    await assign('rider', oldRider.id, horse.id);
    await assign('trainer', trainer.id, horse.id);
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

    expect(await pairOf('rider', horse.id, newRider.id)).toMatchObject({ score: 10 });
    expect(await pairOf('trainer', horse.id, newTrainer.id)).toMatchObject({ score: 10 });
    expect((await pairOf('groom', horse.id, groom.id)).score).toBe(40);
    expect((await pairOf('rider', horse.id, oldRider.id)).score).toBe(33);
    expect((await pairOf('trainer', horse.id, trainer.id)).score).toBe(30);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(20);
  });

  it('the first press with a new groom moves Horse.bondScore exactly as it does for a plain horse', async () => {
    const groom = await makeGroom('bond');
    const outgoing = await makeHorse('bondOutgoing', { modifiers: activeOutgoing, bondScore: 20 });
    const plain = await makeHorse('bondPlain', { bondScore: 20 });
    await assignAndOpen('groom', groom.id, outgoing.id, 11);
    await assignAndOpen('groom', groom.id, plain.id, 11);
    const [outgoingBond, plainBond] = await Promise.all(
      [outgoing, plain].map(async horse => (await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore),
    );
    expect(outgoingBond).toBe(plainBond);
    expect((await pairOf('groom', outgoing.id, groom.id)).score).toBe(12);
    expect((await pairOf('groom', plain.id, groom.id)).score).toBe(2);
  });
});
