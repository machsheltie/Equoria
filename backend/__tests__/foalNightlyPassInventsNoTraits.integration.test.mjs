/**
 * The nightly foal pass never gives a foal a trait it does not carry
 * (owner ruling 2026-10-26, q98; Equoria-2d55z).
 *
 * The pass used to roll new trait names from the foal's bond score every night
 * (traitEvaluation.evaluateTraitRevelation) and append them. A horse now
 * carries a trait or it doesn't; only grooming and neglect days reveal or
 * switch off traits it carries. The legacy development day stays unchanged.
 *
 * Real database. The reveal RNG always returns 0 so an eligible roll would
 * succeed.
 */

import { describe, beforeAll, afterAll, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../packages/database/prismaClient.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { evaluateHorseTraitReveal } from '../modules/traits/services/traitRevealEngine.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const RUN = randomBytes(5).toString('hex');

describe('nightly foal pass invents no traits (Equoria-2d55z)', () => {
  let user;
  const horseIds = [];

  beforeAll(async () => {
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `tf-noinvent-${RUN}`,
        email: `tf-noinvent-${RUN}@example.com`,
        password: 'x',
        firstName: 'Test',
        lastName: 'Fixture',
      },
    });
  }, 60_000);

  afterAll(async () => {
    const cleanup = createCleanupTracker();
    const ids = [...horseIds];
    cleanup.add(() => prisma.traitHistoryLog.deleteMany({ where: { horseId: { in: ids } } }), 'traitHistoryLog');
    cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: ids } } }), 'foalDevelopment');
    cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? 'none' } }), 'user');
    await cleanup.run();
  }, 60_000);

  it('a fully bonded foal gains no trait names and keeps its legacy development day', async () => {
    const foal = await createTestHorse(
      prisma,
      {
        name: `TestFixture-noinvent-${RUN}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -5),
        age: 0,
        userId: user.id,
        bondScore: 100,
        epigeneticModifiers: { positive: [], negative: [], hidden: ['brave'] },
      },
      horseIds,
    );
    const devBefore = await prisma.foalDevelopment.create({ data: { foalId: foal.id } });
    const result = await evaluateHorseTraitReveal(foal.id, { settings: traitRevealSettings, rng: () => 0 });

    expect(result).toMatchObject({ daysEvaluated: 5, changes: [] });
    const after = await prisma.horse.findUnique({
      where: { id: foal.id },
      include: { foalDevelopment: true },
    });
    expect(after.epigeneticModifiers).toMatchObject({
      positive: [],
      negative: [],
      hidden: ['brave'],
      revealEvaluatedThroughDay: 5,
    });
    // Equoria-z4v77.4 dropped the legacy currentDay counter; the record as a whole is untouched.
    expect(after.foalDevelopment).toEqual(devBefore);
    expect(await prisma.traitHistoryLog.count({ where: { horseId: foal.id } })).toBe(0);
  }, 60_000);
});
