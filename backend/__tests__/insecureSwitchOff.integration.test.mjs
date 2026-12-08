/**
 * Insecure switching off before age 3 on real horses (Equoria-r9t0h, owner ruling 2026-12-07,
 * Q-DESK-513 A, approved as written in the bead): "Gentle or Patient grooms can deactivate it
 * before 3; Confident on the same horse can switch it off before 3."
 *
 *   - Gentle or Patient care: before age 3, a groomed day on which the groom who did the care
 *     is Gentle or Patient is evidence. From the third such day, each such day rolls the
 *     central 25% once; a win moves an active Insecure to revealed + dormant. A Strict or
 *     Energetic groom's days are no evidence.
 *   - Confident: a day of life before age 3 that ends with Confident active switches an active
 *     Insecure off (revealed + dormant) with no roll.
 *   - Never hidden, never removed; nothing at or after age 3; hidden or dormant Insecure, and
 *     hidden or dormant Confident, are inert. The per-horse pass is idempotent.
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
      username: `tf-r9t0h-${RUN}`,
      email: `tf-r9t0h-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  for (const personality of ['gentle', 'patient', 'strict', 'energetic']) {
    grooms[personality] = await prisma.groom.create({
      data: {
        name: `tf-r9t0h-${personality}-${RUN}`,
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
      name: `TestFixture-r9t0h-${RUN}-${horseIds.length}`,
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
const activeInsecure = () => traits({ negative: ['insecure'] });
const withConfident = () => traits({ positive: ['confident'], negative: ['insecure'] });

describe('Gentle or Patient care: three qualifying days unlock the roll', () => {
  it('Gentle on days 1-3: Insecure switches off on day 3, revealed and dormant', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeInsecure(), care: daysOf('gentle', 1, 2, 3) });
    expect((await evaluate(horse.id)).changes).toEqual([
      { trait: 'insecure', change: 'switchedOff', polarity: 'negative', dayOfLife: 3, groomed: true },
    ]);
    expect(await stored(horse.id)).toMatchObject({ negative: [], hidden: [], dormant: ['insecure'] });
    const history = await prisma.traitHistoryLog.findMany({ where: { horseId: horse.id } });
    expect(history.map(h => [h.traitName, h.sourceType])).toEqual([['insecure', 'grooming']]);
  }, 60_000);

  it('Patient days count the same; two qualifying days are not enough', async () => {
    const patient = await makeFoal({ livedDays: 3, modifiers: activeInsecure(), care: daysOf('patient', 1, 2, 3) });
    expect((await evaluate(patient.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['insecure', 3]]);
    const short = await makeFoal({ livedDays: 5, modifiers: activeInsecure(), care: daysOf('gentle', 1, 2) });
    expect((await evaluate(short.id)).changes).toEqual([]);
    expect(await stored(short.id)).toMatchObject({ negative: ['insecure'], dormant: [] });
  }, 60_000);

  it('Strict and Energetic grooming on every day never switches it off; in between they neither count nor roll', async () => {
    for (const personality of ['strict', 'energetic']) {
      const horse = await makeFoal({
        livedDays: 8,
        modifiers: activeInsecure(),
        care: daysOf(personality, 1, 2, 3, 4, 5, 6, 7, 8),
      });
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject({ negative: ['insecure'], dormant: [] });
    }
    const mixed = await makeFoal({
      livedDays: 6,
      modifiers: activeInsecure(),
      care: { 1: 'patient', 2: 'strict', 3: 'gentle', 4: 'energetic', 5: 'gentle', 6: 'strict' },
    });
    expect((await evaluate(mixed.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['insecure', 5]]);
  }, 60_000);

  it('a losing roll leaves Insecure active, and a day once evaluated never rolls again', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeInsecure(), care: daysOf('gentle', 1, 2, 3) });
    expect((await evaluate(horse.id, { rng: losing })).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['insecure'], [revealProgressKey]: 3 });
    expect(await evaluate(horse.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toMatchObject({ negative: ['insecure'], dormant: [] });
  }, 60_000);

  it('three real "groom horse" presses by an assigned Gentle groom switch it off on the third day', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeInsecure() });
    await prisma.groomAssignment.create({
      data: { groomId: grooms.gentle.id, foalId: horse.id, userId: user.id, isActive: true },
    });
    for (const dayOfLife of [1, 2, 3]) {
      const now = noonOfDay(3, dayOfLife);
      const activity = foalCareToday(horse.dateOfBirth, now).activities[0].id;
      await groomHorse({ horseId: horse.id, activity, now });
    }
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['insecure', 3]]);
  }, 60_000);
});

describe('an active Confident on the same horse switches Insecure off before age 3', () => {
  it('both active from birth: Insecure goes revealed + dormant on day 1, with no roll', async () => {
    const horse = await makeFoal({ livedDays: 2, modifiers: withConfident() });
    let calls = 0;
    const counting = () => {
      calls += 1;
      return 0.99;
    };
    expect((await evaluate(horse.id, { rng: counting })).changes).toEqual([
      { trait: 'insecure', change: 'switchedOff', polarity: 'negative', dayOfLife: 1, groomed: false },
    ]);
    expect(calls).toBe(0);
    expect(await stored(horse.id)).toMatchObject({
      positive: ['confident'],
      negative: [],
      hidden: [],
      dormant: ['insecure'],
    });
    // Idempotent: the same days again change nothing.
    expect(await evaluate(horse.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
  }, 60_000);

  it('Confident revealed by grooming on day 3 switches Insecure off the same day, even with Strict care', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: traits({ hidden: ['confident'], negative: ['insecure'] }),
      care: daysOf('strict', 1, 2, 3),
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.change, c.dayOfLife])).toEqual([
      ['confident', 'revealed', 3],
      ['insecure', 'switchedOff', 3],
    ]);
    expect(await stored(horse.id)).toMatchObject({ positive: ['confident'], negative: [], dormant: ['insecure'] });
  }, 60_000);

  it('a hidden or dormant Confident switches nothing off', async () => {
    for (const modifiers of [
      traits({ hidden: ['confident'], negative: ['insecure'] }),
      traits({ dormant: ['confident'], negative: ['insecure'] }),
    ]) {
      const horse = await makeFoal({ livedDays: 2, modifiers });
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject({ negative: ['insecure'] });
    }
  }, 60_000);

  it('a hidden Insecure stays hidden and a dormant one stays dormant beside an active Confident', async () => {
    for (const modifiers of [
      traits({ positive: ['confident'], hidden: ['insecure'] }),
      traits({ positive: ['confident'], dormant: ['insecure'] }),
    ]) {
      const horse = await makeFoal({ livedDays: 2, modifiers });
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject(modifiers);
    }
  }, 60_000);
});

describe('before age 3 only', () => {
  it("both rules end on the care schedule's last foal day, the end of the reveal window", () => {
    expect(SETTINGS.groomCareSwitchOff.insecure.lastDayOfLife).toBe(lastFoalDay);
    expect(SETTINGS.activeTraitSwitchOff.insecure.lastDayOfLife).toBe(lastFoalDay);
    expect(SETTINGS.lastDayOfLife).toBe(lastFoalDay);
  });

  it('a horse already past day 21 with both active, and Gentle care from day 22, changes nothing', async () => {
    const horse = await makeFoal({
      livedDays: 30,
      modifiers: { ...withConfident(), [revealProgressKey]: 21 },
      care: daysOf('gentle', 22, 23, 24, 25, 26),
    });
    expect(await evaluate(horse.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toMatchObject({ positive: ['confident'], negative: ['insecure'], dormant: [] });
  }, 60_000);

  it('Gentle care on days 19-21 still counts: switched off on day 21, the last day before 3', async () => {
    const horse = await makeFoal({
      livedDays: 30,
      modifiers: { ...activeInsecure(), [revealProgressKey]: 18 },
      care: daysOf('gentle', 19, 20, 21, 22),
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['insecure', 21]]);
  }, 60_000);
});
