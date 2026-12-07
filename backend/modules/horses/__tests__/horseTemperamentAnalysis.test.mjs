/**
 * horseTemperamentAnalysis service unit tests (Equoria-rr7 coverage sprint).
 *
 * Tests the exported functions with real DB fixtures.
 * Horse with no interactions exercises zero-data code paths.
 *
 * CONTRACT CHANGED BY THE OWNER, 2026-10-29 (q300, Equoria-efs4j): the old
 * epigeneticFlags store is dropped with every reader. Old contract: a horse with
 * flags and fewer than 5 interactions took a 'flags_and_stats' path, the result
 * carried flagCount, and classifyTemperamentFromFlags was exported. New
 * contract: no flag path, no flagCount, no classifier. A flagless horse (every
 * real horse) takes the same basicStats or interactions path as before.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import {
  analyzeHorseTemperament,
  analyzeBehavioralTrends,
  analyzeBondingPreferences,
  detectTemperamentChanges,
} from '../services/horseTemperamentAnalysis.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { isRosterTrait, getTraitDefinition, traitRosterIds } from '../../traits/index.mjs';
// Equoria-odjt: a CI-proven colorGenotype+phenotype, so no NULL-phenotype fixture leaks.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

let user;
let horse;
const topCleanup = createCleanupTracker();

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-n7qa3). Delete every horse owned by this
  // user (covers `horse` AND the per-test `secondHorse`, both userId-scoped)
  // BEFORE the user, since Horse.userId is onDelete:Restrict (schema:282).
  topCleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  topCleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `horsetemper-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `horsetemper${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'HorseTemper',
      lastName: 'Tester',
      money: 1000,
    },
  });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-HorseTempHorse-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => topCleanup.run(), 30000);

// ── analyzeHorseTemperament ───────────────────────────────────────────────────

describe('analyzeHorseTemperament', () => {
  it('throws for non-existent horse', async () => {
    await expect(analyzeHorseTemperament(999999999)).rejects.toThrow();
  });

  it('returns analysis shape for horse with no interactions', async () => {
    const result = await analyzeHorseTemperament(horse.id);

    expect(result).toBeDefined();
    expect(result.horseId).toBe(horse.id);
    expect(result.horseName).toBe(horse.name);
    expect(typeof result.primaryTemperament).toBe('string');
    expect(typeof result.confidenceLevel).toBe('number');
    expect(typeof result.socialTendency).toBe('number');
    expect(typeof result.adaptability).toBe('number');
    expect(typeof result.dataSource).toBe('string');
    expect(typeof result.reliabilityScore).toBe('number');
    expect(typeof result.interactionCount).toBe('number');
    expect(result).not.toHaveProperty('flagCount');
  });

  it('uses basicStats data source for horse with no interactions', async () => {
    const result = await analyzeHorseTemperament(horse.id);
    expect(result.dataSource).toBe('basicStats');
    expect(result.reliabilityScore).toBe(0.3);
    expect(result.interactionCount).toBe(0);
  });

  // Old contract: this horse carried two flags and took 'flags_and_stats' with
  // flagCount 2. There is no flag path now (Equoria-efs4j).
  it('has no flags_and_stats path: a second horse with no interactions also uses basicStats', async () => {
    const secondHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HorseTempFlags-${Date.now()}`,
        sex: 'Colt',
        dateOfBirth: new Date(),
        age: 0,
        userId: user.id,
      }),
    });

    // secondHorse is userId-scoped to `user`; the top-level fail-loud afterAll
    // sweeps all horses for this user (Equoria-n7qa3), so no per-test delete is
    // needed here. Routing a delete through finally would mask a test-body
    // assertion failure, so it is intentionally omitted.
    const result = await analyzeHorseTemperament(secondHorse.id);
    expect(result.dataSource).toBe('basicStats');
    expect(result.primaryTemperament).toBe('developing');
    expect(result.reliabilityScore).toBe(0.3);
  });
});

// ── analyzeBehavioralTrends ───────────────────────────────────────────────────

describe('analyzeBehavioralTrends', () => {
  it('returns insufficientData for horse with no interactions', async () => {
    const result = await analyzeBehavioralTrends(horse.id);

    expect(result).toBeDefined();
    expect(result.bondingTrend).toBe('insufficientData');
    expect(result.qualityTrend).toBe('insufficientData');
    expect(result.overallDirection).toBe('unknown');
    expect(result.trendStrength).toBe(0);
    expect(result.dataPoints).toBe(0);
  });

  it('returns insufficientData for unknown horseId', async () => {
    const result = await analyzeBehavioralTrends(999999999);
    expect(result.bondingTrend).toBe('insufficientData');
    expect(result.dataPoints).toBe(0);
  });
});

// ── analyzeBondingPreferences ─────────────────────────────────────────────────

describe('analyzeBondingPreferences', () => {
  it('returns no-data defaults for horse with no interactions', async () => {
    const result = await analyzeBondingPreferences(horse.id);

    expect(result).toBeDefined();
    expect(Array.isArray(result.preferredGroomTypes)).toBe(true);
    expect(result.preferredGroomTypes).toHaveLength(0);
    expect(Array.isArray(result.preferredInteractionTypes)).toBe(true);
    expect(result.preferredInteractionTypes).toHaveLength(0);
    expect(result.bondingSpeed).toBe(0.5);
    expect(result.socialNature).toBe(0.5);
    expect(result.trustLevel).toBe(0.5);
    expect(result.dataAvailable).toBe(false);
  });

  it('returns without throwing for unknown horseId', async () => {
    const result = await analyzeBondingPreferences(999999999);
    expect(result).toBeDefined();
    expect(result.dataAvailable).toBe(false);
  });
});

// ── detectTemperamentChanges ──────────────────────────────────────────────────

describe('detectTemperamentChanges', () => {
  it('returns insufficientData for horse with no interactions', async () => {
    const result = await detectTemperamentChanges(horse.id);

    expect(result).toBeDefined();
    expect(result.changeDetected).toBe(false);
    expect(result.changeDirection).toBe('insufficientData');
    expect(result.changeStrength).toBe(0);
    expect(result.timeframe).toBe('unknown');
    expect(Array.isArray(result.contributingFactors)).toBe(true);
    expect(result.dataPoints).toBe(0);
  });

  it('returns insufficientData for unknown horseId', async () => {
    const result = await detectTemperamentChanges(999999999);
    expect(result.changeDetected).toBe(false);
    expect(result.changeDirection).toBe('insufficientData');
  });
});

// ── interactions-based paths (lines 143-175, 287-554) ────────────────────────
// DB fixture: user + groom + horse (no flags) + 7 groomInteractions.
// 7 interactions covers: analyzeHorseTemperament interactions≥5 path,
// analyzeBehavioralTrends ≥3 path, detectTemperamentChanges ≥6 path.

describe('horseTemperamentAnalysis — interactions-based paths (Equoria-jkht)', () => {
  let interUser;
  let interGroom;
  let interHorse;
  const interCleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Scoped, fail-loud cleanup (Equoria-n7qa3). FK order: groomInteractions
    // (foalId -> horse) first, then the horse, then groom, then user (the
    // horse and groom are userId-scoped to interUser; Horse.userId is
    // onDelete:Restrict, schema:282 — horse MUST precede user).
    interCleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: interHorse.id } }), 'interactions');
    interCleanup.add(() => prisma.horse.delete({ where: { id: interHorse.id } }), 'horse');
    interCleanup.add(() => prisma.groom.delete({ where: { id: interGroom.id } }), 'groom');
    interCleanup.add(() => prisma.user.delete({ where: { id: interUser.id } }), 'user');

    interUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `ht-inter-${ts}-${rand()}@test.com`,
        username: `htinter${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'HT',
        lastName: 'Inter',
        money: 1000,
      },
    });

    interGroom = await prisma.groom.create({
      data: {
        name: `TestFixture-HT-Groom-${ts}`,
        personality: 'gentle',
        userId: interUser.id,
        isActive: true,
      },
    });

    interHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HT-InterHorse-${ts}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -30),
        age: 30,
        userId: interUser.id,
      }),
    });

    // 7 interactions: bondingChange rising [0,1,1,2,3,4,5],
    // quality mix: first 4 'good', last 3 'excellent' (43% excellent > 30% threshold).
    // Spaced 1 min apart so createdAt ordering is deterministic for detectTemperamentChanges.
    const interactionData = [
      { bondingChange: 0, quality: 'good' },
      { bondingChange: 1, quality: 'good' },
      { bondingChange: 1, quality: 'good' },
      { bondingChange: 2, quality: 'good' },
      { bondingChange: 3, quality: 'excellent' },
      { bondingChange: 4, quality: 'excellent' },
      { bondingChange: 5, quality: 'excellent' },
    ];

    for (let i = 0; i < interactionData.length; i++) {
      const d = interactionData[i];
      await prisma.groomInteraction.create({
        data: {
          foalId: interHorse.id,
          groomId: interGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: d.bondingChange,
          quality: d.quality,
          timestamp: new Date(ts - (interactionData.length - i) * 60000),
          createdAt: new Date(ts - (interactionData.length - i) * 60000),
        },
      });
    }
  }, 60000);

  afterAll(() => interCleanup.run(), 30000);

  it('uses interactions dataSource when horse has ≥5 interactions (line 143)', async () => {
    const result = await analyzeHorseTemperament(interHorse.id);
    expect(result.dataSource).toBe('interactions');
    expect(result.interactionCount).toBeGreaterThanOrEqual(5);
    expect(result.reliabilityScore).toBeGreaterThan(0);
  });

  it('analyzeBehavioralTrends returns overallDirection=positive with rising bondingChange (lines 287-331)', async () => {
    const result = await analyzeBehavioralTrends(interHorse.id);
    expect(result.dataPoints).toBeGreaterThanOrEqual(3);
    expect(result.bondingTrend).toBe('improving');
    expect(result.overallDirection).toBe('positive');
    expect(typeof result.trendStrength).toBe('number');
  });

  it('analyzeBondingPreferences returns dataAvailable=true with interactions (line 428)', async () => {
    const result = await analyzeBondingPreferences(interHorse.id);
    expect(result.dataAvailable).toBe(true);
    expect(result.totalInteractions).toBeGreaterThanOrEqual(7);
    expect(typeof result.bondingSpeed).toBe('number');
    expect(typeof result.socialNature).toBe('number');
    expect(typeof result.trustLevel).toBe('number');
  });

  it('detectTemperamentChanges returns positive changeDirection with ≥6 interactions (lines 529-553)', async () => {
    const result = await detectTemperamentChanges(interHorse.id);
    expect(result.changeDetected).toBe(true);
    expect(result.changeDirection).toBe('positive');
    expect(result.dataPoints).toBeGreaterThanOrEqual(6);
    expect(Array.isArray(result.contributingFactors)).toBe(true);
    expect(result.contributingFactors).toContain('improvedBonding');
  });
});

// ── Remaining branch coverage (Equoria-rr7) ──────────────────────────────────
// Targets:
//   Lines 671, 673, 676-677: confident/nervous/calm in analyzeFromInteractions
//   Lines 678: outgoing condition evaluated (unreachable true, but line executed)
//   Lines 310-311, 313: negative/stable overallDirection in analyzeBehavioralTrends
//   Line 714: declining direction in calculateTrend
//   Lines 549-552: negative/neutral changeDirection

describe('horseTemperamentAnalysis — remaining branch coverage (Equoria-rr7)', () => {
  let rbrUser, rbrGroom;
  let confidentHorse, nervousHorse, negTrendHorse;
  let neutralChangeHorse, worseningHorse;
  const rbrCleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);

    // Scoped, fail-loud cleanup (Equoria-n7qa3). FK order: groomInteractions
    // (foalId -> horse) first, then the horses, then groom, then user. Horses
    // are deleted by their userId (covers every RBR fixture horse, all of which
    // are owned by rbrUser) BEFORE the user, since Horse.userId is
    // onDelete:Restrict (schema:282).
    rbrCleanup.add(
      () =>
        prisma.groomInteraction.deleteMany({
          where: {
            foalId: {
              in: [
                confidentHorse?.id,
                nervousHorse?.id,
                negTrendHorse?.id,
                neutralChangeHorse?.id,
                worseningHorse?.id,
              ].filter(Boolean),
            },
          },
        }),
      'interactions',
    );
    rbrCleanup.add(() => prisma.horse.deleteMany({ where: { userId: rbrUser.id } }), 'horses');
    rbrCleanup.add(() => prisma.groom.delete({ where: { id: rbrGroom.id } }), 'groom');
    rbrCleanup.add(() => prisma.user.delete({ where: { id: rbrUser.id } }), 'user');

    rbrUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `hta-rbr-${ts}-${rand()}@test.com`,
        username: `htarbr${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'HTA',
        lastName: 'RBR',
        money: 1000,
      },
    });

    rbrGroom = await prisma.groom.create({
      data: {
        name: `TestFixture-HTA-RBR-Groom-${ts}`,
        personality: 'gentle',
        userId: rbrUser.id,
        isActive: true,
      },
    });

    // ── Horse fixtures ─────────────────────────────────────────────────────────
    // confidentHorse: high bondingChange (+3) →
    //   analyzeFromInteractions: confidenceLevel=0.9>0.7 → 'confident'
    //   analyzeBehavioralTrends: all slopes=0 → 'stable' overallDirection
    confidentHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-RBR-Confident-${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date('2019-01-01'),
        age: 30,
        userId: rbrUser.id,
      }),
    });
    for (let i = 0; i < 5; i++) {
      await prisma.groomInteraction.create({
        data: {
          foalId: confidentHorse.id,
          groomId: rbrGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: 3,
          quality: 'good',
        },
      });
    }

    // nervousHorse: negative bondingChange (-1) →
    //   confidenceLevel=0.25<0.4 → 'nervous'
    nervousHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-RBR-Nervous-${ts}`,
        sex: 'Filly',
        dateOfBirth: new Date('2019-01-01'),
        age: 30,
        userId: rbrUser.id,
      }),
    });
    for (let i = 0; i < 5; i++) {
      await prisma.groomInteraction.create({
        data: {
          foalId: nervousHorse.id,
          groomId: rbrGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: -1,
          quality: 'good',
        },
      });
    }

    // negTrendHorse: bondingChange decreasing [5,4,3,2,1,0,-1] →
    //   calculateTrend slope=-1 → 'declining' (line 714)
    //   avgTrendScore=-1/2=-0.5<-0.3 → 'negative' overallDirection (line 311)
    negTrendHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-RBR-NegTrend-${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date('2019-01-01'),
        age: 30,
        userId: rbrUser.id,
      }),
    });
    for (let i = 0; i < 7; i++) {
      await prisma.groomInteraction.create({
        data: {
          foalId: negTrendHorse.id,
          groomId: rbrGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: 5 - i, // [5,4,3,2,1,0,-1]
          quality: 'good',
          createdAt: new Date(ts - (7 - i) * 60000),
        },
      });
    }

    // neutralChangeHorse: 6 identical interactions →
    //   earlyPeriod == recentPeriod → all changes=0 → 'neutral' changeDirection (line 552)
    neutralChangeHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-RBR-Neutral-${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date('2019-01-01'),
        age: 30,
        userId: rbrUser.id,
      }),
    });
    for (let i = 0; i < 6; i++) {
      await prisma.groomInteraction.create({
        data: {
          foalId: neutralChangeHorse.id,
          groomId: rbrGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: 2,
          quality: 'good',
          createdAt: new Date(ts - (6 - i) * 60000),
        },
      });
    }

    // worseningHorse: early 3 excellent with bondingChange=5;
    //   recent 3 poor with bondingChange=1 →
    //   bondingChange metric=-4 (<-0.5) → 'decliningBonding'
    //   overallChange=(-4-3)/2=-3.5<-0.5 → 'negative' changeDirection (line 550)
    worseningHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-RBR-Worsening-${ts}`,
        sex: 'Filly',
        dateOfBirth: new Date('2019-01-01'),
        age: 30,
        userId: rbrUser.id,
      }),
    });
    for (let i = 0; i < 6; i++) {
      const isEarly = i < 3;
      await prisma.groomInteraction.create({
        data: {
          foalId: worseningHorse.id,
          groomId: rbrGroom.id,
          interactionType: 'grooming',
          duration: 30,
          bondingChange: isEarly ? 5 : 1,
          quality: isEarly ? 'excellent' : 'poor',
          createdAt: new Date(ts - (6 - i) * 60000),
        },
      });
    }
  }, 180000);

  afterAll(() => rbrCleanup.run(), 60000);

  // ── analyzeFromInteractions branch paths ──────────────────────────────────────

  it('analyzeFromInteractions: confident temperament (line 671)', async () => {
    const result = await analyzeHorseTemperament(confidentHorse.id);
    expect(result.dataSource).toBe('interactions');
    expect(result.primaryTemperament).toBe('confident');
  });

  it('analyzeFromInteractions: nervous temperament (line 673)', async () => {
    const result = await analyzeHorseTemperament(nervousHorse.id);
    expect(result.dataSource).toBe('interactions');
    expect(result.primaryTemperament).toBe('nervous');
  });

  // Owner roster 2026-10-27 (q117, Equoria-qw4kp): only the twenty roster traits
  // exist. A temperament's trait list names no retired trait (social, reactive).
  it('temperamentTraits names only roster traits', async () => {
    for (const fixture of [confidentHorse, nervousHorse]) {
      const result = await analyzeHorseTemperament(fixture.id);
      expect(result.temperamentTraits.filter(trait => !isRosterTrait(trait))).toEqual([]);
    }
  });

  // ── analyzeBehavioralTrends remaining directions ──────────────────────────────

  it('analyzeBehavioralTrends: stable overallDirection with constant values (line 313)', async () => {
    const result = await analyzeBehavioralTrends(confidentHorse.id);
    expect(result.overallDirection).toBe('stable');
  });

  it('analyzeBehavioralTrends: negative overallDirection + declining bondingTrend (lines 311, 714)', async () => {
    const result = await analyzeBehavioralTrends(negTrendHorse.id);
    expect(result.overallDirection).toBe('negative');
    expect(result.bondingTrend).toBe('declining');
  });

  // ── detectTemperamentChanges remaining directions ─────────────────────────────

  it('detectTemperamentChanges: neutral direction with stable interactions (line 552)', async () => {
    const result = await detectTemperamentChanges(neutralChangeHorse.id);
    expect(result.changeDirection).toBe('neutral');
    expect(result.changeDetected).toBe(false);
  });

  it('detectTemperamentChanges: negative direction + decliningBonding (line 550)', async () => {
    const result = await detectTemperamentChanges(worseningHorse.id);
    expect(result.changeDirection).toBe('negative');
    expect(result.changeDetected).toBe(true);
    expect(result.contributingFactors).toContain('decliningBonding');
  });
});

// ── Temperament and active traits are separate inputs (Equoria-l6jav) ────────
// The temperament is Horse.temperament, one of the twelve (owner 2026-10-21);
// Reactive is a temperament only. The traits are the horse's revealed, active
// roster traits (owner roster 2026-10-27, q117): hidden and dormant traits are
// inert (owner 2026-10-19), and a stored name off the roster is read as
// nothing. The 10-27 renames (social -> outgoing and the rest) were applied to
// stored rows by migration 20261027140000_trait_roster_existing_horses; the
// analyzer guesses no alias. No trait has an owner-given effect on this
// classification, so every trait leaves it exactly as it is without traits.

describe('horseTemperamentAnalysis — temperament and active traits (Equoria-l6jav)', () => {
  const baselineFields = ['primaryTemperament', 'confidenceLevel', 'socialTendency', 'adaptability'];

  async function horseWith(label, temperament, epigeneticModifiers) {
    return prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HTA-l6jav-${label}-${randomBytes(4).toString('hex')}`,
        sex: 'Mare',
        age: 5,
        userId: user.id,
        temperament,
        epigeneticModifiers,
      }),
    });
  }

  const pick = (result, fields) => Object.fromEntries(fields.map(field => [field, result[field]]));

  it('reports Horse.temperament as the temperament: a Reactive horse is Reactive', async () => {
    const reactive = await horseWith('reactive', 'Reactive', { positive: [], negative: [], hidden: [] });
    const result = await analyzeHorseTemperament(reactive.id);
    expect(result.temperament).toBe('Reactive');
    expect(result.temperamentTraits).toEqual([]);
  });

  it('never reads Reactive from the trait store as a trait', async () => {
    const baseline = await analyzeHorseTemperament(
      (await horseWith('calmBase', 'Calm', { positive: [], negative: [], hidden: [] })).id,
    );
    const ghost = await horseWith('calmGhost', 'Calm', {
      positive: ['reactive', 'Reactive'],
      negative: ['reactive'],
      hidden: ['reactive'],
    });
    const result = await analyzeHorseTemperament(ghost.id);
    expect(result.temperament).toBe('Calm');
    expect(result.temperamentTraits).toEqual([]);
    expect(pick(result, baselineFields)).toEqual(pick(baseline, baselineFields));
  });

  it('lists each of the twenty roster traits when active and leaves the classification neutral', async () => {
    expect(traitRosterIds).toHaveLength(20);
    const fixture = await horseWith('roster', 'Steady', { positive: [], negative: [], hidden: [] });
    const baseline = await analyzeHorseTemperament(fixture.id);
    expect(baseline.temperamentTraits).toEqual([]);

    for (const trait of traitRosterIds) {
      const polarity = getTraitDefinition(trait).type;
      await prisma.horse.update({
        where: { id: fixture.id },
        data: {
          epigeneticModifiers: {
            positive: polarity === 'positive' ? [trait] : [],
            negative: polarity === 'negative' ? [trait] : [],
            hidden: [],
          },
        },
      });
      const result = await analyzeHorseTemperament(fixture.id);
      expect({ trait, traits: result.temperamentTraits }).toEqual({ trait, traits: [trait] });
      expect({ trait, temperament: result.temperament }).toEqual({ trait, temperament: 'Steady' });
      expect({ trait, ...pick(result, baselineFields) }).toEqual({ trait, ...pick(baseline, baselineFields) });
    }
  });

  it('ignores hidden and dormant traits, even on a malformed row that also lists them as active', async () => {
    const quiet = await horseWith('hidden', 'Bold', {
      positive: ['heart'],
      negative: ['skittish'],
      hidden: ['brave', 'heart'],
      dormant: ['skittish', 'fearful'],
    });
    const result = await analyzeHorseTemperament(quiet.id);
    expect(result.temperament).toBe('Bold');
    expect(result.temperamentTraits).toEqual([]);
  });

  it('drops unknown legacy data instead of guessing', async () => {
    const legacy = await horseWith('legacy', 'Playful', {
      positive: ['social', 'calm', 'sensitive', 'patient', 'stable', 'energetic', 'bold', 'bonded', 42, null],
      negative: ['antisocial', 'nervous', 'reactive', 'Eager Learner'],
      hidden: [],
    });
    const result = await analyzeHorseTemperament(legacy.id);
    // Playful was renamed Driven (owner 2026-10-21); an unmigrated value is no temperament.
    expect(result.temperament).toBeNull();
    expect(result.temperamentTraits).toEqual([]);

    const malformed = await horseWith('malformed', 'Driven', ['brave']);
    const malformedResult = await analyzeHorseTemperament(malformed.id);
    expect(malformedResult.temperament).toBe('Driven');
    expect(malformedResult.temperamentTraits).toEqual([]);
  });

  it('keeps temperament and traits apart on mixed input', async () => {
    const mixed = await horseWith('mixed', 'Reactive', {
      positive: ['resilient', 'reactive', 'social', 'resilient'],
      negative: ['skittish', 'antisocial'],
      hidden: ['brave'],
    });
    const result = await analyzeHorseTemperament(mixed.id);
    expect(result.temperament).toBe('Reactive');
    expect(result.temperamentTraits).toEqual(['resilient', 'skittish']);
    expect(['confident', 'nervous', 'outgoing', 'developing']).toContain(result.primaryTemperament);
  });
});
