/**
 * Equoria-prcv0 (owner rulings Q-DESK-977 A and Q-DESK-978 A): while a Premium player holds
 * the Competitor job, their rider and trainer pairs gain 1 more familiarity a day, never more
 * than 5. Their grooms gain nothing from it, in familiarity or in star growth: groom
 * familiarity counts in Conformation Shows (Q-DESK-480).
 *
 * Real rows, the real nightly accrual, groom press, owner's read and Conformation Show
 * settlement. The game days used are in the past.
 *
 * Game-wide suite lock exclusive: runs accrueAssignedStaffFamiliarity over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { giveStaffGrowthProfile } from './helpers/staffGrowthFixture.mjs';
import { careForHealth } from './helpers/healthFixture.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { createAssignment } from '../modules/grooms/services/groomAssignmentService.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import {
  checkConformationEntryInTx,
  settleDueConformationShows,
} from '../modules/competition/services/conformationShowService.mjs';
import {
  accrueAssignedStaffFamiliarity,
  getHorseStaffFamiliarity,
} from '../modules/horses/services/staffFamiliarityService.mjs';

const prefix = 'TestFixture-prcv0-fam';
const tag = () => randomBytes(4).toString('hex');
const hourMs = 60 * 60 * 1000;
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * hourMs);
/** Noon Eastern on game day `n` of this file's calendar (all in the past). */
const day = n => noonOf(today - 60 + n);

const userIds = [];
const horseIds = [];
const riderIds = [];
const trainerIds = [];
const groomIds = [];
const showIds = [];
const cleanup = createCleanupTracker();
const ofUsers = () => ({ userId: { in: userIds } });
const ofHorses = () => ({ horseId: { in: horseIds } });
for (const [label, remove] of [
  ['competitionResult', () => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } })],
  ['showEntry', () => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } })],
  ['show', () => prisma.show.deleteMany({ where: { id: { in: showIds } } })],
  ['horseXpEvent', () => prisma.horseXpEvent.deleteMany({ where: ofHorses() })],
  ['riderAssignment', () => prisma.riderAssignment.deleteMany({ where: ofHorses() })],
  ['trainerAssignment', () => prisma.trainerAssignment.deleteMany({ where: ofHorses() })],
  ['groomInteraction', () => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } })],
  ['groomAssignment', () => prisma.groomAssignment.deleteMany({ where: { foalId: { in: horseIds } } })],
  ['horse', () => prisma.horse.deleteMany({ where: { id: { in: horseIds } } })],
  ['rider', () => prisma.rider.deleteMany({ where: { id: { in: riderIds } } })],
  ['trainer', () => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } })],
  ['groom', () => prisma.groom.deleteMany({ where: { id: { in: groomIds } } })],
  ['notification', () => prisma.notification.deleteMany({ where: ofUsers() })],
  ['userTransaction', () => prisma.userTransaction.deleteMany({ where: ofUsers() })],
  ['xpEvent', () => prisma.xpEvent.deleteMany({ where: ofUsers() })],
  ['playerJob', () => prisma.playerJob.deleteMany({ where: ofUsers() })],
  ['premiumMembership', () => prisma.premiumMembership.deleteMany({ where: ofUsers() })],
  ['user', () => prisma.user.deleteMany({ where: { id: { in: userIds } } })],
]) {
  cleanup.add(remove, label);
}

afterAll(() => cleanup.run(), 60000);

/** A player; `job` is saved as theirs, with Premium running until `premiumEnds` (null: never Premium). */
async function makeUser({ job = null, premiumEnds = noonOf(today + 30) } = {}) {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${t}`,
      email: `${prefix}-${t}@example.com`,
      password: 'not-a-login',
      firstName: 'Competitor',
      lastName: 'Tester',
      money: 5000,
    },
  });
  userIds.push(user.id);
  if (premiumEnds) {
    await prisma.premiumMembership.create({
      data: { userId: user.id, level: 1, startsAt: day(0), endsAt: premiumEnds, monthsGiven: 1 },
    });
  }
  if (job) {
    await prisma.playerJob.create({ data: { userId: user.id, job, pickedAt: day(0) } });
  }
  return user;
}

const takeJob = (userId, job) =>
  prisma.playerJob.upsert({
    where: { userId },
    create: { userId, job, pickedAt: day(0) },
    update: { job },
  });

async function makeHorse(user, overrides = {}) {
  return createTestHorse(
    prisma,
    {
      name: `${prefix}-h-${tag()}`,
      sex: 'Mare',
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      temperament: 'Calm',
      epigeneticModifiers: { positive: [], negative: [], hidden: [] },
      ...overrides,
    },
    horseIds,
  );
}

async function assignRider(user, horse) {
  const rider = await prisma.rider.create({
    data: { firstName: 'TestFixture', lastName: `prcv0-${tag()}`, personality: 'methodical', userId: user.id },
  });
  riderIds.push(rider.id);
  await prisma.riderAssignment.create({
    data: { riderId: rider.id, horseId: horse.id, userId: user.id, isActive: true, startDate: day(0) },
  });
  return rider;
}

async function assignTrainer(user, horse, personality = 'focused') {
  const trainer = await prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `prcv0-${tag()}`,
      personality,
      speciality: 'Dressage',
      userId: user.id,
    },
  });
  trainerIds.push(trainer.id);
  await prisma.trainerAssignment.create({
    data: { trainerId: trainer.id, horseId: horse.id, userId: user.id, isActive: true, startDate: day(0) },
  });
  return trainer;
}

async function makeGroom(user) {
  const groom = await prisma.groom.create({
    data: { name: `${prefix}-g-${tag()}`, personality: 'gentle', sessionRate: 40, startAge: 20, userId: user.id },
  });
  groomIds.push(groom.id);
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  return groom;
}

const riderPair = horseId => prisma.horseRiderRelationship.findFirst({ where: { horseId } });
const trainerPair = horseId => prisma.horseTrainerRelationship.findFirst({ where: { horseId } });
const keys = row => row.lastDailyBreakdown.map(line => line.key);
const todayOf = async (horseId, at, kind) =>
  (await getHorseStaffFamiliarity(horseId, at)).relationships.find(r => r.staffType === kind).today;

describe('familiarity with the Competitor job (Equoria-prcv0)', () => {
  it('the nightly run gives rider and trainer 1 more, once a day however often it runs', async () => {
    const competitor = await makeUser({ job: 'competitor' });
    const plain = await makeUser({ premiumEnds: null });
    const mine = await makeHorse(competitor);
    const theirs = await makeHorse(plain);
    for (const [user, horse] of [
      [competitor, mine],
      [plain, theirs],
    ]) {
      await assignRider(user, horse);
      await assignTrainer(user, horse);
    }

    await accrueAssignedStaffFamiliarity({ now: day(1) });
    await accrueAssignedStaffFamiliarity({ now: day(1) });

    for (const pairOf of [riderPair, trainerPair]) {
      const row = await pairOf(mine.id);
      expect(row).toMatchObject({ score: 3, activeAssignmentDays: 1, lastDailyGain: 3 });
      expect(keys(row)).toEqual(['timeTogether', 'competitor']);
      expect(await pairOf(theirs.id)).toMatchObject({ score: 2, lastDailyGain: 2 });
    }
  });

  it('counts only the nights the job is held, and Premium has not ended', async () => {
    const user = await makeUser();
    const horse = await makeHorse(user);
    await assignRider(user, horse);
    const night = async n => {
      await accrueAssignedStaffFamiliarity({ now: day(n) });
      return (await riderPair(horse.id)).lastDailyGain;
    };

    expect(await night(2)).toBe(2);
    await takeJob(user.id, 'competitor');
    expect(await night(3)).toBe(3);
    await takeJob(user.id, 'herbalist');
    expect(await night(4)).toBe(2);
    await takeJob(user.id, 'competitor');
    await prisma.premiumMembership.update({ where: { userId: user.id }, data: { endsAt: day(5) } });
    // Premium ends exactly at the moment of this run: it is over.
    expect(await night(5)).toBe(2);
    expect((await riderPair(horse.id)).score).toBe(9);
  });

  it('shows the day to come as the night then writes it, Competitor line and all, capped at 5', async () => {
    const user = await makeUser({ job: 'competitor' });
    const neutral = await makeHorse(user);
    await assignRider(user, neutral);
    // Affectionate, and a Patient trainer suits a Stubborn horse: already 5 a day.
    const full = await makeHorse(user, {
      temperament: 'Stubborn',
      epigeneticModifiers: { positive: ['affectionate'], negative: [], hidden: [] },
    });
    await assignTrainer(user, full, 'patient');
    await accrueAssignedStaffFamiliarity({ now: day(6) });

    const cases = [
      [neutral, 'rider', 3, ['timeTogether', 'competitor']],
      [full, 'trainer', 5, ['timeTogether', 'personalityMatch', 'affectionate', 'competitor', 'dailyLimit']],
    ];

    const coming = [];
    for (const [horse, kind, gain, lines] of cases) {
      const view = await todayOf(horse.id, day(7), kind);
      expect(view).toMatchObject({ accrued: false, gain });
      expect(view.breakdown.map(line => line.key)).toEqual(lines);
      expect(view.breakdown).toContainEqual({ key: 'competitor', label: 'Competitor' });
      coming.push(view);
    }
    await accrueAssignedStaffFamiliarity({ now: day(7) });
    for (const [i, [horse, kind]] of cases.entries()) {
      expect(await todayOf(horse.id, day(7), kind)).toEqual({ ...coming[i], accrued: true });
    }
    const stored = (await riderPair(neutral.id)).lastDailyBreakdown;
    expect(stored.reduce((n, line) => n + line.points, 0)).toBe(3);
  });

  it('gives a groom nothing: the daily press gains the same with and without the job', async () => {
    const gains = [];
    for (const userOptions of [{ job: 'competitor' }, { premiumEnds: null }]) {
      const user = await makeUser(userOptions);
      const horse = await makeHorse(user);
      const groom = await makeGroom(user);
      await createAssignment(groom.id, horse.id, user.id, {
        priority: 1,
        replaceExisting: true,
        skipValidation: false,
      });
      await groomHorse({ horseId: horse.id, now: day(8) });
      const row = await prisma.groomHorseSynergy.findFirst({ where: { horseId: horse.id } });
      expect(keys(row)).not.toContain('competitor');
      gains.push([row.synergyScore, row.lastDailyGain]);
    }
    expect(gains).toEqual([
      [3, 3],
      [3, 3],
    ]);
  });

  it('gives a groom nothing: the 50th show of a Conformation Show brings no item to light', async () => {
    const user = await makeUser({ job: 'competitor' });
    const horse = await makeHorse(user, {
      age: 4,
      bondScore: 50,
      conformationScores: Object.fromEntries(
        ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [r, 70]),
      ),
      gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
      ...careForHealth('Good'),
    });
    const groom = await makeGroom(user);
    const items = [{ kind: 'temperament', value: 'Calm', sign: 'positive', revealed: false }];
    await prisma.groomGrowthProfile.update({
      where: { groomId: groom.id },
      data: { items, showsAtLevel: 49 },
    });
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true, startDate: day(0) },
    });
    const show = await prisma.show.create({
      data: {
        name: `${prefix}-s-${tag()}`,
        discipline: 'Conformation',
        showType: 'conformation',
        status: 'open',
        entryFee: 0,
        prize: 0,
        levelMin: 1,
        levelMax: 10,
        openDate: noonOf(today - 8),
        closeDate: noonOf(today - 1),
        runDate: noonOf(today - 1),
        hostUserId: user.id,
        createdByUserId: user.id,
      },
    });
    showIds.push(show.id);
    const entry = await prisma.$transaction(tx =>
      checkConformationEntryInTx(tx, { horseId: horse.id, groomId: groom.id, userId: user.id }),
    );
    await prisma.showEntry.create({
      data: {
        showId: show.id,
        horseId: horse.id,
        userId: user.id,
        groomId: entry.groomId,
        groomSnapshot: entry.groomSnapshot,
      },
    });

    expect(await settleDueConformationShows({ now: new Date(), showIds: [show.id], rng: () => 0.5 })).toBe(1);

    const profile = await prisma.groomGrowthProfile.findUnique({ where: { groomId: groom.id } });
    expect(profile.showsAtLevel).toBe(50);
    expect(profile.items).toEqual(items);
  });
});
