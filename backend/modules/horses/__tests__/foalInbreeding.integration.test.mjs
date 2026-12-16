/**
 * Inbreeding at foaling, on real pedigrees (Equoria-jmxir; audit finding BRE-04).
 *
 *   - BRE-04: the foal's lineage walk listed each ancestor once, so a shared
 *     grandparent could never be seen and the inbreeding roll never ran.
 *   - BF-13 / BF-13-FINAL (2026-12-04): +5% Fragile chance per duplicate
 *     ancestor within three generations, with the mare's health multiplier.
 *   - Q-DESK-797 / Q-DESK-815 (2026-12-15/16): 1% off each stat and each
 *     conformation score per duplicate ancestor within FIVE generations; the
 *     same step for parent-child and full-sibling matings. No cap.
 *   - Q-DESK-821 A (2026-12-16): the cut rounds any part-point UP, so every
 *     duplicate costs at least 1 point on each score above 0; 0 stays 0.
 *   - Q-DESK-822 B (2026-12-16): every extra appearance of a horse counts
 *     (3 appearances = 2 duplicates, 4 = 3).
 *
 * Q-DESK-819 A (2026-12-16): only the shared horse itself is a duplicate, not
 * the horses behind it. Half-siblings are 1 duplicate and full siblings 2,
 * whatever depth the pedigree has. The parents are generation 1; a horse seen
 * again counts once per extra appearance, and its ancestors are not walked
 * again behind the repeat. A horse genuinely in three separate slots is two,
 * in four slots three (Q-DESK-822 B).
 *
 * Real database, real foaling service, no mocks. Founders have no parents.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { pedigreeAppearances, resolveFoalInbreeding } from '../services/foalInbreeding.mjs';
import { fetchPedigreeGraph } from '../services/pedigreeWalker.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateInheritedConformationScores } from '../services/conformationService.mjs';
import { horseStatNames } from '../services/foalLineageStatBonus.mjs';

const SCOPE = 'TestFixture-jmxir';
const RUN = randomBytes(5).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;

const regions = ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'];
const parentConformation = {
  head: 80,
  neck: 74,
  shoulders: 90,
  back: 66,
  hindquarters: 85,
  legs: 71,
  hooves: 77,
  topline: 88,
  overallConformation: 79,
};
const allStats = value => Object.fromEntries(horseStatNames.map(stat => [stat, value]));
const noTraits = { positive: [], negative: [], hidden: [], dormant: [] };

let user;
let breed;
const h = {};
const cleanup = createCleanupTracker();

async function horse(key, sex, parents = {}, extra = {}) {
  const row = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${SCOPE}-${key}-${RUN}`,
      sex,
      age: 6,
      breedId: breed.id,
      userId: user.id,
      sireId: parents.sire?.id ?? null,
      damId: parents.dam?.id ?? null,
      epigeneticModifiers: noTraits,
      ...extra,
    }),
  });
  h[key] = row;
  return row;
}

/** A breeding-ready parent: every stat 100, fixed conformation, no traits. */
const parentFacts = { ...allStats(100), conformationScores: parentConformation };

/**
 * A parent with the stats horses really have today (store horses start at
 * 1-20): 15 on most stats, and speed 1, stamina 25, agility 0. With statRng
 * 0.5 the foal's base stat is exactly this value (both parents share it).
 */
const lowStats = { ...allStats(15), speed: 1, stamina: 25, agility: 0 };
const lowParentFacts = { ...lowStats, conformationScores: parentConformation };

/** The foal's stats after `duplicates` from lowStats, hard-coded per Q-DESK-821 A. */
const lowStatsAfter = {
  1: { speed: 0, stamina: 24, agility: 0, rest: 14 },
  2: { speed: 0, stamina: 23, agility: 0, rest: 13 },
  3: { speed: 0, stamina: 22, agility: 0, rest: 12 },
};
const expectLowStats = (born, duplicates) => {
  const want = lowStatsAfter[duplicates];
  for (const stat of horseStatNames) {
    expect([stat, born[stat]]).toEqual([stat, want[stat] ?? want.rest]);
  }
};

/** A horse with a complete pedigree `above` generations behind it, every slot a distinct horse. */
async function tree(key, sex, above) {
  if (above === 0) {
    return horse(key, sex);
  }
  const sire = await tree(`${key}s`, 'Stallion', above - 1);
  const dam = await tree(`${key}d`, 'Mare', above - 1);
  return horse(key, sex, { sire, dam });
}

/** Put `dam` in foal to `sire`, healthy (vetted and fed today), unfed in pregnancy. */
async function inFoal(dam, sire) {
  await prisma.horse.update({
    where: { id: dam.id },
    data: {
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
      lastVettedDate: gameCalendarDate(new Date(), 0),
      lastFedDate: new Date(),
      hungerSince: null,
      lastBredDate: null,
    },
  });
}

const foal = (dam, traitRoll, conformationSeed) =>
  createFoalFromPregnancy({
    damId: dam.id,
    options: {
      rng: () => 0.99,
      statRng: () => 0.5, // factor exactly 1: the base stat is the parents' average
      traitRng: () => traitRoll,
      conformationRng: seededRng(conformationSeed),
    },
  });

/** The foal's conformation without inbreeding: the real generator, same seed. */
const baselineConformation = seed =>
  generateInheritedConformationScores('Thoroughbred', parentConformation, parentConformation, 0, seededRng(seed));

/**
 * Expected conformation region after the penalty. Region scores are 0-100,
 * where `duplicates` percent is at most `duplicates` points, so Q-DESK-821 A
 * (part-points round up, at least 1 point per duplicate) takes exactly one
 * point per duplicate, never below 0.
 */
const minusPercent = (value, duplicates) => Math.max(0, value - duplicates);

beforeAll(async () => {
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `jmxir-${RUN}@test.com`,
      username: `jmxir${RUN}`,
      password: 'irrelevant-hash',
      firstName: 'Inbred',
      lastName: 'Foal',
      money: 0,
    },
  });
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: user.id } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id, age: 0 } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  breed = await prisma.breed.findFirst({ where: { name: 'Thoroughbred' } });

  // A: half-siblings by a founder grandsire G.
  await horse('G', 'Stallion');
  await horse('B', 'Mare');
  await horse('C', 'Mare');
  await horse('S', 'Stallion', { sire: h.G, dam: h.B }, parentFacts);
  await horse('M', 'Mare', { sire: h.G, dam: h.C }, parentFacts);

  // B: half-siblings by a grandsire G2 whose own parents are recorded.
  await horse('GP1', 'Stallion');
  await horse('GP2', 'Mare');
  await horse('G2', 'Stallion', { sire: h.GP1, dam: h.GP2 });
  await horse('S2', 'Stallion', { sire: h.G2, dam: h.B });
  await horse('M2', 'Mare', { sire: h.G2, dam: h.C });

  // B2: half-siblings by G2, and GP1 (G2's sire) also stands independently as
  // the dam's maternal grandsire.
  await horse('D10', 'Mare', { sire: h.GP1, dam: h.C });
  await horse('M10', 'Mare', { sire: h.G2, dam: h.D10 });

  // C: full siblings. D: sire bred to his own daughter.
  await horse('S3', 'Stallion', { sire: h.G, dam: h.B });
  await horse('M3', 'Mare', { sire: h.G, dam: h.B });
  await horse('M4', 'Mare', { sire: h.S, dam: h.C });

  // E: G5 fills three slots: both grandsires, and the dam's maternal great-grandsire.
  await horse('G5', 'Stallion');
  await horse('D5', 'Mare', { sire: h.G5, dam: h.C });
  await horse('S5', 'Stallion', { sire: h.G5, dam: h.B });
  await horse('M5', 'Mare', { sire: h.G5, dam: h.D5 });

  // F: Z is the sire's great-great-grandsire (generation 5) and the dam's
  // great-grandsire (generation 4): inside five generations, outside three.
  await horse('Z', 'Stallion');
  await horse('S6c', 'Stallion', { sire: h.Z });
  await horse('S6b', 'Stallion', { sire: h.S6c });
  await horse('S6a', 'Stallion', { sire: h.S6b });
  await horse('S6', 'Stallion', { sire: h.S6a }, parentFacts);
  await horse('M6b', 'Stallion', { sire: h.Z });
  await horse('M6a', 'Stallion', { sire: h.M6b });
  await horse('M6', 'Mare', { sire: h.M6a }, parentFacts);

  // G: Z7 is generation 6 on both sides: beyond every window.
  await horse('Z7', 'Stallion');
  let sireLine = h.Z7;
  let damLine = h.Z7;
  for (const n of [1, 2, 3, 4]) {
    sireLine = await horse(`S7-${n}`, 'Stallion', { sire: sireLine });
    damLine = await horse(`M7-${n}`, 'Stallion', { sire: damLine });
  }
  await horse('S7', 'Stallion', { sire: sireLine });
  await horse('M7', 'Mare', { sire: damLine });

  // I: complete five-generation pedigrees (62 slots). X8, A8 and B8 each carry
  // three generations behind them, so they and their ancestors fill
  // generations 2-5. S8 x M8 are half-siblings by X8; S9 x M9 full siblings.
  await tree('X8', 'Stallion', 3);
  await tree('A8', 'Mare', 3);
  await tree('B8', 'Mare', 3);
  await horse('S8', 'Stallion', { sire: h.X8, dam: h.A8 }, parentFacts);
  await horse('M8', 'Mare', { sire: h.X8, dam: h.B8 }, parentFacts);
  await horse('S9', 'Stallion', { sire: h.X8, dam: h.A8 }, parentFacts);
  await horse('M9', 'Mare', { sire: h.X8, dam: h.A8 }, parentFacts);

  // L: the realistic-stat pairs (lowParentFacts). Half-siblings by G, full
  // siblings by G x B, G5 in three slots (as E), and G5 in four slots (both
  // grandsires and both parents' maternal great-grandsire).
  await horse('SL1', 'Stallion', { sire: h.G, dam: h.B }, lowParentFacts);
  await horse('ML1', 'Mare', { sire: h.G, dam: h.C }, lowParentFacts);
  await horse('SL2', 'Stallion', { sire: h.G, dam: h.B }, lowParentFacts);
  await horse('ML2', 'Mare', { sire: h.G, dam: h.B }, lowParentFacts);
  await horse('SL3', 'Stallion', { sire: h.G5, dam: h.B }, lowParentFacts);
  await horse('ML3', 'Mare', { sire: h.G5, dam: h.D5 }, lowParentFacts);
  await horse('D4', 'Mare', { sire: h.G5, dam: h.B });
  await horse('SL4', 'Stallion', { sire: h.G5, dam: h.D4 }, lowParentFacts);
  await horse('ML4', 'Mare', { sire: h.G5, dam: h.D5 }, lowParentFacts);

  // H: unrelated parents.
  await horse('U1', 'Stallion', {}, parentFacts);
  await horse('U2', 'Mare', {}, parentFacts);
}, 300_000);

afterAll(() => cleanup.run(), 60_000);

const counts = async (sireKey, damKey) => {
  const { fragileDuplicates, penaltyDuplicates } = await resolveFoalInbreeding({
    sireId: h[sireKey].id,
    damId: h[damKey].id,
  });
  return { fragileDuplicates, penaltyDuplicates };
};

describe('duplicate ancestors in a real pedigree (BRE-04)', () => {
  it('a shared founder grandsire (half-siblings) is one duplicate in both windows', async () => {
    expect(await counts('S', 'M')).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
  });

  it("a shared grandsire's recorded parents add nothing: one duplicate (Q-DESK-819 A)", async () => {
    expect(await counts('S2', 'M2')).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
  });

  it("a shared grandsire's sire who also stands in a third branch counts once more: two", async () => {
    // G2 repeats (1). GP1 is behind the first G2 and is the dam's maternal
    // grandsire (1). GP2, behind G2 only, adds nothing.
    expect(await counts('S2', 'M10')).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
  });

  it('full siblings share both founder parents: two duplicates', async () => {
    expect(await counts('S3', 'M3')).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
  });

  it('a sire bred to his daughter: one duplicate, the sire himself (Q-DESK-819 A)', async () => {
    // S is the sire (gen 1) and the dam's sire (gen 2). His parents G and B,
    // behind the repeat, add nothing.
    expect(await counts('S', 'M4')).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
  });

  it('a horse in three slots is two duplicates (Q-DESK-822 B)', async () => {
    expect(await counts('S5', 'M5')).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
  });

  it('a horse in four slots is three duplicates (Q-DESK-822 B)', async () => {
    const graph = await fetchPedigreeGraph([h.SL4.id, h.ML4.id], 5);
    const appearances = pedigreeAppearances(graph, h.SL4.id, h.ML4.id, 5);
    expect(appearances.filter(a => a.id === h.G5.id)).toHaveLength(4);
    expect(await counts('SL4', 'ML4')).toEqual({ fragileDuplicates: 3, penaltyDuplicates: 3 });
  });

  it('a duplicate at generations 4 and 5 counts for the penalty only', async () => {
    expect(await counts('S6', 'M6')).toEqual({ fragileDuplicates: 0, penaltyDuplicates: 1 });
  });

  it('a duplicate at generation 6 counts for neither', async () => {
    expect(await counts('S7', 'M7')).toEqual({ fragileDuplicates: 0, penaltyDuplicates: 0 });
  });

  it('half-siblings with complete five-generation pedigrees: one duplicate (Q-DESK-819 A)', async () => {
    // The pedigree really is complete: 47 distinct horses reach generation 5.
    const graph = await fetchPedigreeGraph([h.S8.id, h.M8.id], 5);
    const appearances = pedigreeAppearances(graph, h.S8.id, h.M8.id, 5);
    expect(new Set(appearances.map(a => a.id)).size).toBe(47);
    expect(Math.max(...appearances.map(a => a.generation))).toBe(5);
    expect(await counts('S8', 'M8')).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
  });

  it('full siblings with complete five-generation pedigrees: two duplicates (Q-DESK-819 A)', async () => {
    expect(await counts('S9', 'M9')).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
  });

  it('unrelated parents have no duplicate', async () => {
    expect(await counts('U1', 'U2')).toEqual({ fragileDuplicates: 0, penaltyDuplicates: 0 });
  });
});

describe('foaling an inbred pair', () => {
  it('half-siblings: the Fragile roll runs at 5% (roll 0.04 gives Fragile)', async () => {
    await inFoal(h.M, h.S);
    const { foal: born, breedingAnalysis } = await foal(h.M, 0.04, 11);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
    // Neither parent shows Fragile, so it is born hidden.
    expect(born.epigeneticModifiers.hidden).toContain('fragile');
  }, 60_000);

  it('half-siblings: a roll of 0.05 gives no Fragile; every stat and conformation score loses 1%', async () => {
    await inFoal(h.M, h.S);
    const { foal: born } = await foal(h.M, 0.05, 12);
    const traits = born.epigeneticModifiers;
    expect([...traits.positive, ...traits.negative, ...traits.hidden, ...traits.dormant]).not.toContain('fragile');

    for (const stat of horseStatNames) {
      expect(born[stat]).toBe(99); // 100 less 1%
    }
    const baseline = baselineConformation(12);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 1));
    }
    const overall = Math.round(regions.reduce((sum, r) => sum + born.conformationScores[r], 0) / regions.length);
    expect(born.conformationScores.overallConformation).toBe(overall);
  }, 60_000);

  it('a duplicate only at generations 4-5: no Fragile roll, but the 1% penalty applies', async () => {
    await inFoal(h.M6, h.S6);
    const { foal: born, breedingAnalysis } = await foal(h.M6, 0, 13);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 0, penaltyDuplicates: 1 });
    expect(born.epigeneticModifiers.hidden).not.toContain('fragile');
    for (const stat of horseStatNames) {
      expect(born[stat]).toBe(99);
    }
    const baseline = baselineConformation(13);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 1));
    }
  }, 60_000);

  it('deep full siblings: Fragile at 10% (roll 0.09) and every stat and score loses 2%', async () => {
    await inFoal(h.M9, h.S9);
    const { foal: born, breedingAnalysis } = await foal(h.M9, 0.09, 15);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
    expect(born.epigeneticModifiers.hidden).toContain('fragile');
    for (const stat of horseStatNames) {
      expect(born[stat]).toBe(98); // 100 less 2%
    }
    const baseline = baselineConformation(15);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 2));
    }
  }, 60_000);

  it('deep half-siblings: a roll of 0.05 gives no Fragile; every stat loses 1%', async () => {
    await inFoal(h.M8, h.S8);
    const { foal: born, breedingAnalysis } = await foal(h.M8, 0.05, 16);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
    const traits = born.epigeneticModifiers;
    expect([...traits.positive, ...traits.negative, ...traits.hidden, ...traits.dormant]).not.toContain('fragile');
    for (const stat of horseStatNames) {
      expect(born[stat]).toBe(99);
    }
    const baseline = baselineConformation(16);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 1));
    }
  }, 60_000);

  it('realistic stats, half-siblings: 15 becomes 14, 25 becomes 24, 1 becomes 0, 0 stays 0 (Q-DESK-821 A)', async () => {
    await inFoal(h.ML1, h.SL1);
    const { foal: born, breedingAnalysis } = await foal(h.ML1, 0.99, 21);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 1, penaltyDuplicates: 1 });
    expectLowStats(born, 1);
    const baseline = baselineConformation(21);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 1));
    }
  }, 60_000);

  it('realistic stats, full siblings: two points off each stat above 0', async () => {
    await inFoal(h.ML2, h.SL2);
    const { foal: born, breedingAnalysis } = await foal(h.ML2, 0.99, 22);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
    expectLowStats(born, 2);
    const baseline = baselineConformation(22);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 2));
    }
  }, 60_000);

  it('realistic stats, a horse in three slots: two duplicates, two points off (Q-DESK-822 B)', async () => {
    await inFoal(h.ML3, h.SL3);
    const { foal: born, breedingAnalysis } = await foal(h.ML3, 0.99, 23);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 2, penaltyDuplicates: 2 });
    expectLowStats(born, 2);
  }, 60_000);

  it('realistic stats, a horse in four slots: three duplicates, three points off (Q-DESK-822 B)', async () => {
    await inFoal(h.ML4, h.SL4);
    const { foal: born, breedingAnalysis } = await foal(h.ML4, 0.99, 24);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 3, penaltyDuplicates: 3 });
    expectLowStats(born, 3);
    const baseline = baselineConformation(24);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(minusPercent(baseline[region], 3));
    }
  }, 60_000);

  it('unrelated parents: no penalty, no Fragile', async () => {
    await inFoal(h.U2, h.U1);
    const { foal: born, breedingAnalysis } = await foal(h.U2, 0, 14);
    expect(breedingAnalysis.inbreeding).toEqual({ fragileDuplicates: 0, penaltyDuplicates: 0 });
    expect(born.epigeneticModifiers.hidden).not.toContain('fragile');
    for (const stat of horseStatNames) {
      expect(born[stat]).toBe(100);
    }
    const baseline = baselineConformation(14);
    for (const region of regions) {
      expect(born.conformationScores[region]).toBe(baseline[region]);
    }
  }, 60_000);
});
