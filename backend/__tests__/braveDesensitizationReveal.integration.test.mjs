/**
 * Brave and desensitizing care on real horses (Equoria-s5zpx, owner ruling 2026-12-07,
 * Q-DESK-513 A): "a desensitizing groom activity counts double toward revealing Brave
 * before 3."
 *
 * The reveal ladder counts groomed days: a Common trait's gate opens on the third groomed
 * day, and from then on each groomed day rolls 25% (q113, q114, q139). A groomed day of
 * life on which the groom did a desensitizing activity counts as two units toward Brave's
 * gate instead of one, once per game day however many such rows the day holds. It only
 * moves a Brave the horse already carries (hidden, or dormant to reactivate), it never
 * helps another trait, it adds no roll and does not change the gate or the chance, and it
 * stops at the last day before age 3.
 *
 * The engine learns the activity from the GroomInteraction row the player's "groom horse"
 * press writes (taskType holds the activity id, in the same transaction as the rest of the
 * groom). Every roll here is the fixed value 0.10, which wins at 25%, so a trait reveals
 * exactly on the first day its gate is open.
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
import { foalCareBands, foalActivityLabel, lastFoalDay } from '../modules/grooms/services/foalCareSchedule.mjs';

const RUN = randomBytes(5).toString('hex');
const HOUR = 3_600_000;
const NOW = new Date(startOfGameDayIndex(gameDayIndex(new Date())).getTime() + 12 * HOUR);
const TODAY = gameDayIndex(NOW);
const tenPercent = () => 0.1;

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
      username: `tf-brave-${RUN}`,
      email: `tf-brave-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  groom = await prisma.groom.create({
    data: {
      name: `tf-brave-groom-${RUN}`,
      personality: 'gentle',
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
 * A foal whose days of life 1..livedDays are complete. `care` maps a day of life to the
 * activity id (or ids, one row each) the groom did that day, written as the
 * GroomInteraction row "groom horse" writes.
 */
async function makeFoal({ livedDays, modifiers, care = {}, assignGroom = false }) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-brave-${RUN}-${horseIds.length}`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(NOW, -livedDays),
      userId: user.id,
      healthStatus: 'Excellent',
      epigeneticModifiers: modifiers,
    },
    horseIds,
  );
  for (const [dayOfLife, activities] of Object.entries(care)) {
    for (const [i, activity] of [activities].flat().entries()) {
      await prisma.groomInteraction.create({
        data: {
          interactionType: activity,
          taskType: activity,
          duration: 0,
          foalId: horse.id,
          groomId: groom.id,
          timestamp: new Date(noonOfDay(livedDays, Number(dayOfLife)).getTime() + i * HOUR),
        },
      });
    }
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

const evaluate = (id, { now = NOW, settings = SETTINGS } = {}) =>
  evaluateHorseTraitReveal(id, { settings, rng: tenPercent, now });

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});

describe('the desensitizing activities are real foal care activities', () => {
  it('Brave reads exactly the three desensitizing activities the care schedule offers', () => {
    const rule = SETTINGS.braveDesensitization;
    expect(rule.trait).toBe('brave');
    expect([...rule.activities].sort()).toEqual(['desensitization', 'noiseDesensitization', 'tackDesensitization']);
    const offered = new Set(foalCareBands.flatMap(b => b.activityIds));
    for (const activity of rule.activities) {
      expect(offered.has(activity)).toBe(true);
      expect(foalActivityLabel(activity)).toEqual(expect.any(String));
    }
    // Before age 3: the last foal day of the care schedule.
    expect(rule.lastDayOfLife).toBe(lastFoalDay);
    expect(rule.unitsPerDay).toBe(2);
  });
});

describe('a desensitizing day counts two units toward Brave', () => {
  it('two desensitizing days open the Common gate (2 + 2 = 4 units): Brave reveals on the second', async () => {
    // Days 1-2 neglected; days 3 and 4 groomed with Desensitization.
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave', 'confident'] }),
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    const result = await evaluate(horse.id);
    // Confident, on plain groomed days (2 < 3), is not yet eligible.
    expect(result.changes).toEqual([
      { trait: 'brave', change: 'revealed', polarity: 'positive', dayOfLife: 4, groomed: true },
    ]);
    const mods = await stored(horse.id);
    expect(mods.positive).toEqual(['brave']);
    expect(mods.hidden).toEqual(['confident']);
  });

  it('the same two days with other activities leave Brave below its gate', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave', 'confident'] }),
      care: { 3: 'leading', 4: 'hoofHandling' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect((await stored(horse.id)).hidden).toEqual(['brave', 'confident']);
  });

  it('one desensitizing day still needs a further groomed day: it reveals there, not on the desensitizing day', async () => {
    // Day 3 Desensitization (2 units), day 4 Leading (3 units).
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 3: 'desensitization', 4: 'leading' },
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 4]]);
  });

  it('Saddle Pad and Noise Work and Tack Introduction count too', async () => {
    const noise = await makeFoal({
      livedDays: 6,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 5: 'noiseDesensitization', 6: 'noiseDesensitization' },
    });
    expect((await evaluate(noise.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 6]]);

    const tack = await makeFoal({
      livedDays: 18,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 17: 'tackDesensitization', 18: 'tackDesensitization' },
    });
    expect((await evaluate(tack.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 18]]);
  });

  it('a dormant Brave turns back on by the same double count', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ dormant: ['brave'] }),
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([
      { trait: 'brave', change: 'reactivated', polarity: 'positive', dayOfLife: 4, groomed: true },
    ]);
  });

  it('a corrupt Brave listed as both positive and dormant gets no double count', async () => {
    const modifiers = traits({ positive: ['brave'], dormant: ['brave'] });
    const horse = await makeFoal({
      livedDays: 4,
      modifiers,
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(modifiers);
  });
});

describe('the double count is narrow', () => {
  it('counts once per game day, however many desensitizing rows the day holds', async () => {
    // Day 3 holds two Desensitization rows: still 2 units, not 3, so day 3 does not roll.
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 3: ['desensitization', 'desensitization'], 4: 'leading' },
    });
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 4]]);
  });

  it('never creates Brave and never helps another trait', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['confident', 'curious'] }),
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    const mods = await stored(horse.id);
    expect(mods.positive).toEqual([]);
    expect(mods.hidden).toEqual(['confident', 'curious']);
    expect(JSON.stringify(mods)).not.toMatch(/brave/);
  });

  it('a revealed Brave is left alone', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ positive: ['brave'] }),
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect((await stored(horse.id)).positive).toEqual(['brave']);
  });

  it('stops at the last day before age 3, even where an evaluated window runs longer', async () => {
    // A window stretched to day 30 so the age lock is the rule's own, not the window's.
    const longWindow = { ...SETTINGS, lastDayOfLife: 30 };
    const horse = await makeFoal({
      livedDays: 24,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 22: 'desensitization', 23: 'desensitization', 24: 'leading' },
    });
    // Days 22 and 23 are past age 3, so each counts one unit: the gate opens on day 24.
    expect((await evaluate(horse.id, { settings: longWindow })).changes.map(c => [c.trait, c.dayOfLife])).toEqual([
      ['brave', 24],
    ]);
  });

  it('a later night still counts the desensitizing days evaluated on an earlier night', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 3: 'desensitization', 4: 'leading' },
    });
    // The first night sees days 1-3 only (2 units): nothing.
    const firstNight = await evaluate(horse.id, { now: new Date(NOW.getTime() - 24 * HOUR) });
    expect(firstNight).toMatchObject({ daysEvaluated: 3, changes: [] });
    // The next night: day 4 is the third unit (two from day 3, one from day 4).
    const nextNight = await evaluate(horse.id);
    expect(nextNight.changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 4]]);
  });

  it('a re-run the same night evaluates nothing again', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      care: { 3: 'desensitization', 4: 'desensitization' },
    });
    expect((await evaluate(horse.id)).changes).toHaveLength(1);
    const after = await stored(horse.id);
    expect(await evaluate(horse.id)).toEqual({ horseId: horse.id, daysEvaluated: 0, changes: [] });
    expect(await stored(horse.id)).toEqual(after);
    expect(after[revealProgressKey]).toBe(4);
  });
});

describe('through the real "groom horse" press', () => {
  it('two Desensitization presses record the activity the engine double-counts', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      assignGroom: true,
    });
    for (const dayOfLife of [3, 4]) {
      await groomHorse({ horseId: horse.id, activity: 'desensitization', now: noonOfDay(4, dayOfLife) });
    }
    expect((await evaluate(horse.id)).changes.map(c => [c.trait, c.dayOfLife])).toEqual([['brave', 4]]);
  }, 60_000);

  it('a refused press records nothing, so the day counts nothing', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: traits({ hidden: ['brave'] }),
      assignGroom: true,
    });
    await groomHorse({ horseId: horse.id, activity: 'desensitization', now: noonOfDay(4, 3) });
    // Day 4 offers Desensitization, not Tack Introduction.
    await expect(
      groomHorse({ horseId: horse.id, activity: 'tackDesensitization', now: noonOfDay(4, 4) }),
    ).rejects.toMatchObject({ code: 'activityNotOffered' });
    // One desensitizing day (2 units) and nothing else: below the gate.
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect((await stored(horse.id)).hidden).toEqual(['brave']);
  }, 60_000);
});
