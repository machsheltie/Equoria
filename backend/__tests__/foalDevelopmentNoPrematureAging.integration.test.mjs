/**
 * Equoria-3i34b and Equoria-z4v77.2: Canonical reveal evaluates only completed
 * Eastern days. Same-day reruns and concurrent passes cannot reevaluate one.
 * The pass leaves the foal's development record unchanged (Equoria-z4v77.4
 * dropped its retired currentDay counter, so the whole record is compared).
 * Real database and engine.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../packages/database/prismaClient.mjs';
import { evaluateHorseTraitReveal } from '../modules/traits/services/traitRevealEngine.mjs';
import { traitRevealSettings } from '../modules/traits/config/traitRevealSettings.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { cleanupTestHorses, testHorseData } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';

const PREFIX = `TestFixture-3i34b-${randomBytes(4).toString('hex')}`;
const createdFoalIds = [];
let owner;

/** A foal born `daysAgo` Eastern game days ago (date-only dob, written as production writes it) with a development record. */
async function makeFoal(daysAgo) {
  const foal = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-${createdFoalIds.length}`,
      sex: 'Filly',
      age: 0,
      dateOfBirth: gameCalendarDate(new Date(), -daysAgo),
      bondScore: 50,
      user: { connect: { id: owner.id } },
    }),
  });
  createdFoalIds.push(foal.id);
  await prisma.foalDevelopment.create({ data: { foalId: foal.id } });
  return foal;
}

function loadFoal(foalId) {
  return prisma.horse.findUnique({ where: { id: foalId }, include: { foalDevelopment: true } });
}

function runPass(foalId) {
  return evaluateHorseTraitReveal(foalId, { settings: traitRevealSettings, rng: Math.random });
}

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      username: PREFIX,
      email: `${PREFIX}@example.com`,
      password: 'irrelevant-hash',
      firstName: 'No',
      lastName: 'Premature',
    },
  });
});

afterAll(async () => {
  // Fail-loud scoped cleanup in FK order (the foalDevelopmentDayAdvance
  // pattern): development rows, then the foals, then their owner.
  const cleanup = createCleanupTracker();
  cleanup.add(
    () => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
    'foalDevelopment',
  );
  cleanup.add(() => cleanupTestHorses(prisma, createdFoalIds), 'horses');
  if (owner) {
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  }
  await cleanup.run();
}, 120000);

describe('no premature foal aging (Equoria-3i34b)', () => {
  it('a foal born today is not developed at all, however many times the pass runs', async () => {
    const foal = await makeFoal(0);
    const before = await loadFoal(foal.id);

    for (let i = 0; i < 3; i++) {
      const result = await runPass(foal.id);
      expect(result).toMatchObject({ daysEvaluated: 0, changes: [] });
    }

    const after = await loadFoal(foal.id);
    expect(after.foalDevelopment).toEqual(before.foalDevelopment);
    expect(after.epigeneticModifiers).toEqual(before.epigeneticModifiers);
  });

  it('evaluates a completed day once without touching the development record', async () => {
    const foal = await makeFoal(1);
    const before = await loadFoal(foal.id);

    expect(await runPass(foal.id)).toMatchObject({ daysEvaluated: 1 });
    const afterFirst = await loadFoal(foal.id);
    expect(afterFirst.epigeneticModifiers.revealEvaluatedThroughDay).toBe(1);
    expect(afterFirst.foalDevelopment).toEqual(before.foalDevelopment);

    expect(await runPass(foal.id)).toMatchObject({ daysEvaluated: 0, changes: [] });
    expect(await loadFoal(foal.id)).toEqual(afterFirst);
  });

  it('evaluates catch-up days only through the last completed game day', async () => {
    const foal = await makeFoal(3);
    const before = await loadFoal(foal.id);

    expect(await runPass(foal.id)).toMatchObject({ daysEvaluated: 3 });
    expect(await runPass(foal.id)).toMatchObject({ daysEvaluated: 0 });
    const after = await loadFoal(foal.id);
    expect(after).toMatchObject({ epigeneticModifiers: { revealEvaluatedThroughDay: 3 } });
    expect(after.foalDevelopment).toEqual(before.foalDevelopment);
  });

  it('two concurrent passes claim each completed day once', async () => {
    const foal = await makeFoal(2);
    const before = await loadFoal(foal.id);
    const results = await Promise.all([runPass(foal.id), runPass(foal.id)]);

    expect(results.map(({ daysEvaluated }) => daysEvaluated).sort()).toEqual([0, 2]);
    const after = await loadFoal(foal.id);
    expect(after).toMatchObject({ epigeneticModifiers: { revealEvaluatedThroughDay: 2 } });
    expect(after.foalDevelopment).toEqual(before.foalDevelopment);
  });
});
