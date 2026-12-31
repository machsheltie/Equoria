/**
 * Fearful and Gentle or Patient care on real horses (Equoria-04snf, owner ruling 2026-12-07,
 * Q-DESK-513 A, approved as written in the bead): "Gentle or Patient grooms can deactivate it
 * before 3."
 *
 * Before age 3, a groomed day on which the groom who did the care is Gentle or Patient is
 * Fearful-deactivation evidence. From the third such day, each such day rolls the central
 * 25% once; a win moves a revealed, active Fearful to dormant: still revealed and carried,
 * never hidden or deleted, and still inherited. A Strict or Energetic groom's days are no
 * evidence. Nothing changes at or after age 3. The per-horse pass is idempotent: a day once
 * evaluated is never rolled again.
 *
 * The engine learns the groom from the GroomInteraction row the player's "groom horse" press
 * writes (groomId is the horse's active assigned groom, in the same transaction as the rest
 * of the groom). Rolls are fixed values: 0.10 wins at 25%, 0.25 loses.
 *
 * Real DB, real engine, real groomHorse, real foaling service; no mocks.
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
import { createFoalFromPregnancy } from '../modules/horses/index.mjs';

const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
  // Foals of the mares here first, then the horses.
  cleanup.add(() => prisma.horse.deleteMany({ where: { damId: { in: horseIds } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-04snf-${RUN}`,
      email: `tf-04snf-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  for (const personality of ['gentle', 'patient', 'strict', 'energetic']) {
    grooms[personality] = await prisma.groom.create({
      data: {
        name: `tf-04snf-${personality}-${RUN}`,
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
      name: `TestFixture-04snf-${RUN}-${horseIds.length}`,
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

const evaluate = (id, { now = NOW, rng = winning } = {}) =>
  evaluateHorseTraitReveal(id, { settings: SETTINGS, rng, now });

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const activeFearful = () => traits({ negative: ['fearful'] });

describe('three Gentle or Patient care days unlock the roll', () => {
  it('Gentle on days 1-3: Fearful switches off on day 3, revealed and dormant', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeFearful(), care: daysOf('gentle', 1, 2, 3) });
    const result = await evaluate(horse.id);
    expect(result.changes).toEqual([
      { trait: 'fearful', change: 'switchedOff', polarity: 'negative', dayOfLife: 3, groomed: true },
    ]);
    expect(await stored(horse.id)).toMatchObject({ negative: [], hidden: [], dormant: ['fearful'] });
    const history = await prisma.traitHistoryLog.findMany({ where: { horseId: horse.id } });
    expect(history.map(h => [h.traitName, h.sourceType])).toEqual([['fearful', 'grooming']]);
  }, 60_000);

  it('Patient days count the same, and a mix of Gentle and Patient adds up', async () => {
    const patient = await makeFoal({ livedDays: 3, modifiers: activeFearful(), care: daysOf('patient', 1, 2, 3) });
    expect((await evaluate(patient.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 3]]);
    const mixed = await makeFoal({
      livedDays: 4,
      modifiers: activeFearful(),
      care: { 1: 'gentle', 2: 'patient', 4: 'gentle' },
    });
    expect((await evaluate(mixed.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 4]]);
  }, 60_000);

  it('two qualifying days are not enough', async () => {
    const horse = await makeFoal({ livedDays: 5, modifiers: activeFearful(), care: daysOf('gentle', 1, 2) });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], dormant: [] });
  }, 60_000);
});

describe('only Gentle or Patient grooming is evidence', () => {
  it('Strict and Energetic grooming on every day never switches Fearful off', async () => {
    const strict = await makeFoal({
      livedDays: 8,
      modifiers: activeFearful(),
      care: daysOf('strict', 1, 2, 3, 4, 5, 6, 7, 8),
    });
    const energetic = await makeFoal({
      livedDays: 8,
      modifiers: activeFearful(),
      care: daysOf('energetic', 1, 2, 3, 4, 5, 6, 7, 8),
    });
    for (const horse of [strict, energetic]) {
      expect((await evaluate(horse.id)).changes).toEqual([]);
      expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], dormant: [] });
    }
  }, 60_000);

  it('Strict days in between neither count nor roll: Gentle 1, 3, 5 switches it off on day 5', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: activeFearful(),
      care: { 1: 'gentle', 2: 'strict', 3: 'gentle', 4: 'strict', 5: 'gentle', 6: 'strict' },
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 5]]);
  }, 60_000);

  it('the general rule still holds for another negative trait on the same Strict days', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: traits({ negative: ['fearful', 'excitable'] }),
      care: daysOf('strict', 1, 2, 3),
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['excitable', 3]]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], dormant: ['excitable'] });
  }, 60_000);
});

describe('the 25% roll, once a day, idempotent', () => {
  it('a losing roll (exactly 25%) leaves Fearful active but marks the days evaluated', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeFearful(), care: daysOf('gentle', 1, 2, 3) });
    expect((await evaluate(horse.id, { rng: losing })).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], [revealProgressKey]: 3 });
    // The same day again: nothing is rolled twice, even with a winning roll.
    const again = await evaluate(horse.id);
    expect(again).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], dormant: [] });
  }, 60_000);

  it('one roll per qualifying day: three qualifying days, two of them rolling, draw two rolls', async () => {
    const horse = await makeFoal({ livedDays: 4, modifiers: activeFearful(), care: daysOf('patient', 1, 2, 3, 4) });
    let calls = 0;
    const counting = () => {
      calls += 1;
      return 0.9;
    };
    await evaluate(horse.id, { rng: counting });
    // Days 3 and 4 roll for Fearful (one roll each); days 1-2 are below the gate.
    expect(calls).toBe(2);
  }, 60_000);

  it('the next day rolls only that day: switched off on day 4 after losing on day 3', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeFearful(), care: daysOf('gentle', 1, 2, 3) });
    await evaluate(horse.id, { rng: losing });
    // Day 4 is lived and groomed by a Gentle groom; evaluated one game day later.
    await prisma.groomInteraction.create({
      data: {
        interactionType: 'leading',
        taskType: 'leading',
        duration: 0,
        foalId: horse.id,
        groomId: grooms.gentle.id,
        timestamp: new Date(NOW.getTime()),
      },
    });
    const result = await evaluate(horse.id, { now: new Date(NOW.getTime() + DAY) });
    expect(result.daysEvaluated).toBe(1);
    expect(result.changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 4]]);
  }, 60_000);
});

describe('before age 3 only', () => {
  it("the rule's last day is the care schedule's last foal day, the end of the reveal window", () => {
    expect(SETTINGS.groomCareSwitchOff.fearful.lastDayOfLife).toBe(lastFoalDay);
    expect(SETTINGS.lastDayOfLife).toBe(lastFoalDay);
  });

  it('Gentle care from day 22 on (age 3) changes nothing', async () => {
    const horse = await makeFoal({
      livedDays: 30,
      modifiers: activeFearful(),
      care: daysOf('gentle', 22, 23, 24, 25, 26),
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: ['fearful'], dormant: [], [revealProgressKey]: 21 });
  }, 60_000);

  it('Gentle care on days 19-21 still counts: switched off on day 21, the last day before 3', async () => {
    const horse = await makeFoal({ livedDays: 30, modifiers: activeFearful(), care: daysOf('gentle', 19, 20, 21, 22) });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 21]]);
  }, 60_000);
});

describe('hidden and dormant Fearful', () => {
  it('a hidden Fearful stays hidden through Gentle care: never revealed, switched or removed', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: traits({ hidden: ['fearful'] }),
      care: daysOf('gentle', 1, 2, 3, 4, 5, 6),
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: [], hidden: ['fearful'], dormant: [] });
  }, 60_000);

  it('a dormant Fearful stays dormant through Gentle care', async () => {
    const horse = await makeFoal({
      livedDays: 6,
      modifiers: traits({ dormant: ['fearful'] }),
      care: daysOf('gentle', 1, 2, 3, 4, 5, 6),
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject({ negative: [], hidden: [], dormant: ['fearful'] });
  }, 60_000);
});

describe('the live "groom horse" press', () => {
  it('three real presses by an assigned Patient groom switch Fearful off on the third day', async () => {
    const horse = await makeFoal({ livedDays: 3, modifiers: activeFearful() });
    await prisma.groomAssignment.create({
      data: { groomId: grooms.patient.id, foalId: horse.id, userId: user.id, isActive: true },
    });
    for (const dayOfLife of [1, 2, 3]) {
      const now = noonOfDay(3, dayOfLife);
      const activity = foalCareToday(horse.dateOfBirth, now).activities[0].id;
      await groomHorse({ horseId: horse.id, activity, now });
    }
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['fearful', 3]]);
  }, 60_000);
});

describe('deactivation preserves inheritance', () => {
  it('a mare whose Fearful was switched off still carries it, and her foal inherits it dormant', async () => {
    const mare = await makeFoal({ livedDays: 3, modifiers: activeFearful(), care: daysOf('gentle', 1, 2, 3) });
    await evaluate(mare.id);
    const switchedOff = await stored(mare.id);
    expect(switchedOff).toMatchObject({ negative: [], hidden: [], dormant: ['fearful'] });

    // Years later the same horse, her trait column exactly as the engine left it, foals
    // through the real service, every trait roll passing.
    const sire = await createTestHorse(
      prisma,
      {
        name: `TestFixture-04snf-sire-${RUN}`,
        sex: 'Stallion',
        dateOfBirth: new Date('2018-01-01'),
        userId: user.id,
        healthStatus: 'Excellent',
        breedId: mare.breedId,
        epigeneticModifiers: traits(),
      },
      horseIds,
    );
    await prisma.horse.update({
      where: { id: mare.id },
      data: {
        sex: 'Mare',
        dateOfBirth: new Date('2018-01-01'),
        age: 8,
        inFoalSinceDate: new Date(Date.now() - 8 * DAY),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: {},
      },
    });
    expect((await stored(mare.id)).dormant).toEqual(['fearful']);
    const { foal } = await createFoalFromPregnancy({ damId: mare.id, options: { traitRng: () => 0 } });
    const born = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { damId: true, epigeneticModifiers: true },
    });
    expect(born.damId).toBe(mare.id);
    expect(born.epigeneticModifiers.dormant).toContain('fearful');
    expect(born.epigeneticModifiers.negative ?? []).not.toContain('fearful');
  }, 60_000);
});
// throwaway: run by name for Equoria-lvdh1
