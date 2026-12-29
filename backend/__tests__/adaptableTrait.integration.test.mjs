/**
 * Equoria-e65c6: Adaptable, approved trait 13/20 (owner ruling Q-DESK-445,
 * 2026-12-07): "Adaptable transfers +10 starting familiarity to a new rider when
 * prior rider familiarity is >= 80 and reduces incompatible staff penalties by 1."
 *
 * Adaptable acts through the one horse–staff familiarity store (Equoria-40uae), on
 * its own 0..100 pair score, so the bead's numbers apply as written: a high prior
 * rider pair is a score of 80 or more, and a genuinely new rider pair starts at 10.
 *
 *   - Only an active Adaptable (revealed, not dormant) acts. A hidden or dormant
 *     Adaptable changes nothing.
 *   - A new rider starts at 10 once any other rider pair of the horse is at 80 or
 *     more (79 is not enough). With People Trusting too: max(10, 5) = 10, never 15.
 *     The start is a rider rule only.
 *   - A returning rider resumes its stored pair and never gets the start again.
 *   - In the daily gain, Adaptable cancels one point of a personality clash for a
 *     groom, a rider and a trainer alike, once, after compatibility is worked out.
 *     A neutral or good match gains nothing from it.
 *   - Ordinary training stays a flat +5, and show scores do not read Adaptable.
 *
 * Real database and real code: riders and trainers are assigned over the real
 * HTTP routes, grooms with the real assignment service and the real "groom horse"
 * press, rider and trainer days with the per-pair accrual the nightly pass runs,
 * training over POST /api/v1/training/train, shows through the live scorer.
 * Nothing is mocked. Game days used are in the past.
 *
 * Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
 *
 * Every prior rider's familiarity (the 79, the 80 and above) is earned, never
 * written: before the tests, each prior rider is assigned over the real route and
 * gains its days, one game day at a time, through the real nightly pass
 * (Equoria-40uae.2). A horse is sold through the real marketplace routes.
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
import { careForHealth } from './helpers/healthFixture.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  accrueAssignedStaffFamiliarity,
  accrueStaffFamiliarityTx,
} from '../modules/horses/services/staffFamiliarityService.mjs';
import { getTraitDefinition, playerTraitDefinition, traitRosterIds } from '../modules/traits/index.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';
import { scoreShowEntries } from '../modules/competition/services/competitionScoring.mjs';
import { competitionDisciplines } from '../modules/competition/rules/disciplineRules.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/**
 * Noon Eastern on game day `n` of this file's calendar (all in the past). The
 * fixture horses are fifteen game years (fifteen real weeks) old today, so they
 * are grown on every day of it: no foal-care choice is asked of the groom.
 */
const day = n => new Date(startOfGameDayIndex(todayIndex - 60 + n).getTime() + 12 * hourMs);

const cleanup = createCleanupTracker();
const horseIds = [];
const fixtureTrainerIds = [];
let user;
let token;
/** The player who buys a horse in the sale test. */
let buyer;
let buyerToken;

/** Horse.epigeneticModifiers with the given active, hidden and dormant traits. */
const traitsOf = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const activeAdaptable = traitsOf({ positive: ['adaptable'] });
const hiddenAdaptable = traitsOf({ hidden: ['adaptable'] });
// Revealed once, switched off since: dormant is inert, like hidden. The reveal
// engine's switch-off moves the trait out of positive into dormant, so it is in
// dormant only (traitRevealEngine.mjs).
const dormantAdaptable = traitsOf({ dormant: ['adaptable'] });

function makeHorse(label, { temperament = 'Independent', modifiers = traitsOf(), extra = {} } = {}) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-e65c6-${label}-${RUN}`,
      sex: 'Mare',
      // Fifteen game years (15 real weeks): grown on every past game day used here.
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament,
      epigeneticModifiers: modifiers,
      ...extra,
    },
    horseIds,
  );
}

const makeGroom = (label, personality) =>
  prisma.groom.create({
    data: {
      name: `TestFixture-e65c6-${label}-${RUN}`,
      personality,
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });

const makeRider = (label, personality = 'methodical', owner = user) =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `e65c6-${label}-${RUN}`,
      personality,
      userId: owner.id,
    },
  });

const makeTrainer = (label, personality) =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `e65c6-${label}-${RUN}`,
      personality,
      speciality: 'Dressage',
      userId: user.id,
    },
  });

async function send(method, path, body, as = token) {
  const csrf = await fetchCsrf(app);
  const agent = request(app);
  return agent[method](path)
    .set('Authorization', `Bearer ${as}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function assignRider(riderId, horseId, as = token) {
  const res = await send('post', '/api/v1/riders/assignments', { riderId, horseId }, as);
  expect(res.status).toBe(201);
  return res.body.data;
}

async function assignTrainer(trainerId, horseId) {
  const res = await send('post', '/api/v1/trainers/assignments', { trainerId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

const riderPair = (horseId, riderId) =>
  prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } });

const trainerPair = (horseId, trainerId) =>
  prisma.horseTrainerRelationship.findUnique({ where: { horseTrainerPair: { horseId, trainerId } } });

const groomPair = (horseId, groomId) =>
  prisma.groomHorseSynergy.findUnique({ where: { groomIdHorseId: { groomId, horseId } } });

/**
 * The horses whose prior rider has a long shared history, and how it is earned.
 * Each prior rider is a Methodical rider (no clash with any of these horses),
 * assigned over the real route, and gains `days` game days through the real
 * nightly pass, so its score is whatever the game's own days add up to:
 *   - base +2 a day, from a start of 0;
 *   - a People Trusting horse's first rider starts at 5 (so 5 + 2 a day);
 *   - an Insecure horse's first seven days give +1 each (7 + 2 a day after), so a
 *     pair that starts at 0 can reach an odd score such as 79.
 */
const priorPlans = [
  { key: 'start79', modifiers: traitsOf({ positive: ['adaptable'], negative: ['insecure'] }), days: 43, score: 79 },
  { key: 'start80', modifiers: activeAdaptable, days: 40, score: 80 },
  { key: 'start100', modifiers: activeAdaptable, days: 50, score: 100 },
  { key: 'inertHidden', modifiers: hiddenAdaptable, days: 48, score: 96 },
  { key: 'inertDormant', modifiers: dormantAdaptable, days: 48, score: 96 },
  { key: 'inertAbsent', modifiers: traitsOf(), days: 48, score: 96 },
  { key: 'stackBoth', modifiers: traitsOf({ positive: ['peopleTrusting', 'adaptable'] }), days: 38, score: 81 },
  {
    key: 'stackHidden',
    modifiers: traitsOf({ positive: ['peopleTrusting'], hidden: ['adaptable'] }),
    days: 45,
    score: 95,
  },
  { key: 'ridersOnly', modifiers: activeAdaptable, days: 48, score: 96 },
  { key: 'swap', modifiers: activeAdaptable, days: 45, score: 90 },
  { key: 'lateReveal', modifiers: hiddenAdaptable, days: 43, score: 86 },
  { key: 'rollback', modifiers: activeAdaptable, days: 44, score: 88 },
  { key: 'sold', modifiers: activeAdaptable, days: 40, score: 80 },
];

/** key -> { horse, prior }: each horse with its prior rider, still assigned, at the plan's score. */
const earned = {};

/**
 * Earn every plan's prior rider through the real nightly pass. All of them end
 * on the same game day: a plan of `days` days has its rider assigned just before
 * the pass for day (lastDay - days + 1), and the pass then runs once for each game
 * day up to lastDay. No pass runs after this, so each prior rider stays at its
 * score until a test assigns the horse a new rider.
 */
async function earnPriorRiders() {
  const lastDay = Math.max(...priorPlans.map(plan => plan.days));
  for (const plan of priorPlans) {
    earned[plan.key] = {
      horse: await makeHorse(plan.key, { modifiers: plan.modifiers }),
      prior: await makeRider(`${plan.key}Prior`),
    };
  }
  for (let n = 1; n <= lastDay; n += 1) {
    for (const plan of priorPlans.filter(p => lastDay - p.days + 1 === n)) {
      await assignRider(earned[plan.key].prior.id, earned[plan.key].horse.id);
    }
    await accrueAssignedStaffFamiliarity({ now: day(n) });
  }
  for (const plan of priorPlans) {
    const { horse, prior } = earned[plan.key];
    expect({ key: plan.key, ...(await riderPair(horse.id, prior.id)) }).toMatchObject({
      key: plan.key,
      score: plan.score,
      activeAssignmentDays: plan.days,
      lastAccruedGameDay: gameDayIndex(day(lastDay)),
    });
  }
}

/** Assign `horse` a new rider; returns the new pair. */
async function newRider(horse, label) {
  const rider = await makeRider(label);
  await assignRider(rider.id, horse.id);
  return riderPair(horse.id, rider.id);
}

/** One day for a rider or trainer pair, through the per-pair accrual the nightly pass runs. */
const accrueDay = (kind, horseId, staffId, n) =>
  prisma.$transaction(tx => accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now: day(n) }));

const breakdownKeys = row => row.lastDailyBreakdown.map(line => line.key);

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfe65c6-${suffix}`,
      email: `tfe65c6-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Adaptable',
      lastName: 'Horses',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const ids = () => [...horseIds];
  const userIds = () => [user, buyer].filter(Boolean).map(player => player.id);
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: ids() } } }), 'groomInteractions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: ids() } } }), 'foalActivities');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: ids() } } }), 'groomSynergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignments');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { horseId: { in: ids() } } }), 'riderAssignments');
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { horseId: { in: ids() } } }), 'trainerAssignments');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: ids() } } }), 'trainingLogs');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: user.id } }), 'xpEvents');
  // The sale: its notices, both ledger rows and the sale record.
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds() } } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds() } } }), 'userTransactions');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: ids() } } }), 'horseSales');
  // The pair rows go with their horse and their person (ON DELETE CASCADE).
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user.id } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: { in: userIds() } } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: [...fixtureTrainerIds] } } }), 'fixtureTrainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'users');

  const buyerSuffix = randomBytes(5).toString('hex');
  buyer = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tfe65c6b-${buyerSuffix}`,
      email: `tfe65c6b-${buyerSuffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Adaptable',
      lastName: 'Buyer',
      money: 100000,
    },
  });
  buyerToken = generateTestToken({ id: buyer.id, email: buyer.email, role: 'user' });

  await earnPriorRiders();
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('Adaptable is one canonical, positive, Uncommon roster trait', () => {
  it('appears once on the roster and in the reveal settings, positive and Uncommon', () => {
    expect(traitRosterIds.filter(id => id.toLowerCase() === 'adaptable')).toEqual(['adaptable']);
    expect(getTraitDefinition('adaptable')).toMatchObject({
      label: 'Adaptable',
      type: 'positive',
      rarity: 'uncommon',
    });
    expect(traitRevealSettings.traitPolarity.adaptable).toBe('positive');
    expect(traitRevealSettings.traitRarity.adaptable).toBe('uncommon');
    // Players read the authored name and never the rarity.
    expect(playerTraitDefinition('adaptable')).toEqual(
      expect.objectContaining({ label: 'Adaptable', type: 'positive' }),
    );
    expect(playerTraitDefinition('adaptable')).not.toHaveProperty('rarity');
  });
});

describe("a new rider's starting familiarity after a high prior rider", () => {
  it.each([
    [79, 0],
    [80, 10],
    [100, 10],
  ])('active Adaptable, prior rider at %i: the new rider starts at %i', async (prior, start) => {
    const { horse } = earned[`start${prior}`];
    const pair = await newRider(horse, `start${prior}New`);
    expect(pair).toMatchObject({ score: start, startingScore: start, activeAssignmentDays: 0 });
  });

  it.each([
    ['hidden', 'inertHidden'],
    ['dormant', 'inertDormant'],
    ['absent', 'inertAbsent'],
  ])('a %s Adaptable gives a new rider nothing, even after a prior rider at 96', async (label, key) => {
    const pair = await newRider(earned[key].horse, `${key}New`);
    expect(pair).toMatchObject({ score: 0, startingScore: 0 });
  });

  it("a horse's first rider ever starts at 0: there is no prior rider to carry over", async () => {
    const horse = await makeHorse('firstRider', { modifiers: activeAdaptable });
    const rider = await makeRider('firstRider');
    await assignRider(rider.id, horse.id);
    expect(await riderPair(horse.id, rider.id)).toMatchObject({ score: 0, startingScore: 0 });
  });

  it('People Trusting with Adaptable starts at 10, not 15; with a hidden Adaptable, at 5', async () => {
    // Prior riders at 81 (5 + 2 a day) and 95.
    expect(await newRider(earned.stackBoth.horse, 'stackBothNew')).toMatchObject({
      score: 10,
      startingScore: 10,
    });
    expect(await newRider(earned.stackHidden.horse, 'stackHiddenNew')).toMatchObject({
      score: 5,
      startingScore: 5,
    });
  });

  it('the start is a rider rule only: a new trainer and a new groom begin as usual', async () => {
    // Its prior rider is at 96.
    const { horse } = earned.ridersOnly;
    const trainer = await makeTrainer('ridersOnly', 'focused');
    await assignTrainer(trainer.id, horse.id);
    expect(await trainerPair(horse.id, trainer.id)).toMatchObject({ score: 0, startingScore: 0 });

    // The groom pair opens with the first grooming together: 0, plus that day's base 2
    // (an Independent horse and a Gentle groom: no clash for Adaptable to cancel).
    const groom = await makeGroom('ridersOnly', 'gentle');
    await createAssignment(groom.id, horse.id, user.id);
    await groomHorse({ horseId: horse.id, now: day(1) });
    expect(await groomPair(horse.id, groom.id)).toMatchObject({ synergyScore: 2, sessionsTogether: 1 });
  });
});

describe('a returning rider resumes its pair and never gets the start again', () => {
  it('riders swap back and forth: each resumes its own score, and the +10 is given once', async () => {
    // The loved rider is the earned prior rider, at 90.
    const { horse, prior: loved } = earned.swap;
    const lovedRow = await riderPair(horse.id, loved.id);

    const fresh = await makeRider('swapFresh');
    await assignRider(fresh.id, horse.id);
    const freshRow = await riderPair(horse.id, fresh.id);
    expect(freshRow).toMatchObject({ score: 10, startingScore: 10 });
    // Two days together: 2 a day on top of the start.
    expect((await accrueDay('rider', horse.id, fresh.id, 10)).score).toBe(12);
    expect((await accrueDay('rider', horse.id, fresh.id, 11)).score).toBe(14);

    // The loved rider comes back: same row, same score.
    await assignRider(loved.id, horse.id);
    expect(await riderPair(horse.id, loved.id)).toMatchObject({ id: lovedRow.id, score: 90, startingScore: 0 });
    // And the fresh rider comes back too: resumes at 14, not restarted at 10, not 14 + 10.
    await assignRider(fresh.id, horse.id);
    expect(await riderPair(horse.id, fresh.id)).toMatchObject({
      id: freshRow.id,
      score: 14,
      startingScore: 10,
      activeAssignmentDays: 2,
    });
    expect((await accrueDay('rider', horse.id, fresh.id, 12)).score).toBe(16);
    expect(await prisma.horseRiderRelationship.count({ where: { horseId: horse.id } })).toBe(2);
  });

  it('a rider paired before Adaptable was revealed resumes at its own score; only a new rider gets 10', async () => {
    // A hidden Adaptable, and a prior rider at 86.
    const { horse } = earned.lateReveal;
    const early = await makeRider('lateRevealEarly');
    await assignRider(early.id, horse.id);
    expect(await riderPair(horse.id, early.id)).toMatchObject({ score: 0, startingScore: 0 });

    // Adaptable is revealed (the reveal engine's write: hidden -> positive).
    await prisma.horse.update({ where: { id: horse.id }, data: { epigeneticModifiers: activeAdaptable } });
    const another = await makeRider('lateRevealAnother');
    await assignRider(another.id, horse.id);
    await assignRider(early.id, horse.id);
    // The early rider's pair is not genuinely new: no start, before or after the reveal.
    expect(await riderPair(horse.id, early.id)).toMatchObject({ score: 0, startingScore: 0 });
    expect(await riderPair(horse.id, another.id)).toMatchObject({ score: 10, startingScore: 10 });
  });
});

describe('Adaptable cancels one point of a personality clash, for every kind of staff', () => {
  /** One groomed day for a fresh Nervous horse and a groom of `personality`. */
  async function groomDay(label, personality, modifiers) {
    const horse = await makeHorse(label, { temperament: 'Nervous', modifiers });
    const groom = await makeGroom(label, personality);
    await createAssignment(groom.id, horse.id, user.id);
    await groomHorse({ horseId: horse.id, now: day(20) });
    return groomPair(horse.id, groom.id);
  }

  /** One day for a fresh horse and a rider or trainer of `personality`. */
  async function staffDay(kind, label, personality, { temperament = 'Nervous', modifiers }) {
    const horse = await makeHorse(label, { temperament, modifiers });
    const person = kind === 'rider' ? await makeRider(label, personality) : await makeTrainer(label, personality);
    await (kind === 'rider' ? assignRider : assignTrainer)(person.id, horse.id);
    await accrueDay(kind, horse.id, person.id, 21);
    return (kind === 'rider' ? riderPair : trainerPair)(horse.id, person.id);
  }

  it('groom: a Strict groom clashes with a Nervous horse; Adaptable takes the day from 1 to 2', async () => {
    const plain = await groomDay('groomClashPlain', 'strict', traitsOf());
    const adapted = await groomDay('groomClashAdaptable', 'strict', activeAdaptable);
    expect(plain).toMatchObject({ synergyScore: 1, lastDailyGain: 1 });
    expect(adapted).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(breakdownKeys(adapted)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
    expect(adapted.lastDailyBreakdown.at(-1)).toEqual({ key: 'adaptable', label: 'Adaptable', points: 1 });
  });

  it('rider: a Daring rider clashes with a Fearful horse; Adaptable takes the day from 1 to 2', async () => {
    const plain = await staffDay('rider', 'riderClashPlain', 'daring', {
      modifiers: traitsOf({ negative: ['fearful'] }),
    });
    const adapted = await staffDay('rider', 'riderClashAdaptable', 'daring', {
      modifiers: traitsOf({ positive: ['adaptable'], negative: ['fearful'] }),
    });
    expect(plain).toMatchObject({ score: 1, lastDailyGain: 1 });
    expect(adapted).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(breakdownKeys(adapted)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
  });

  it('trainer: a Competitive trainer clashes with a Nervous horse; Adaptable takes the day from 1 to 2', async () => {
    const plain = await staffDay('trainer', 'trainerClashPlain', 'competitive', { modifiers: traitsOf() });
    const adapted = await staffDay('trainer', 'trainerClashAdaptable', 'competitive', {
      modifiers: activeAdaptable,
    });
    expect(plain).toMatchObject({ score: 1, lastDailyGain: 1 });
    expect(adapted).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(breakdownKeys(adapted)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
  });

  it('a hidden or dormant Adaptable leaves every clash as it was', async () => {
    for (const [label, modifiers] of [
      ['Hidden', hiddenAdaptable],
      ['Dormant', dormantAdaptable],
    ]) {
      const groom = await groomDay(`groomInert${label}`, 'strict', modifiers);
      expect(groom).toMatchObject({ synergyScore: 1, lastDailyGain: 1 });
      expect(breakdownKeys(groom)).toEqual(['timeTogether', 'personalityClash']);

      const rider = await staffDay('rider', `riderInert${label}`, 'daring', {
        modifiers: { ...modifiers, negative: ['fearful'] },
      });
      expect(rider).toMatchObject({ score: 1, lastDailyGain: 1 });

      const trainer = await staffDay('trainer', `trainerInert${label}`, 'competitive', { modifiers });
      expect(trainer).toMatchObject({ score: 1, lastDailyGain: 1 });
      expect(
        JSON.stringify([groom.lastDailyBreakdown, rider.lastDailyBreakdown, trainer.lastDailyBreakdown]),
      ).not.toMatch(/adaptable/i);
    }
  });

  it('a neutral or good match gains nothing from Adaptable', async () => {
    // Good fits: Patient groom or Patient trainer with a Nervous horse, 2 + 1.
    const goodGroom = await groomDay('groomGood', 'patient', activeAdaptable);
    expect(goodGroom).toMatchObject({ synergyScore: 3, lastDailyGain: 3 });
    expect(breakdownKeys(goodGroom)).toEqual(['timeTogether', 'personalityMatch']);
    const goodTrainer = await staffDay('trainer', 'trainerGood', 'patient', { modifiers: activeAdaptable });
    expect(goodTrainer).toMatchObject({ score: 3, lastDailyGain: 3 });

    // Neutral: an Energetic groom or a Focused trainer with a Nervous horse, and any
    // rider with a horse that is neither Fearful nor Insecure: the base 2 alone.
    const neutralGroom = await groomDay('groomNeutral', 'energetic', activeAdaptable);
    expect(neutralGroom).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(breakdownKeys(neutralGroom)).toEqual(['timeTogether']);
    const neutralTrainer = await staffDay('trainer', 'trainerNeutral', 'focused', { modifiers: activeAdaptable });
    expect(neutralTrainer).toMatchObject({ score: 2, lastDailyGain: 2 });
    const neutralRider = await staffDay('rider', 'riderNeutral', 'daring', { modifiers: activeAdaptable });
    expect(neutralRider).toMatchObject({ score: 2, lastDailyGain: 2 });
    expect(breakdownKeys(neutralRider)).toEqual(['timeTogether']);
  });

  it('with Resilient too, a Strict groom clash is cancelled once, never turned into a bonus', async () => {
    const both = await groomDay(
      'groomAdaptableResilient',
      'strict',
      traitsOf({ positive: ['adaptable', 'resilient'] }),
    );
    expect(both).toMatchObject({ synergyScore: 2, lastDailyGain: 2 });
    expect(breakdownKeys(both)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
  });
});

describe("the start is part of the rider-assign route's transaction", () => {
  it('when the pair cannot be written, the route undoes the whole assignment; the retry starts at 10', async () => {
    // A prior rider at 88, still the horse's active rider.
    const { horse, prior } = earned.rollback;
    const rider = await makeRider('rollback');
    const priorAssignment = await prisma.riderAssignment.findFirst({
      where: { horseId: horse.id, riderId: prior.id, isActive: true },
    });
    expect(priorAssignment).not.toBeNull();

    // The database refuses this one pair's row. The route has by then ended the
    // prior rider's assignment and written the new one, in its own transaction.
    const fn = `"e40uae2RefusePair${rider.id}"`;
    const trg = `"e40uae2RefusePairTrigger${rider.id}"`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION ${fn}() RETURNS trigger AS $$
      BEGIN
        IF NEW."riderId" = ${Number(rider.id)} THEN
          RAISE EXCEPTION 'injected pair write failure (TestFixture-40uae2)';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    let refused;
    try {
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER ${trg} BEFORE INSERT ON horse_rider_relationships FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
      );
      refused = await send('post', '/api/v1/riders/assignments', { riderId: rider.id, horseId: horse.id });
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${trg} ON horse_rider_relationships`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    }

    expect(refused.status).toBe(500);
    // Nothing of the assignment stayed: no pair, no new assignment row, and the
    // prior rider is still the horse's one active rider.
    expect(await riderPair(horse.id, rider.id)).toBeNull();
    expect(await prisma.riderAssignment.count({ where: { horseId: horse.id, riderId: rider.id } })).toBe(0);
    expect(
      await prisma.riderAssignment.findMany({
        where: { horseId: horse.id, isActive: true },
        select: { id: true, riderId: true },
      }),
    ).toEqual([{ id: priorAssignment.id, riderId: prior.id }]);

    await assignRider(rider.id, horse.id);
    expect(await riderPair(horse.id, rider.id)).toMatchObject({ score: 10, startingScore: 10 });
  });
});

describe('a sold horse keeps its riding history', () => {
  it("the new owner's first rider starts at 10 after the seller's rider reached 80", async () => {
    // The seller's prior rider earned 80 with the horse.
    const { horse, prior } = earned.sold;
    const listed = await send('post', '/api/v1/marketplace/list', { horseId: horse.id, price: 400 });
    expect(listed.status).toBe(200);
    const bought = await send('post', `/api/v1/marketplace/buy/${horse.id}`, { price: 400 }, buyerToken);
    expect(bought.status).toBe(200);
    expect(await prisma.horse.findUnique({ where: { id: horse.id }, select: { userId: true } })).toEqual({
      userId: buyer.id,
    });
    // The seller's rider stays with the seller; the pair it built stays with the horse.
    expect(await prisma.riderAssignment.count({ where: { horseId: horse.id, isActive: true } })).toBe(0);
    expect(await riderPair(horse.id, prior.id)).toMatchObject({ score: 80 });

    const firstRider = await makeRider('soldFirst', 'methodical', buyer);
    await assignRider(firstRider.id, horse.id, buyerToken);
    expect(await riderPair(horse.id, firstRider.id)).toMatchObject({
      score: 10,
      startingScore: 10,
      activeAssignmentDays: 0,
    });
  });
});

describe('training and shows do not read Adaptable', () => {
  async function trainingHorse(label, modifiers) {
    const horse = await makeHorse(label, {
      temperament: 'Nervous',
      modifiers,
      extra: {
        dateOfBirth: birthDateForAge(6),
        age: 6,
        lastFedDate: new Date(),
        trainingCooldown: null,
      },
    });
    // A clashing trainer (Competitive with a Nervous horse) charging no fee, as the
    // training fixtures assign one; the pair already knows each other well.
    const trainer = await prisma.trainer.create({
      data: {
        firstName: 'TestFixture',
        lastName: `e65c6-${label}-${RUN}`,
        personality: 'competitive',
        speciality: 'Dressage',
      },
    });
    fixtureTrainerIds.push(trainer.id);
    await prisma.trainerAssignment.create({ data: { trainerId: trainer.id, horseId: horse.id } });
    await prisma.horseTrainerRelationship.create({
      data: { horseId: horse.id, trainerId: trainer.id, score: 90 },
    });
    return horse;
  }

  it('ordinary training stays a flat +5 for an Adaptable horse with a clashing trainer', async () => {
    const plain = await trainingHorse('trainPlain', traitsOf());
    const adaptable = await trainingHorse('trainAdaptable', activeAdaptable);
    for (const [horse, labels] of [
      [plain, []],
      // Adaptable has no training effect, so the reply lists no applied trait (Equoria-suky9:
      // appliedTraits names only traits that changed the session; it used to list ['Adaptable']).
      [adaptable, []],
    ]) {
      const res = await send('post', '/api/v1/training/train', {
        horseId: horse.id,
        discipline: 'Dressage',
        price: 100, // a Rookie trainer's fee
      });
      expect(res.status).toBe(200);
      expect(res.body.disciplineScoreIncrease).toBe(5);
      expect(res.body.traitEffects.appliedTraits).toEqual(labels);
      const after = await prisma.horse.findUnique({ where: { id: horse.id }, select: { disciplineScores: true } });
      expect(after.disciplineScores.Dressage).toBe(5);
    }
  });

  it('a ridden show scores an Adaptable horse exactly as the same horse without it', () => {
    const stats = Object.fromEntries(
      ['speed', 'stamina', 'agility', 'balance', 'precision', 'intelligence', 'flexibility', 'obedience', 'focus'].map(
        stat => [stat, 100],
      ),
    );
    const scoreOne = (discipline, epigeneticModifiers, personality) => {
      const [result] = scoreShowEntries({
        show: { id: 0, discipline },
        entries: [
          {
            horseId: 1,
            horse: {
              id: 1,
              name: 'TestFixture-e65c6-show',
              temperament: 'Nervous',
              epigeneticModifiers,
              ...careForHealth('Good'),
              lastFedDate: new Date(),
              ...stats,
            },
          },
        ],
        assignmentByHorseId: new Map([
          [
            1,
            {
              riderId: 9,
              rider: {
                id: 9,
                firstName: 'TestFixture',
                lastName: `${personality}-rider`,
                personality,
                starLevel: 'rookie',
                prestige: 0,
                retired: false,
              },
            },
          ],
        ]),
        rng: () => 0.4,
      });
      return result;
    };
    for (const discipline of competitionDisciplines) {
      for (const personality of ['daring', 'methodical', 'intuitive', 'competitive']) {
        const plain = scoreOne(discipline, traitsOf(), personality);
        const adaptable = scoreOne(discipline, activeAdaptable, personality);
        expect(adaptable.score).toBe(plain.score);
        expect(adaptable.breakdown).toEqual(plain.breakdown);
      }
    }
  });
});
