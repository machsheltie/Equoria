/**
 * Curious on real horses (Equoria-1cyrl, owner ruling 2026-12-07, Q-DESK-444).
 *
 * The engine learns which activity a foal did from the GroomInteraction row the
 * player's "groom horse" press writes (taskType holds the chosen activity id,
 * written in the same transaction as the rest of the groom). A day on which
 * active Curious did Environment Exploration or Showground Exposure lifts one
 * other eligible carried positive trait's roll from 25% to 35%.
 *
 * Every roll here is the fixed value 0.30: it loses at 25% and wins at 35%, so a
 * reveal happens exactly when, and only when, the lift applies.
 *
 * Real DB, real engine, real groomHorse; no mocks.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { giveStaffGrowthProfile } from './helpers/staffGrowthFixture.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { traitRevealSettings as SETTINGS } from '../modules/traits/config/traitRevealSettings.mjs';
import { evaluateHorseTraitReveal, revealProgressKey } from '../modules/traits/services/traitRevealEngine.mjs';
import { groomHorse } from '../modules/grooms/services/groomCareService.mjs';
import { foalCareBands } from '../modules/grooms/services/foalCareSchedule.mjs';

const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const NOW = new Date(startOfGameDayIndex(gameDayIndex(new Date())).getTime() + 12 * HOUR);
const TODAY = gameDayIndex(NOW);
const thirtyPercent = () => 0.3;

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let groom;

beforeAll(async () => {
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'traitHistory');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { groomId: groom?.id ?? -1 } }), 'interactions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'activities');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: horseIds } } }), 'development');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { groomId: groom?.id ?? -1 } }), 'synergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-curious-${RUN}`,
      email: `tf-curious-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  groom = await prisma.groom.create({
    data: {
      name: `tf-curious-groom-${RUN}`,
      speciality: 'foalCare',
      personality: 'gentle',
      skillLevel: 'expert',
      sessionRate: 40,
      startAge: 20,
      userId: user.id,
    },
  });
  // No hidden growth items (q331): nothing random reaches the groom's work.
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

/** Noon Eastern on a horse's day of life (day 1 is the birth day). */
const noonOfDay = (livedDays, dayOfLife) =>
  new Date(startOfGameDayIndex(TODAY - livedDays + dayOfLife - 1).getTime() + 12 * HOUR);

/**
 * A foal whose days of life 1..livedDays are complete. `care` maps a day of
 * life to the activity id the groom did that day, written as the
 * GroomInteraction row "groom horse" writes.
 */
async function makeFoal({ livedDays, modifiers, care = {}, assignGroom = false }) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-curious-${RUN}-${horseIds.length}`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(NOW, -livedDays),
      userId: user.id,
      healthStatus: 'Excellent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
  for (const [dayOfLife, activity] of Object.entries(care)) {
    await prisma.groomInteraction.create({
      data: {
        interactionType: activity,
        taskType: activity,
        duration: 0,
        foalId: horse.id,
        groomId: groom.id,
        timestamp: noonOfDay(livedDays, Number(dayOfLife)),
      },
    });
  }
  if (assignGroom) {
    await prisma.groomAssignment.create({
      data: { groomId: groom.id, foalId: horse.id, userId: user.id, isActive: true },
    });
  }
  return horse;
}

const stored = async id =>
  (await prisma.horse.findUnique({ where: { id }, select: { epigeneticModifiers: true } })).epigeneticModifiers;

const evaluate = id => evaluateHorseTraitReveal(id, { settings: SETTINGS, rng: thirtyPercent, now: NOW });

const firstDays = { 1: 'gentleTouch', 2: 'trustBuilding', 3: 'leading', 4: 'hoofHandling' };

describe('Curious activities are real foal care activities', () => {
  it('both lifting activities are on the care schedule the groom works from', () => {
    const offered = new Set(foalCareBands.flatMap(b => b.activityIds));
    for (const activity of SETTINGS.curiousBoost.activities) {
      expect(offered.has(activity)).toBe(true);
    }
  });
});

describe('Curious reads the activity the groom actually did', () => {
  it('a Showground Exposure day lifts one other carried positive trait to 35%', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave', 'confident'] },
      care: { ...firstDays, 5: 'showgroundExposure' },
    });
    const result = await evaluate(horse.id);
    // Days 3 and 4 roll at 25% and lose; day 5 rolls brave at 35% and wins.
    // confident keeps its 25% roll and loses. Day 6 is neglected.
    expect(result.changes).toEqual([
      { trait: 'brave', change: 'revealed', polarity: 'positive', dayOfLife: 5, groomed: true },
    ]);
    const mods = await stored(horse.id);
    expect(mods.positive.sort()).toEqual(['brave', 'curious']);
    expect(mods.hidden).toEqual(['confident']);
  });

  it('an Environment Exploration day lifts the roll the same way', async () => {
    const horse = await makeFoal({
      livedDays: 11,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave'] },
      care: { ...firstDays, 5: 'confidenceWalk', 10: 'environmentExploration' },
    });
    const result = await evaluate(horse.id);
    expect(result.changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 10]]);
  });

  it('another activity leaves every roll at 25%', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave', 'confident'] },
      care: { ...firstDays, 5: 'confidenceWalk' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect((await stored(horse.id)).hidden).toEqual(['brave', 'confident']);
  });

  it('hidden Curious is inert, and Curious never lifts itself', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: { positive: [], negative: [], hidden: ['brave', 'curious'] },
      care: { ...firstDays, 5: 'showgroundExposure' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect((await stored(horse.id)).hidden).toEqual(['brave', 'curious']);
  });

  it('a horse that carries no other trait gains none', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: { positive: ['curious'], negative: [], hidden: [] },
      care: { ...firstDays, 5: 'showgroundExposure' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    const mods = await stored(horse.id);
    expect(mods.positive).toEqual(['curious']);
    expect(mods.hidden).toEqual([]);
  });

  it('a re-run the same night evaluates nothing again', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave', 'confident'] },
      care: { ...firstDays, 5: 'showgroundExposure' },
    });
    expect((await evaluate(horse.id)).changes).toHaveLength(1);
    const after = await stored(horse.id);
    const again = await evaluate(horse.id);
    expect(again).toEqual({ horseId: horse.id, daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toEqual(after);
    expect(after[revealProgressKey]).toBe(6);
  });
});

describe('Curious through the real "groom horse" press', () => {
  const pressDays = async (horse, livedDays, activities) => {
    for (const [dayOfLife, activity] of Object.entries(activities)) {
      await groomHorse({ horseId: horse.id, activity, now: noonOfDay(livedDays, Number(dayOfLife)) });
    }
  };

  it('a Showground Exposure press records the activity the engine lifts on', async () => {
    const horse = await makeFoal({
      livedDays: 5,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave'] },
      assignGroom: true,
    });
    await pressDays(horse, 5, { ...firstDays, 5: 'showgroundExposure' });
    const result = await evaluate(horse.id);
    expect(result.changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 5]]);
  }, 60_000);

  it('a refused press records nothing, so the day is not lifted', async () => {
    const horse = await makeFoal({
      livedDays: 5,
      modifiers: { positive: ['curious'], negative: [], hidden: ['brave'] },
      assignGroom: true,
    });
    await pressDays(horse, 5, firstDays);
    // Day 5 offers Showground Exposure, not Environment Exploration.
    await expect(
      groomHorse({ horseId: horse.id, activity: 'environmentExploration', now: noonOfDay(5, 5) }),
    ).rejects.toMatchObject({ code: 'activityNotOffered' });
    const dayFive = await prisma.groomInteraction.count({
      where: {
        foalId: horse.id,
        timestamp: { gte: startOfGameDayIndex(TODAY - 1), lt: startOfGameDayIndex(TODAY) },
      },
    });
    expect(dayFive).toBe(0);
    expect((await evaluate(horse.id)).changes).toEqual([]);
  }, 60_000);
});
