/**
 * Skittish switching off before age 3 on real horses (Equoria-y1tql, owner ruling 2026-12-07,
 * Q-DESK-513 A, approved as written in the bead): "Patient grooms can deactivate it before 3."
 *
 * Before age 3, a groomed day on which the groom who did the care is Patient is evidence. From
 * the third such day, each such day rolls the central 25% once; a win moves an active Skittish
 * to revealed + dormant. Gentle, Strict and Energetic grooms' days are no evidence. Never
 * hidden, never removed; nothing at or after age 3; a hidden or dormant Skittish is inert. The
 * per-horse pass is idempotent.
 *
 * Rolls are fixed values: 0.10 wins at 25%, 0.25 loses. Real DB, real engine, real
 * groomHorse; no mocks.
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
import { foalCareToday, lastFoalDay } from '../modules/grooms/services/foalCareSchedule.mjs';

const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const NOW = new Date(startOfGameDayIndex(gameDayIndex(new Date())).getTime() + 12 * HOUR);
const TODAY = gameDayIndex(NOW);
const winning = () => 0.1;
const losing = () => 0.25;

const cleanup = createCleanupTracker();
const horseIds = [];
let user;
const grooms = {};

beforeAll(async () => {
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'traitHistory');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'interactions');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'activities');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: horseIds } } }), 'development');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: horseIds } } }), 'synergies');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-y1tql-${RUN}`,
      email: `tf-y1tql-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  for (const personality of ['gentle', 'patient', 'strict', 'energetic']) {
    grooms[personality] = await prisma.groom.create({
      data: {
        name: `tf-y1tql-${personality}-${RUN}`,
        personality,
        sessionRate: 40,
        startAge: 20,
        userId: user.id,
      },
    });
    // No hidden growth items (q331): nothing random reaches the groom's work.
    await giveStaffGrowthProfile(prisma, 'groom', grooms[personality].id);
  }
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

/** Noon Eastern on a horse's day of life (day 1 is the birth day). */
const noonOfDay = (livedDays, dayOfLife) =>
  new Date(startOfGameDayIndex(TODAY - livedDays + dayOfLife - 1).getTime() + 12 * HOUR);

/**
 * A foal whose days of life 1..livedDays are complete. `care` maps a day of life to the
 * personality of the groom who did that day's care, written as the GroomInteraction row
 * "groom horse" writes.
 */
async function makeFoal({ livedDays, modifiers, care = {} }) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-y1tql-${RUN}-${horseIds.length}`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(NOW, -livedDays),
      userId: user.id,
      healthStatus: 'Excellent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
  for (const [dayOfLife, personality] of Object.entries(care)) {
    await prisma.groomInteraction.create({
      data: {
        interactionType: 'leading',
        taskType: 'leading',
        duration: 0,
        foalId: horse.id,
        groomId: grooms[personality].id,
        timestamp: noonOfDay(livedDays, Number(dayOfLife)),
      },
    });
  }
  return horse;
}

/** The same personality on each listed day of life. */
const daysOf = (personality, ...dayNumbers) => Object.fromEntries(dayNumbers.map(d => [d, personality]));

const stored = async id =>
  (await prisma.horse.findUnique({ where: { id }, select: { epigeneticModifiers: true } })).epigeneticModifiers;

const evaluate = (id, { rng = winning } = {}) => evaluateHorseTraitReveal(id, { settings: SETTINGS, rng, now: NOW });

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const activeSkittish = () => traits({ negative: ['skittish'] });

describe('Patient care: three qualifying days unlock the roll', () => {
  it('Patient on days 1-3: Skittish switches off on day 3, revealed and dormant', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeSkittish(), care: daysOf('patient', 1, 2, 3) });
    expect((await evaluate(horse.id)).changes).toEqual([
      { trait: 'skittish', change: 'switchedOff', polarity: 'negative', dayOfLife: 3, groomed: true },
    ]);
    expect(await stored(horse.id)).toMatchObject({ negative: [], hidden: [], dormant: ['skittish'] });
    const history = await prisma.traitHistoryLog.findMany({ where: { horseId: horse.id } });
    expect(history.map(h => [h.traitName, h.sourceType])).toEqual([['skittish', 'grooming']]);
  }, 60_000);

  it('two Patient days are not enough', async () => {
    const short = await makeFoal({ livedDays: 5, modifiers: activeSkittish(), care: daysOf('patient', 1, 2) });
    expect((await evaluate(short.id)).changes).toEqual([]);
    expect(await stored(short.id)).toMatchObject({ negative: ['skittish'], dormant: [] });
  }, 60_000);

  it('Gentle, Strict and Energetic grooming on every day never switches it off; in between they neither count nor roll', async () => {
    for (const personality of ['gentle', 'strict', 'energetic']) {
      const horse = await makeFoal({
        livedDays: 8,
        modifiers: activeSkittish(),
        care: daysOf(personality, 1, 2, 3, 4, 5, 6, 7, 8),
      });
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject({ negative: ['skittish'], dormant: [] });
    }
    const mixed = await makeFoal({
      livedDays: 6,
      modifiers: activeSkittish(),
      care: { 1: 'patient', 2: 'gentle', 3: 'patient', 4: 'energetic', 5: 'patient', 6: 'strict' },
    });
    expect((await evaluate(mixed.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['skittish', 5]]);
  }, 60_000);

  it('a losing roll leaves Skittish active, and a day once evaluated never rolls again', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeSkittish(), care: daysOf('patient', 1, 2, 3) });
    expect((await evaluate(horse.id, { rng: losing })).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['skittish'], [revealProgressKey]: 3 });
    expect(await evaluate(horse.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toMatchObject({ negative: ['skittish'], dormant: [] });
  }, 60_000);

  it('three real "groom horse" presses by an assigned Patient groom switch it off on the third day', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeSkittish() });
    await prisma.groomAssignment.create({
      data: { groomId: grooms.patient.id, foalId: horse.id, userId: user.id, isActive: true },
    });
    for (const dayOfLife of [1, 2, 3]) {
      const now = noonOfDay(3, dayOfLife);
      const activity = foalCareToday(horse.dateOfBirth, now).activities[0].id;
      await groomHorse({ horseId: horse.id, activity, now });
    }
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['skittish', 3]]);
  }, 60_000);
});

describe('inert states and the age lock', () => {
  it('a hidden Skittish stays hidden and a dormant one stays dormant under Patient care', async () => {
    for (const modifiers of [traits({ hidden: ['skittish'] }), traits({ dormant: ['skittish'] })]) {
      const horse = await makeFoal({ livedDays: 4, modifiers, care: daysOf('patient', 1, 2, 3, 4) });
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject(modifiers);
    }
  }, 60_000);

  it("the rule ends on the care schedule's last foal day", () => {
    expect(SETTINGS.groomCareSwitchOff.skittish.lastDayOfLife).toBe(lastFoalDay);
  });

  it('Patient care from day 22 on changes nothing', async () => {
    const horse = await makeFoal({
      livedDays: 30,
      modifiers: { ...activeSkittish(), [revealProgressKey]: 21 },
      care: daysOf('patient', 22, 23, 24, 25, 26),
    });
    expect(await evaluate(horse.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toMatchObject({ negative: ['skittish'], dormant: [] });
  }, 60_000);

  it('Patient care on days 19-21 still counts: switched off on day 21, the last day before 3', async () => {
    const horse = await makeFoal({
      livedDays: 30,
      modifiers: { ...activeSkittish(), [revealProgressKey]: 18 },
      care: daysOf('patient', 19, 20, 21, 22),
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['skittish', 21]]);
  }, 60_000);
});
