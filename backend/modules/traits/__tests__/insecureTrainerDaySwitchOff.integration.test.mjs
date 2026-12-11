/**
 * Encouraging or Patient trainer days switch Insecure off before age 3 (Equoria-kst75, owner
 * ruling 2026-12-11, Q-DESK-594 A): a day with an Encouraging or Patient trainer counts exactly
 * like a Gentle or Patient grooming day toward switching Insecure off (three days, then the
 * central 25% on each further day), even on days the foal was not groomed.
 *
 * A trainer day is a game day (Eastern) on which the horse had that trainer assigned: from the
 * assignment's start day through the day it ended (still assigned: every day). A day that is both
 * a Gentle/Patient groom day and a trainer day counts once, through the one shared counting path
 * (groomCareSwitchOffDay). Never hidden or removed; nothing at or after age 3; hidden or dormant
 * Insecure is inert.
 *
 * Rolls are fixed values: 0.10 wins at 25%, 0.25 loses. Real DB, real engine; no mocks.
 */

import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { traitRevealSettings as SETTINGS } from '../config/traitRevealSettings.mjs';
import { evaluateHorseTraitReveal } from '../services/traitRevealEngine.mjs';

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
const trainers = {};

beforeAll(async () => {
  cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'traitHistory');
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'interactions');
  cleanup.add(
    () => prisma.trainerAssignment.deleteMany({ where: { horseId: { in: horseIds } } }),
    'trainerAssignments',
  );
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'trainers');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: user?.id ?? 'none' } }), 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf-kst75-${RUN}`,
      email: `tf-kst75-${RUN}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Fixture',
    },
  });
  for (const personality of ['gentle', 'strict']) {
    grooms[personality] = await prisma.groom.create({
      data: {
        name: `tf-kst75-${personality}-${RUN}`,
        personality,
        sessionRate: 40,
        startAge: 20,
        userId: user.id,
      },
    });
    await giveStaffGrowthProfile(prisma, 'groom', grooms[personality].id);
  }
  for (const personality of ['encouraging', 'patient', 'technical', 'competitive', 'focused']) {
    trainers[personality] = await prisma.trainer.create({
      data: {
        firstName: 'Tf',
        lastName: `kst75-${personality}-${RUN}`,
        personality,
        speciality: 'Dressage',
        userId: user.id,
      },
    });
  }
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

/** Noon Eastern on a horse's day of life (day 1 is the birth day). */
const noonOfDay = (livedDays, dayOfLife) =>
  new Date(startOfGameDayIndex(TODAY - livedDays + dayOfLife - 1).getTime() + 12 * HOUR);

/**
 * A foal whose days of life 1..livedDays are complete. `care` maps a day of life to the
 * personality of the groom who did that day's care; `trainer` lists the assignments:
 * { personality, from, to } where `to` omitted means still assigned.
 */
async function makeFoal({ livedDays, modifiers, care = {}, trainer = [] }) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-kst75-${RUN}-${horseIds.length}`,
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
  for (const { personality, from, to } of trainer) {
    await prisma.trainerAssignment.create({
      data: {
        horseId: horse.id,
        trainerId: trainers[personality].id,
        userId: user.id,
        isActive: to === undefined,
        startDate: noonOfDay(livedDays, from),
        updatedAt: noonOfDay(livedDays, to ?? livedDays),
      },
    });
  }
  return horse;
}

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
const switchedOffOn = (dayOfLife, groomed) => [
  { trait: 'insecure', change: 'switchedOff', polarity: 'negative', dayOfLife, groomed },
];

describe('trainer days count like Gentle or Patient grooming days, groomed or not', () => {
  it.each(['encouraging', 'patient'])(
    'a %s trainer on days 1-3, never groomed: Insecure switches off on day 3, revealed and dormant',
    async personality => {
      const horse = await makeFoal({
        livedDays: 3,
        modifiers: activeInsecure(),
        trainer: [{ personality, from: 1 }],
      });
      expect((await evaluate(horse.id)).changes).toEqual(switchedOffOn(3, false));
      expect(await stored(horse.id)).toMatchObject(traits({ dormant: ['insecure'] }));
    },
  );

  it.each(['technical', 'competitive', 'focused'])('a %s trainer is no evidence', async personality => {
    const horse = await makeFoal({
      livedDays: 5,
      modifiers: activeInsecure(),
      trainer: [{ personality, from: 1 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(activeInsecure());
  });

  it('two trainer days are not enough; the third day rolls', async () => {
    const horse = await makeFoal({
      livedDays: 2,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'encouraging', from: 1 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(activeInsecure());
  });

  it('a lost roll on day 3 leaves it on; each further trainer day rolls again', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'patient', from: 1 }],
    });
    const rolls = [0.25, 0.1];
    const result = await evaluate(horse.id, { rng: () => rolls.shift() ?? 0.99 });
    expect(result.changes).toEqual(switchedOffOn(4, false));
  });

  it('a day that is both a Gentle groom day and a trainer day counts once, not twice', async () => {
    const horse = await makeFoal({
      livedDays: 2,
      modifiers: activeInsecure(),
      care: daysOf('gentle', 1, 2),
      trainer: [{ personality: 'encouraging', from: 1 }],
    });
    // Two distinct days: counted twice over this would reach the gate of three on day 2.
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(activeInsecure());
  });

  it('groomed days and trainer days add up as distinct days: gentle 1-2 plus trainer-only day 3', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: activeInsecure(),
      care: daysOf('gentle', 1, 2),
      trainer: [{ personality: 'encouraging', from: 3 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual(switchedOffOn(3, false));
  });

  it('a groomed day by a Strict groom still counts when the trainer is Patient', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: activeInsecure(),
      care: daysOf('strict', 1, 2, 3),
      trainer: [{ personality: 'patient', from: 1 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual(switchedOffOn(3, true));
  });

  it('only the days the trainer was assigned count: assignment ended on day 2 gives two days', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'encouraging', from: 1, to: 2 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(activeInsecure());
  });

  it('separate trainer assignments add their days (1-2 Encouraging, 3 Patient)', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: activeInsecure(),
      trainer: [
        { personality: 'encouraging', from: 1, to: 2 },
        { personality: 'patient', from: 3 },
      ],
    });
    expect((await evaluate(horse.id)).changes).toEqual(switchedOffOn(3, false));
  });

  it('days start at the assignment day: a trainer from day 3 gives days 3-4 only', async () => {
    const horse = await makeFoal({
      livedDays: 4,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'encouraging', from: 3 }],
    });
    // Days 3 and 4 only: two days.
    expect((await evaluate(horse.id)).changes).toEqual([]);
  });

  it('nothing counts at or after age 3: a trainer from day 20 gives only days 20-21', async () => {
    const horse = await makeFoal({
      livedDays: 25,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'encouraging', from: 20 }],
    });
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(activeInsecure());
  });

  it('a hidden Insecure stays hidden and a dormant one stays dormant on trainer days', async () => {
    const hidden = await makeFoal({
      livedDays: 5,
      modifiers: traits({ hidden: ['insecure'] }),
      trainer: [{ personality: 'encouraging', from: 1 }],
    });
    const dormant = await makeFoal({
      livedDays: 5,
      modifiers: traits({ dormant: ['insecure'] }),
      trainer: [{ personality: 'patient', from: 1 }],
    });
    // Losing rolls: no reveal or reactivation roll may win, so trainer days alone change nothing.
    await evaluate(hidden.id, { rng: losing });
    await evaluate(dormant.id, { rng: losing });
    expect(await stored(hidden.id)).toMatchObject(traits({ hidden: ['insecure'] }));
    expect(await stored(dormant.id)).toMatchObject(traits({ dormant: ['insecure'] }));
  });

  it('a foal with no trainer and no groom switches nothing off', async () => {
    const horse = await makeFoal({ livedDays: 5, modifiers: activeInsecure() });
    expect((await evaluate(horse.id)).changes).toEqual([]);
  });

  it('a second pass is idempotent', async () => {
    const horse = await makeFoal({
      livedDays: 3,
      modifiers: activeInsecure(),
      trainer: [{ personality: 'encouraging', from: 1 }],
    });
    await evaluate(horse.id);
    expect((await evaluate(horse.id)).changes).toEqual([]);
    expect(await stored(horse.id)).toMatchObject(traits({ dormant: ['insecure'] }));
  });
});
