/**
 * appearancePatternExpressionModel.test.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.1-8.4, §19 "Major-pattern
 * variance and topology"): family-specific white-pattern expression vectors.
 * Pure; no database. Appearance only (q410).
 */

import { describe, it, expect } from '@jest/globals';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { knownCisHaplotypes, variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { whitePatternFamilyForVariant } from '../services/appearanceWhitePatternResolver.mjs';
import { newDevelopmentSeed } from '../services/appearanceMarkingGeometry.mjs';
import {
  patternCalibrationStatuses,
  patternExpressionFamilies,
  patternFamilyDefinitions,
} from '../services/appearancePatternExpressionPriors.mjs';
import { patternVariantPriors } from '../services/appearancePatternVariantPriors.mjs';
import {
  foundationPatternExpressionGenome,
  inheritedPatternExpressionGenome,
  matchKitCisHaplotypes,
  patternMolecularInput,
  patternVariantMeans,
  realizePatternExpression,
} from '../services/appearancePatternExpressionModel.mjs';

function seededUniform(start) {
  let state = start >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
}

const seeds = (count, start = 7) => {
  const rng = seededUniform(start);
  return Array.from({ length: count }, () => newDevelopmentSeed(rng));
};

function genomeWith({ copyA = [], copyB = [], unphased = [] }) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  const chr = id => {
    const chromosome = variantRegistry[id].chromosome;
    genome.chromosomes[chromosome] ??= {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    return genome.chromosomes[chromosome];
  };
  const phased = id => ({ variantId: id, phaseQuality: 'DIRECT', ...registryCallRepresentation(id) });
  copyA.forEach(id => chr(id).copies[0].phasedVariants.push(phased(id)));
  copyB.forEach(id => chr(id).copies[1].phasedVariants.push(phased(id)));
  for (const [id, dosage] of unphased) {
    const c = chr(id);
    c.phaseResolution = 'UNRESOLVED';
    c.unphasedCalls.push({ variantId: id, dosage, ...registryCallRepresentation(id) });
  }
  return genome;
}

const meansOf = spec => patternVariantMeans(patternMolecularInput(genomeWith(spec)));
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;

describe('family-specific expression vectors (spec §8.2)', () => {
  it('keeps seven separate families, each with its own axes; nothing collapses into one white amount', () => {
    expect([...patternExpressionFamilies].sort()).toEqual(
      ['classicRoan', 'edenWhite', 'frameOvero', 'kitWhite', 'leopardComplex', 'splash', 'tobiano'].sort(),
    );
    const axisSets = patternExpressionFamilies.map(family =>
      patternFamilyDefinitions[family].axes.map(a => a.axisId).join(','),
    );
    expect(new Set(axisSets).size).toBe(patternExpressionFamilies.length);
    const allAxes = patternExpressionFamilies.flatMap(f => patternFamilyDefinitions[f].axes.map(a => a.axisId));
    expect(allAxes).not.toContain('whitePatternExtent');
    expect(allAxes.some(id => /season/i.test(id))).toBe(false);
    expect(allAxes.some(id => /hearing|deaf|health|risk/i.test(id))).toBe(false);
    expect(patternFamilyDefinitions.tobiano.axes.map(a => a.axisId)).toEqual(
      expect.arrayContaining(['totalWhiteLiability', 'dorsalCrossingSpan', 'headPigmentRetention', 'distalLegWhite']),
    );
    expect(patternFamilyDefinitions.frameOvero.axes.map(a => a.axisId)).toEqual(
      expect.arrayContaining(['lateralBodyExtent', 'dorsalAvoidanceStrength', 'legPigmentRetention']),
    );
  });

  it('carries calibration status and evidence on every axis; unknown variance stays absent', () => {
    for (const family of patternExpressionFamilies) {
      const definition = patternFamilyDefinitions[family];
      expect(typeof definition.topologyEvidence.note).toBe('string');
      expect(patternCalibrationStatuses).toContain(definition.topologyEvidence.calibrationStatus);
      for (const axis of definition.axes) {
        expect(patternCalibrationStatuses).toContain(axis.calibrationStatus);
        expect(typeof axis.inheritanceEvidence).toBe('string');
        expect(typeof axis.phenotypeChannel).toBe('string');
        // No published heritability exists for these axes: never invented.
        expect(axis.additiveVariance).toBeNull();
        expect(axis.residualVariance).toBeNull();
        expect(axis.calibrationStatus).toBe('gameplayApproximation');
        expect(axis.gameplayAdditiveVariance).toBeGreaterThanOrEqual(0);
        expect(axis.gameplayResidualSd).toBeGreaterThan(0);
      }
    }
  });

  it('gives every white-pattern variant in the registry a prior in its own family', () => {
    const expected = Object.keys(variantRegistry).filter(id => {
      const family = whitePatternFamilyForVariant(id);
      return family !== null && family !== 'brindle';
    });
    for (const id of expected) {
      expect(patternVariantPriors[id]).toBeDefined();
      expect(patternCalibrationStatuses).toContain(patternVariantPriors[id].calibrationStatus);
      expect(typeof patternVariantPriors[id].basis).toBe('string');
    }
    expect(Object.keys(patternVariantPriors).sort()).toEqual(expected.sort());
  });

  it('keeps SW1-SW10, EDXW1-3, SB1, W20 and the other W variants on their own distributions', () => {
    const vector = id => JSON.stringify(patternVariantPriors[id].meanShift);
    const splash = [
      'MITF_SW1',
      'PAX3_SW2',
      'MITF_SW3',
      'PAX3_SW4',
      'MITF_SW5',
      'MITF_SW6',
      'MITF_SW7',
      'MITF_SW8',
      'MITF_SW9',
      'PAX3_SW10',
    ];
    expect(new Set(splash.map(vector)).size).toBe(splash.length);
    const eden = ['HPS5_EDXW1', 'HPS5_EDXW2', 'HPS5_EDXW3'];
    expect(new Set(eden.map(vector)).size).toBe(3);
    expect(new Set(['KIT_SB1', 'KIT_W20', 'KIT_W1', 'KIT_W5', 'KIT_W39'].map(vector)).size).toBe(5);
    expect(patternVariantPriors.KIT_W20.role).toBe('enhancer');
  });
});

describe('variant means, KIT phase and W20 (spec §8.3 steps 1-3)', () => {
  it('a W20-only horse is never pushed toward near-white', () => {
    const w20 = meansOf({ copyA: ['KIT_W20'] }).byFamily.kitWhite;
    const w20Homozygous = meansOf({ copyA: ['KIT_W20'], copyB: ['KIT_W20'] }).byFamily.kitWhite;
    const w1 = meansOf({ copyA: ['KIT_W1'] }).byFamily.kitWhite;
    expect(w20.meanShift.nearWhiteLiability).toBeLessThan(-2);
    expect(w20Homozygous.meanShift.nearWhiteLiability).toBeLessThan(-2);
    expect(w1.meanShift.nearWhiteLiability).toBeGreaterThan(1);
  });

  it('W20 in trans enhances its partner without being summed as white points', () => {
    const w5 = meansOf({ copyA: ['KIT_W5'] }).byFamily.kitWhite;
    const w20 = meansOf({ copyA: ['KIT_W20'] }).byFamily.kitWhite;
    const trans = meansOf({ copyA: ['KIT_W20'], copyB: ['KIT_W5'] }).byFamily.kitWhite;
    expect(trans.interactions.map(i => i.ruleId)).toContain('w20Enhancer');
    expect(trans.meanShift.facialWhite).toBeGreaterThan(w5.meanShift.facialWhite);
    expect(trans.meanShift.facialWhite).toBeLessThan(w5.meanShift.facialWhite + w20.meanShift.facialWhite);
  });

  it('phase changes the joint distribution: W20+W22 in cis differs from W20/W22 in trans', () => {
    const cis = meansOf({ copyA: ['KIT_W20', 'KIT_W22'] }).byFamily.kitWhite;
    const trans = meansOf({ copyA: ['KIT_W20'], copyB: ['KIT_W22'] }).byFamily.kitWhite;
    expect(cis.units.map(u => u.unitId)).toEqual(['KIT_W20_W22']);
    expect(cis.interactions.map(i => i.ruleId)).toContain('kitCisHaplotype');
    expect(trans.interactions.map(i => i.ruleId)).toContain('w20Enhancer');
    expect(JSON.stringify(cis.meanShift)).not.toBe(JSON.stringify(trans.meanShift));
  });

  it('W32+W35 and W35+W37 cis haplotypes use their own compound priors', () => {
    const w32w35 = meansOf({ copyA: ['KIT_W32', 'KIT_W35'] }).byFamily.kitWhite;
    const w35w37 = meansOf({ copyA: ['KIT_W35', 'KIT_W37'] }).byFamily.kitWhite;
    expect(w32w35.units.map(u => u.unitId)).toEqual(['KIT_W32_W35']);
    expect(w35w37.units.map(u => u.unitId)).toEqual(['KIT_W35_W37']);
    expect(w35w37.meanShift.nearWhiteLiability).toBeGreaterThan(w32w35.meanShift.nearWhiteLiability);
  });

  it('a phased W32+W35+W37 copy takes the W35+W37 compound prior, not W32+W35 plus loose W37', () => {
    const triple = meansOf({ copyA: ['KIT_W32', 'KIT_W35', 'KIT_W37'] }).byFamily.kitWhite;
    const w35w37 = meansOf({ copyA: ['KIT_W35', 'KIT_W37'] }).byFamily.kitWhite;
    const w32w35 = meansOf({ copyA: ['KIT_W32', 'KIT_W35'] }).byFamily.kitWhite;
    expect(triple.units.map(u => `${u.kind}:${u.unitId}`).sort()).toEqual(['haplotype:KIT_W35_W37', 'variant:KIT_W32']);
    expect(triple.meanShift.nearWhiteLiability).toBeGreaterThan(w32w35.meanShift.nearWhiteLiability);
    expect(triple.meanShift.nearWhiteLiability).toBeGreaterThanOrEqual(w35w37.meanShift.nearWhiteLiability);
    expect(triple.meanShift.facialWhite).toBeGreaterThanOrEqual(w35w37.meanShift.facialWhite);
    expect(triple.meanShift.bellySpotting).toBeGreaterThanOrEqual(w35w37.meanShift.bellySpotting);
  });

  it('W32/W35/W37 split across copies keeps each cis haplotype to its own copy', () => {
    // W35+W37 on one copy, W32 alone on the other: the compound plus loose W32.
    const compoundAndW32 = meansOf({ copyA: ['KIT_W35', 'KIT_W37'], copyB: ['KIT_W32'] }).byFamily.kitWhite;
    expect(compoundAndW32.units.map(u => u.unitId)).toEqual(['KIT_W32', 'KIT_W35_W37']);
    // W32+W35 on one copy, W37 alone on the other: W37 is not in cis with W35 there.
    const w32w35AndW37 = meansOf({ copyA: ['KIT_W32', 'KIT_W35'], copyB: ['KIT_W37'] }).byFamily.kitWhite;
    expect(w32w35AndW37.units.map(u => u.unitId)).toEqual(['KIT_W32_W35', 'KIT_W37']);
    // Triple on one copy, W32+W35 on the other: one of each cis haplotype and one loose W32.
    const tripleAndW32W35 = meansOf({
      copyA: ['KIT_W32', 'KIT_W35', 'KIT_W37'],
      copyB: ['KIT_W32', 'KIT_W35'],
    }).byFamily.kitWhite;
    expect(tripleAndW32W35.units.map(u => `${u.unitId}x${u.copies}`)).toEqual([
      'KIT_W32x1',
      'KIT_W32_W35x1',
      'KIT_W35_W37x1',
    ]);
  });

  it('unphased W32, W35 and W37 never assert a cis haplotype', () => {
    const kit = meansOf({
      unphased: [
        ['KIT_W32', 1],
        ['KIT_W35', 1],
        ['KIT_W37', 1],
      ],
    }).byFamily.kitWhite;
    expect(kit.units.map(u => u.unitId)).toEqual(['KIT_W32', 'KIT_W35', 'KIT_W37']);
    expect(kit.interactions.map(i => i.ruleId)).not.toContain('kitCisHaplotype');
  });

  it('cis haplotype matching does not depend on the order of the haplotype table', () => {
    const entries = Object.entries(knownCisHaplotypes);
    const copy = ['KIT_W32', 'KIT_W35', 'KIT_W37'];
    const claimed = table => matchKitCisHaplotypes(copy, table).haplotypeIds;
    const forward = claimed(Object.fromEntries(entries));
    const reversed = claimed(Object.fromEntries([...entries].reverse()));
    expect(forward).toEqual(['KIT_W35_W37']);
    expect(reversed).toEqual(forward);
    expect(matchKitCisHaplotypes(copy, Object.fromEntries(entries)).remaining).toEqual(['KIT_W32']);
    // W32+W35 alone still resolves to its own haplotype in either order.
    for (const table of [entries, [...entries].reverse()]) {
      expect(matchKitCisHaplotypes(['KIT_W32', 'KIT_W35'], Object.fromEntries(table)).haplotypeIds).toEqual([
        'KIT_W32_W35',
      ]);
    }
  });

  it('unphased KIT co-occurrence never asserts a cis haplotype', () => {
    const molecular = patternMolecularInput(
      genomeWith({
        unphased: [
          ['KIT_W20', 1],
          ['KIT_W22', 1],
        ],
      }),
    );
    expect(molecular.kitPhase).toBe('unresolved');
    const kit = patternVariantMeans(molecular).byFamily.kitWhite;
    expect(kit.units.map(u => u.unitId).sort()).toEqual(['KIT_W20', 'KIT_W22']);
    expect(kit.interactions.map(i => i.ruleId)).toContain('kitPhaseUnresolved');
    expect(kit.interactions.map(i => i.ruleId)).not.toContain('kitCisHaplotype');
  });

  it('LP/LP lowers spot density; PATN1 shifts LP extent and is cryptic without LP', () => {
    const lp = meansOf({ copyA: ['TRPM1_LP'] }).byFamily.leopardComplex;
    const lpLp = meansOf({ copyA: ['TRPM1_LP'], copyB: ['TRPM1_LP'] }).byFamily.leopardComplex;
    const lpPatn1 = meansOf({ copyA: ['TRPM1_LP'], unphased: [['RFWD3_PATN1', 1]] }).byFamily.leopardComplex;
    expect(lpLp.meanShift.spotDensity).toBeLessThan(lp.meanShift.spotDensity);
    expect(lpPatn1.meanShift.whiteExtent).toBeGreaterThan(lp.meanShift.whiteExtent);
    expect(meansOf({ unphased: [['RFWD3_PATN1', 1]] }).byFamily.leopardComplex).toBeUndefined();
  });

  // Equoria-yew2m (rule B5 of the approved LP dosage plan): the game counts one and two copies of PATN1 the same.
  it('a second PATN1 copy adds no white, on one copy of LP or two', () => {
    for (const lp of [{ copyA: ['TRPM1_LP'] }, { copyA: ['TRPM1_LP'], copyB: ['TRPM1_LP'] }]) {
      const [one, two] = [1, 2].map(
        dosage => meansOf({ ...lp, unphased: [['RFWD3_PATN1', dosage]] }).byFamily.leopardComplex,
      );
      const none = meansOf(lp).byFamily.leopardComplex;
      expect(one.meanShift.whiteExtent).toBeGreaterThan(none.meanShift.whiteExtent);
      expect(two.meanShift).toEqual(one.meanShift);
    }
  });

  it('carried families stay separate when a horse carries several', () => {
    const means = meansOf({
      copyA: ['KIT_TO'],
      unphased: [
        ['EDNRB_O', 1],
        ['MITF_SW1', 1],
      ],
    });
    expect(Object.keys(means.byFamily).sort()).toEqual(['frameOvero', 'splash', 'tobiano']);
  });
});

describe('inheritance and development (spec §8.4)', () => {
  it('reads only the parents’ breeding values: masks, residuals and seeds never enter a gamete', () => {
    const sire = foundationPatternExpressionGenome(seededUniform(1));
    const dam = foundationPatternExpressionGenome(seededUniform(2));
    const guard = genome =>
      new Proxy(genome, {
        get(target, key) {
          if (key !== 'byFamily' && key !== 'modelVersion') {
            throw new Error(`read ${String(key)}`);
          }
          return target[key];
        },
      });
    const plain = inheritedPatternExpressionGenome(sire, dam, seededUniform(3));
    const withPhenotype = inheritedPatternExpressionGenome(
      guard({ ...sire, masks: { tobiano: 'x' }, residuals: {}, seed: 'a'.repeat(32) }),
      guard({ ...dam, masks: { splash: 'y' } }),
      seededUniform(3),
    );
    expect(withPhenotype).toEqual(plain);
    expect(Object.keys(plain).sort()).toEqual(['byFamily', 'modelVersion']);
  });

  it('high-expression lines shift offspring without copying them, and regress toward the mean', () => {
    const high = foundationPatternExpressionGenome(seededUniform(4));
    high.byFamily.tobiano.totalWhiteLiability = 2;
    const offspring = Array.from(
      { length: 400 },
      (_, i) =>
        inheritedPatternExpressionGenome(high, high, seededUniform(100 + i)).byFamily.tobiano.totalWhiteLiability,
    );
    expect(mean(offspring)).toBeGreaterThan(1.5);
    expect(new Set(offspring.map(v => v.toFixed(3))).size).toBeGreaterThan(300);
    const founders = Array.from(
      { length: 400 },
      (_, i) => foundationPatternExpressionGenome(seededUniform(900 + i)).byFamily.tobiano.totalWhiteLiability,
    );
    expect(Math.abs(mean(founders))).toBeLessThan(0.1);
    // An axis without selectable additive variance stays at the population mean.
    expect(
      new Set(
        offspring.map(
          (_, i) => inheritedPatternExpressionGenome(high, high, seededUniform(100 + i)).byFamily.tobiano.asymmetry,
        ),
      ).size,
    ).toBe(1);
  });

  it('identical genotypes and breeding values develop differently by seed, and permanently per seed', () => {
    const molecular = patternMolecularInput(genomeWith({ copyA: ['KIT_TO'] }));
    const expressionGenome = foundationPatternExpressionGenome(seededUniform(5));
    const [seedA, seedB] = seeds(2);
    const a = realizePatternExpression({ molecular, expressionGenome, seed: seedA });
    const again = realizePatternExpression({ molecular, expressionGenome, seed: seedA });
    const b = realizePatternExpression({ molecular, expressionGenome, seed: seedB });
    expect(again).toEqual(a);
    expect(a.byFamily.tobiano.axes).not.toEqual(b.byFamily.tobiano.axes);
    expect(a.byFamily.frameOvero.present).toBe(false);
    expect(Object.keys(a.byFamily).sort()).toEqual([...patternExpressionFamilies].sort());
  });
});
