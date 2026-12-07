/**
 * breedingPredictionService branch-coverage tests (Equoria-jkht coverage sprint).
 *
 * Pure-path tests (no DB fixture):
 *   generateBreedingData — non-existent ID → throws
 *
 * DB-fixture branch coverage:
 *   generateBreedingData:
 *     horse with traits → hasInsufficientData=false, breedingQuality calculated
 *     horse without traits → hasInsufficientData=true, breedingQuality='poor'
 *
 * The calculateInheritanceProbabilities / predictOffspringTraits /
 * calculateFlagInheritanceScore tests were deleted with those functions
 * (owner ruling 2026-10-19, Equoria-6dace fix round 1).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { generateBreedingData } from '../services/breedingPredictionService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud, scoped cleanup — a failed delete reds afterAll
// instead of being swallowed (the NULL-phenotype leak class).
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

// ── Pure-path tests — no fixture ──────────────────────────────────────────────

describe('generateBreedingData — non-existent horse', () => {
  it('throws when horse does not exist', async () => {
    await expect(generateBreedingData(999999991)).rejects.toThrow('not found');
  });
});

// ── DB fixture branch coverage ────────────────────────────────────────────────

describe('breedingPredictionService — DB fixture branch coverage (Equoria-jkht)', () => {
  let bpsUser;
  let bpsStallionCalm; // Stallion, temperament='calm', 4 traits: brave/focused/fearful/bold
  let bpsMareGentle; // Mare, temperament='gentle', 4 traits: brave/gentle/quickLearner/calm
  let bpsHorseNoTraits; // Mare, no traits → hasInsufficientData=true; temperament=null → unknown key
  let bpsHorseRare; // Mare, 1 rare trait (heart) → parentTraitCounts=1 → low (not insufficient)
  const bpsHorseIds = [];
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Equoria-1ohys: scoped, fail-loud cleanup. The 4 fixture horses are
    // independent (no sireId/damId), so a single id-IN deleteMany removes them
    // before the owning user (Horse.userId onDelete:Restrict, schema:282).
    // traitHistoryLog rows cascade on horse delete. A real scope/FK failure now
    // reds afterAll instead of being swallowed.
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: bpsHorseIds } } }), 'bpsHorses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: bpsUser.id } }), 'bpsUser');

    bpsUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `bps-${ts}-${rand()}@test.com`,
        username: `bps${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'BPS',
        lastName: 'Tester',
        money: 1000,
      },
    });

    bpsStallionCalm = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BPS-StallionCalm-${ts}`,
        sex: 'Stallion',
        dateOfBirth: new Date(),
        age: 4,
        temperament: 'calm',
        userId: bpsUser.id,
      }),
    });

    bpsMareGentle = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BPS-MareGentle-${ts}`,
        sex: 'Mare',
        dateOfBirth: new Date(),
        age: 4,
        temperament: 'gentle',
        userId: bpsUser.id,
      }),
    });

    bpsHorseNoTraits = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BPS-NoTraits-${ts}`,
        sex: 'Mare',
        dateOfBirth: new Date(),
        age: 4,
        userId: bpsUser.id,
      }),
    });

    bpsHorseRare = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BPS-Rare-${ts}`,
        sex: 'Mare',
        dateOfBirth: new Date(),
        age: 4,
        userId: bpsUser.id,
      }),
    });

    bpsHorseIds.push(bpsStallionCalm.id, bpsMareGentle.id, bpsHorseNoTraits.id, bpsHorseRare.id);

    // bpsStallionCalm traits: brave, focused (rare), fearful (negative), bold.
    // Rare and negative are the roster's ruled rarity (q134) and polarity (q135)
    // (Equoria-qw4kp); the old fixture used off-roster sensitive and stubborn.
    for (const [traitName, extra] of [
      ['brave', {}],
      ['focused', {}], // ruled Rare
      ['fearful', {}], // ruled negative
      ['bold', {}],
    ]) {
      await prisma.traitHistoryLog.create({
        data: {
          horseId: bpsStallionCalm.id,
          traitName,
          sourceType: 'groom',
          ageInDays: 100,
          ...extra,
        },
      });
    }

    // bpsMareGentle traits: brave (stacks with stallion), gentle, quickLearner (epigenetic), calm
    for (const [traitName, extra] of [
      ['brave', {}],
      ['gentle', {}],
      ['quickLearner', { isEpigenetic: true }],
      ['calm', {}],
    ]) {
      await prisma.traitHistoryLog.create({
        data: {
          horseId: bpsMareGentle.id,
          traitName,
          sourceType: 'groom',
          ageInDays: 100,
          ...extra,
        },
      });
    }

    // bpsHorseRare: single rare trait
    await prisma.traitHistoryLog.create({
      data: {
        horseId: bpsHorseRare.id,
        traitName: 'heart', // ruled Legendary
        sourceType: 'groom',
        ageInDays: 100,
      },
    });
  }, 60000);

  afterAll(() => cleanup.run(), 30000);

  // ── generateBreedingData branches ───────────────────────────────────────────

  it('generateBreedingData: horse with traits → hasInsufficientData=false, quality computed', async () => {
    const result = await generateBreedingData(bpsStallionCalm.id);
    expect(result.horseId).toBe(bpsStallionCalm.id);
    expect(result.hasInsufficientData).toBe(false);
    expect(result.traitSummary.totalTraits).toBe(4);
    // Old contract: traitSummary.rareTraits was sent (1, focused). Owner ruling
    // 2026-10-27 (q112): players never see rarity (Equoria-qw4kp).
    expect(result.traitSummary).not.toHaveProperty('rareTraits');
    expect(result.traitSummary.negativeTraits).toBe(1); // fearful
    // Old contract: +1 for a rare trait (focused) gave 2. Owner ruling
    // 2026-10-28 (q170): no rare bonus. score = 2 (traits≥4) - 1 (negative) = 1 → 'fair'
    expect(result.breedingQuality).toBe('fair');
    expect(result.epigeneticFlags).toBeDefined();
  });

  // Owner ruling 2026-10-28 (q170): the quality label gives no rare-trait
  // points, which hinted at which traits are rare. Old code: one Legendary
  // trait (heart) scored +1 → 'fair'.
  it('generateBreedingData: a single Legendary trait earns no quality points → "poor"', async () => {
    const result = await generateBreedingData(bpsHorseRare.id);
    expect(result.traitSummary.totalTraits).toBe(1);
    expect(result.breedingQuality).toBe('poor');
  });

  // Owner rulings 2026-10-28: no trait category counts (q169) and no breeding
  // compatibility block (q167, Equoria-8grnh).
  it('generateBreedingData: sends no trait category counts and no breeding compatibility', async () => {
    const result = await generateBreedingData(bpsStallionCalm.id);
    expect(result.traitSummary).not.toHaveProperty('traitsByCategory');
    expect(result).not.toHaveProperty('flagInheritanceScore');
    // Owner ruling 2026-12-07 (Q-DESK-471, Equoria-ynttm): the dead temperamentInfluence block is gone.
    expect(result).not.toHaveProperty('temperamentInfluence');
  });

  it('generateBreedingData: horse without traits → hasInsufficientData=true, quality="poor"', async () => {
    const result = await generateBreedingData(bpsHorseNoTraits.id);
    expect(result.hasInsufficientData).toBe(true);
    expect(result.traitSummary.totalTraits).toBe(0);
    expect(result.breedingQuality).toBe('poor');
  });
});
