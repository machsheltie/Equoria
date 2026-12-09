/**
 * Equoria-8xxnf.9 (master spec §§5.1-6.3, §19 quantitative inheritance): the
 * arithmetic of the hidden pigment axes. Pure, no database. Every random
 * source is seeded, so each assertion is exact or a bound a fixed sequence
 * always meets.
 */

import { describe, it, expect } from '@jest/globals';
import {
  choleskyLower,
  drawFoundationPigment,
  drawInheritedPigment,
  gulastraPlumeScore,
  genotypeConditionedPigmentShift,
  mendelianSamplingScale,
  pedigreeInbreeding,
  pigmentAdditiveCovariance,
  pigmentGenotypeConditionedPriors,
  pigmentObservations,
  pigmentObservationTraits,
  pigmentPriorMeans,
  pigmentScore,
  pigmentScorePerLatent,
  pigmentSiblingScoreSd,
  pigmentTraitDefinitions,
  pigmentTraits,
  rabicanoPriorMean,
  realizedPigmentScores,
  seededPigmentRandom,
  standardNormalCdf,
} from '../services/appearancePigmentModel.mjs';

const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;
const variance = list => {
  const mean = average(list);
  return average(list.map(x => (x - mean) ** 2));
};
const correlation = (xs, ys) => {
  const mx = average(xs);
  const my = average(ys);
  const cov = average(xs.map((x, i) => (x - mx) * (ys[i] - my)));
  return cov / Math.sqrt(variance(xs) * variance(ys));
};
const neutral = pigmentPriorMeans().means;
const uniformValues = value => Object.fromEntries(pigmentTraits.map(trait => [trait, value]));

describe('the pigment trait registry (spec §5.1, §5.2)', () => {
  it('holds exactly the seven inherited axes, each with evidence, strength and a heritability in (0, 1)', () => {
    expect(pigmentTraits).toEqual([
      'pheomelaninDepth',
      'pheomelaninHue',
      'eumelaninDepth',
      'pigmentSaturation',
      'maneTailContrast',
      'sunFadeLiability',
      'rabicanoLiability',
    ]);
    for (const entry of pigmentTraitDefinitions) {
      expect(entry.heritability).toBeGreaterThan(0);
      expect(entry.heritability).toBeLessThan(1);
      expect(entry.inheritanceEvidence).toMatch(/^[a-z][A-Za-z]+$/);
      expect(entry.strength).toMatch(/^[a-z][A-Za-z]+$/);
    }
  });

  it('suspected-heritable axes get a low strength; sun fade is the weakest', () => {
    const byTrait = Object.fromEntries(pigmentTraitDefinitions.map(entry => [entry.trait, entry]));
    for (const entry of pigmentTraitDefinitions.filter(e => e.inheritanceEvidence === 'suspectedHeritable')) {
      expect(entry.heritability).toBeLessThanOrEqual(0.25);
    }
    expect(byTrait.sunFadeLiability.heritability).toBe(Math.min(...pigmentTraitDefinitions.map(e => e.heritability)));
  });

  it('countershading, frosty roan and Gulastra plume are observation-only and never inherited', () => {
    for (const entry of pigmentObservationTraits) {
      expect(entry.transmissible).toBe(false);
      expect(pigmentTraits).not.toContain(entry.trait);
    }
    expect(pigmentObservationTraits.find(e => e.trait === 'gulastraPlume')).toMatchObject({
      expressedThrough: 'maneTailContrast',
      enabledByDefault: false,
    });
  });

  it('has no SALL1 intensity alleles or I1-I4 loci: SALL1 is only an uncalibrated candidate effect', () => {
    const serialized = JSON.stringify({ pigmentTraitDefinitions, pigmentObservationTraits });
    expect(serialized).not.toMatch(/SALL1|\bI[1-4]\b/);
    const sall1 = pigmentGenotypeConditionedPriors.filter(prior => /sall1/i.test(prior.id));
    expect(sall1).toHaveLength(1);
    expect(sall1[0].meanShift).toBeUndefined();
    expect(sall1[0].enabledByDefault).toBe(false);
  });

  it('the additive covariance is positive definite and its Cholesky factor reproduces it', () => {
    const cov = pigmentAdditiveCovariance();
    const lower = choleskyLower(cov);
    for (let i = 0; i < cov.length; i++) {
      for (let j = 0; j < cov.length; j++) {
        const product = lower[i].reduce((sum, value, k) => sum + value * lower[j][k], 0);
        expect(product).toBeCloseTo(cov[i][j], 10);
      }
    }
    expect(() =>
      choleskyLower([
        [1, 2],
        [2, 1],
      ]),
    ).toThrow('pigmentCovarianceNotPositiveDefinite');
  });
});

describe('the latent scale', () => {
  it.each([
    [0, 0.5],
    [1.959963985, 0.975],
    [-1, 0.158655254],
    [3, 0.998650102],
  ])('Φ(%d) = %d', (z, p) => {
    expect(standardNormalCdf(z)).toBeCloseTo(p, 6);
  });

  it('maps a latent value onto 0-1000 monotonically, 0 to 500, on every axis', () => {
    for (const trait of pigmentTraits) {
      expect(pigmentScore(0, trait)).toBe(500);
      expect(pigmentScore(-20, trait)).toBe(0);
      expect(pigmentScore(20, trait)).toBe(1000);
      expect(pigmentScore(Number.NaN, trait)).toBeNull();
      let previous = -1;
      for (let z = -4; z <= 4; z += 0.05) {
        expect(pigmentScore(z, trait)).toBeGreaterThanOrEqual(previous);
        previous = pigmentScore(z, trait);
      }
    }
    expect(pigmentScore(0, 'notAnAxis')).toBeNull();
  });

  it('q439: one full-sibling latent SD is 100 points on every axis', () => {
    for (const entry of pigmentTraitDefinitions) {
      const siblingLatentSd = Math.sqrt(0.5 * entry.heritability + (1 - entry.heritability));
      expect(pigmentSiblingScoreSd).toBe(100);
      expect(pigmentScorePerLatent(entry.trait) * siblingLatentSd).toBeCloseTo(100, 10);
      expect(pigmentScore(siblingLatentSd, entry.trait)).toBe(600);
      expect(pigmentScore(-siblingLatentSd, entry.trait)).toBe(400);
    }
  });
});

describe('foundation horses (spec §6.1)', () => {
  const rng = seededPigmentRandom('founders', 'test');
  const founders = Array.from({ length: 4000 }, () => drawFoundationPigment(neutral, rng));

  it('a neutral founder population centres on 500 with the q439 spread (100 / full-sibling latent SD)', () => {
    for (const entry of pigmentTraitDefinitions.filter(e => e.trait !== 'rabicanoLiability')) {
      const scores = founders.map(f => realizedPigmentScores(f)[entry.trait]);
      const expectedSd = 100 / Math.sqrt(1 - entry.heritability / 2);
      expect(Math.abs(average(scores) - 500)).toBeLessThan(8);
      expect(Math.abs(Math.sqrt(variance(scores)) - expectedSd)).toBeLessThan(5);
    }
    // Shades near the average are common; the extremes exist but are bred for.
    const depths = founders.map(f => realizedPigmentScores(f).pheomelaninDepth);
    const standard = depths.filter(d => d >= 400 && d <= 599).length / depths.length;
    expect(standard).toBeGreaterThan(0.5);
    expect(depths.some(d => d >= 750)).toBe(true);
    expect(depths.some(d => d <= 199)).toBe(true);
  });

  it('splits phenotype variance into heritability and a separate residual', () => {
    for (const entry of pigmentTraitDefinitions.filter(e => e.trait !== 'rabicanoLiability')) {
      const bvs = founders.map(f => f.breedingValues[entry.trait]);
      const residuals = founders.map(f => f.residuals[entry.trait]);
      expect(Math.abs(variance(bvs) - entry.heritability)).toBeLessThan(0.05);
      expect(Math.abs(variance(residuals) - (1 - entry.heritability))).toBeLessThan(0.06);
      expect(Math.abs(correlation(bvs, residuals))).toBeLessThan(0.05);
    }
  });

  it('correlated axes stay correlated; red and black pigment stay separable', () => {
    const of = trait => founders.map(f => f.breedingValues[trait]);
    expect(correlation(of('pheomelaninDepth'), of('pheomelaninHue'))).toBeGreaterThan(0.3);
    expect(correlation(of('eumelaninDepth'), of('sunFadeLiability'))).toBeLessThan(-0.2);
    const redBlack = correlation(of('pheomelaninDepth'), of('eumelaninDepth'));
    expect(redBlack).toBeGreaterThan(0.1);
    expect(redBlack).toBeLessThan(0.3);
    expect(Math.abs(correlation(of('rabicanoLiability'), of('pheomelaninDepth')))).toBeLessThan(0.05);
  });

  it('rabicano founders express at the breed prevalence; an invalid prevalence uses the population default', () => {
    for (const prevalence of [0.04, 0.18]) {
      const { means, sources } = pigmentPriorMeans({ rabicanoPrevalence: prevalence });
      expect(sources.rabicanoLiability).toBe('breedPrevalence');
      const r = seededPigmentRandom(`rabicano${prevalence}`, 'test');
      const expressed = Array.from({ length: 6000 }, () => drawFoundationPigment(means, r)).filter(
        f => realizedPigmentScores(f).rabicanoLiability >= 500,
      ).length;
      expect(Math.abs(expressed / 6000 - prevalence)).toBeLessThan(0.015);
    }
    for (const bad of [undefined, null, -0.1, 1.5, '0.05', Number.NaN]) {
      expect(rabicanoPriorMean(bad)).toBeNull();
      expect(pigmentPriorMeans({ rabicanoPrevalence: bad }).sources.rabicanoLiability).toBe('populationDefault');
    }
    expect(pigmentPriorMeans().sources.pheomelaninDepth).toBe('populationDefault');
  });
});

describe('inheritance (spec §6.1, §19 quantitative acceptance)', () => {
  const foals = (sire, dam, label, count = 3000, relatedness = {}) => {
    const rng = seededPigmentRandom(label, 'test');
    return Array.from({ length: count }, () => drawInheritedPigment(sire, dam, rng, relatedness));
  };

  it('two dark chestnuts usually, but not invariably, have darker-than-average foals', () => {
    // Typical Dark Chestnut-named founders (realized depth 750-899) with the
    // breeding values they really carry, not a hand-picked extreme value.
    const r = seededPigmentRandom('darkNamedFounders', 'test');
    const darkNamed = [];
    while (darkNamed.length < 60) {
      const founder = drawFoundationPigment(neutral, r);
      const depth = realizedPigmentScores(founder).pheomelaninDepth;
      if (depth >= 750 && depth <= 899) {
        darkNamed.push(founder.breedingValues);
      }
    }
    const depths = [];
    for (let i = 0; i < darkNamed.length; i += 2) {
      depths.push(
        ...foals(darkNamed[i], darkNamed[i + 1], `darkPair${i}`, 100).map(
          f => realizedPigmentScores(f).pheomelaninDepth,
        ),
      );
    }
    const aboveAverage = depths.filter(d => d > 500).length / depths.length;
    expect(average(depths)).toBeGreaterThan(650);
    expect(aboveAverage).toBeGreaterThan(0.75);
    expect(aboveAverage).toBeLessThan(1);
    expect(depths.some(d => d < 400)).toBe(true);
  });

  it('a light pair can have a darker foal through Mendelian sampling and the residual', () => {
    const light = { ...uniformValues(0), pheomelaninDepth: -1 };
    const depths = foals(light, light, 'lightPair').map(f => realizedPigmentScores(f).pheomelaninDepth);
    expect(average(depths)).toBeLessThan(400);
    expect(depths.some(d => d > 700)).toBe(true);
  });

  it('full siblings resemble their parents but are not clones', () => {
    const sire = { ...uniformValues(0.3), eumelaninDepth: -0.8 };
    const dam = { ...uniformValues(-0.1), pheomelaninHue: 0.9 };
    const siblings = foals(sire, dam, 'siblings', 400);
    const keys = new Set(siblings.map(s => JSON.stringify(s.breedingValues)));
    expect(keys.size).toBe(siblings.length);
    for (const trait of pigmentTraits) {
      const centre = (sire[trait] + dam[trait]) / 2;
      expect(Math.abs(average(siblings.map(s => s.breedingValues[trait])) - centre)).toBeLessThan(0.06);
    }
  });

  it('Mendelian sampling variance is half the additive variance, reduced by parental inbreeding', () => {
    const outbred = foals(uniformValues(0), uniformValues(0), 'outbred', 6000);
    const inbred = foals(uniformValues(0), uniformValues(0), 'inbred', 6000, {
      sireInbreeding: 0.25,
      damInbreeding: 0.25,
    });
    for (const entry of pigmentTraitDefinitions) {
      const outbredVar = variance(outbred.map(f => f.breedingValues[entry.trait]));
      const inbredVar = variance(inbred.map(f => f.breedingValues[entry.trait]));
      expect(Math.abs(outbredVar - 0.5 * entry.heritability)).toBeLessThan(0.025);
      expect(Math.abs(inbredVar - 0.375 * entry.heritability)).toBeLessThan(0.02);
    }
    expect(mendelianSamplingScale()).toBeCloseTo(Math.SQRT1_2, 12);
    expect(mendelianSamplingScale(1, 1)).toBe(0);
    expect(mendelianSamplingScale(Number.NaN, 7)).toBeCloseTo(0.5, 12);
  });

  it('red and black axes are inherited separately', () => {
    const redNotBlack = { ...uniformValues(0), pheomelaninDepth: 1.5, eumelaninDepth: -1.5 };
    const offspring = foals(redNotBlack, redNotBlack, 'redBlack', 1000);
    expect(average(offspring.map(f => f.breedingValues.pheomelaninDepth))).toBeGreaterThan(1.3);
    expect(average(offspring.map(f => f.breedingValues.eumelaninDepth))).toBeLessThan(-1.3);
  });

  it('only breeding values are inherited: a parent’s residual or current look never reaches the foal', () => {
    const values = { ...uniformValues(0.2), sunFadeLiability: 1.1 };
    const plain = { breedingValues: values, residuals: uniformValues(0) };
    const faded = { breedingValues: values, residuals: { ...uniformValues(-2.5), sunFadeLiability: 3 } };
    expect(realizedPigmentScores(faded)).not.toEqual(realizedPigmentScores(plain));
    const fromPlain = drawInheritedPigment(
      plain.breedingValues,
      plain.breedingValues,
      seededPigmentRandom('x', 'same'),
    );
    const fromFaded = drawInheritedPigment(
      faded.breedingValues,
      faded.breedingValues,
      seededPigmentRandom('x', 'same'),
    );
    expect(fromFaded).toEqual(fromPlain);
  });
});

describe('pedigree inbreeding (relatedness-adjusted sampling)', () => {
  const graphOf = entries => new Map(entries.map(([id, sireId, damId]) => [id, { id, sireId, damId }]));

  it.each([
    [
      'unrelated parents',
      [
        [1, null, null],
        [2, null, null],
        [3, 1, 2],
      ],
      3,
      0,
    ],
    [
      'full siblings',
      [
        [1, null, null],
        [2, null, null],
        [3, 1, 2],
        [4, 1, 2],
        [5, 3, 4],
      ],
      5,
      0.25,
    ],
    [
      'half siblings',
      [
        [1, null, null],
        [2, null, null],
        [6, null, null],
        [3, 1, 2],
        [4, 1, 6],
        [5, 3, 4],
      ],
      5,
      0.125,
    ],
    [
      'parent and offspring',
      [
        [1, null, null],
        [2, null, null],
        [3, 1, 2],
        [4, 1, 3],
      ],
      4,
      0.25,
    ],
    [
      'an ancestor outside the fetched graph',
      [
        [3, 1, 2],
        [4, 1, 2],
        [5, 3, 4],
      ],
      5,
      0.25,
    ],
    ['a founder', [[1, null, null]], 1, 0],
  ])('%s', (_label, entries, horseId, expected) => {
    expect(pedigreeInbreeding(graphOf(entries), horseId)).toBeCloseTo(expected, 12);
  });

  it('a missing graph or horse gives 0', () => {
    expect(pedigreeInbreeding(null, 1)).toBe(0);
    expect(pedigreeInbreeding(new Map(), 1)).toBe(0);
  });
});

describe('genotype-conditioned priors contribute zero until calibrated and enabled (spec §6.2.1, §19)', () => {
  it('A/A and A/a get no shift: every shipped prior is uncalibrated and disabled', () => {
    for (const prior of pigmentGenotypeConditionedPriors) {
      expect(prior.meanShift).toBeUndefined();
      expect(prior.enabledByDefault).toBe(false);
    }
    for (const agouti of ['A/A', 'A/a']) {
      expect(
        genotypeConditionedPigmentShift({
          trait: 'bayBlackDistribution',
          genotypeFacts: { agouti },
          population: 'Thoroughbred',
          enabledPriorIds: pigmentGenotypeConditionedPriors.map(prior => prior.id),
        }),
      ).toEqual({ meanShift: 0, uncertaintySd: 0, appliedPriorIds: [] });
    }
  });

  it('a calibrated population-scoped prior applies only when enabled, in its population, for its genotype', () => {
    const calibrated = {
      id: 'testCalibrated',
      trait: 'pheomelaninDepth',
      genotypePredicate: { extension: 'E/e' },
      populationScope: ['Haflinger'],
      meanShift: 0.3,
      uncertaintySd: 0.2,
      enabledByDefault: false,
    };
    const ask = overrides =>
      genotypeConditionedPigmentShift({
        trait: 'pheomelaninDepth',
        genotypeFacts: { extension: 'E/e' },
        population: 'Haflinger',
        priors: [calibrated],
        enabledPriorIds: ['testCalibrated'],
        ...overrides,
      });
    expect(ask()).toEqual({ meanShift: 0.3, uncertaintySd: 0.2, appliedPriorIds: ['testCalibrated'] });
    expect(ask({ enabledPriorIds: [] }).meanShift).toBe(0);
    expect(ask({ population: 'Thoroughbred' }).meanShift).toBe(0);
    expect(ask({ genotypeFacts: { extension: 'E/E' } }).meanShift).toBe(0);
    expect(ask({ trait: 'eumelaninDepth' }).meanShift).toBe(0);
  });

  it('a shift moves the realized phenotype, never the stored breeding value', () => {
    const pigment = { breedingValues: uniformValues(0), residuals: uniformValues(0) };
    // One latent unit on red-pigment depth (h² 0.8) is 100 / sqrt(0.6) = 129.1 points.
    expect(realizedPigmentScores(pigment, { pheomelaninDepth: 1 }).pheomelaninDepth).toBe(629);
    expect(pigment.breedingValues.pheomelaninDepth).toBe(0);
  });
});

describe('pigment observations', () => {
  const scores = { ...uniformValues(500), sunFadeLiability: 300, rabicanoLiability: 700, maneTailContrast: 950 };

  it('rabicano shows unless masked by dominant white or gray; sun fade follows its liability', () => {
    expect(pigmentObservations(scores, { baseFamily: 'bay' })).toEqual({
      sunFaded: false,
      rabicano: true,
      gulastraPlume: null,
    });
    expect(pigmentObservations(scores, { isGrey: true }).rabicano).toBe(false);
    expect(pigmentObservations(scores, { isWhite: true }).rabicano).toBe(false);
    expect(pigmentObservations({ ...scores, sunFadeLiability: 500 }).sunFaded).toBe(true);
    expect(pigmentObservations(null)).toBeNull();
  });

  it('Gulastra plume is off by default and, when enabled, shows only on red or bay coats through contrast', () => {
    expect(pigmentObservations(scores, { baseFamily: 'bay', gulastraPlumeEnabled: true }).gulastraPlume).toBe(true);
    expect(pigmentObservations(scores, { baseFamily: 'black', gulastraPlumeEnabled: true }).gulastraPlume).toBe(false);
    expect(
      pigmentObservations({ ...scores, maneTailContrast: 600 }, { baseFamily: 'red', gulastraPlumeEnabled: true })
        .gulastraPlume,
    ).toBe(false);
  });

  // Equoria-8xxnf.24 derivation of gulastraPlumeScore. A neutral founder's
  // mane-tail contrast phenotype is N(0, 1) (breeding value h2 = 0.3 plus
  // residual 1 - h2), so the top 10% starts at latent 1.2816 (90th normal
  // percentile) = 500 + 1.2816 x 108.465 = 639.0 on the q439 naming scale.
  // The old 900 was that quantile under the first model's 1000 x normal-CDF
  // mapping. Measured on this code's founders (seededPigmentRandom(1..20000,
  // 'plumeCalibration')): 90th percentile 637, 9.84% at or above 639.
  it('an enabled plume shows on about the top 10% of founders on the q439 scale (Equoria-8xxnf.24)', () => {
    const founders = 20000;
    let shown = 0;
    for (let horseId = 1; horseId <= founders; horseId++) {
      const founder = drawFoundationPigment(neutral, seededPigmentRandom(horseId, 'plumeCalibration'));
      const observed = pigmentObservations(realizedPigmentScores(founder), {
        baseFamily: 'bay',
        gulastraPlumeEnabled: true,
      });
      shown += observed.gulastraPlume ? 1 : 0;
    }
    // 10% +/- 1 point; the sample is fixed, so this is exact, not flaky. The
    // old threshold (900) shows on 0.015% of these founders.
    expect(shown / founders).toBeGreaterThan(0.09);
    expect(shown / founders).toBeLessThan(0.11);
  });

  it('the plume threshold is the 90th percentile of a neutral founder on the q439 scale, and plume stays off by default', () => {
    const ninetiethPercentileLatent = 1.2815515655446004;
    const analytic = 500 + pigmentScorePerLatent('maneTailContrast') * ninetiethPercentileLatent;
    expect(Math.abs(gulastraPlumeScore - analytic)).toBeLessThan(1);
    expect(pigmentObservations(uniformValues(1000), { baseFamily: 'bay' }).gulastraPlume).toBeNull();
    expect(pigmentObservationTraits.find(e => e.trait === 'gulastraPlume').enabledByDefault).toBe(false);
  });
});

describe('seededPigmentRandom', () => {
  it('repeats per horse and purpose, differs otherwise, and stays inside (0, 1)', () => {
    const a = Array.from({ length: 1000 }, seededPigmentRandom(7, 'legacySeed'));
    expect(Array.from({ length: 1000 }, seededPigmentRandom(7, 'legacySeed'))).toEqual(a);
    expect(seededPigmentRandom(8, 'legacySeed')()).not.toBe(a[0]);
    expect(seededPigmentRandom(7, 'lateInherited')()).not.toBe(a[0]);
    expect(Math.min(...a)).toBeGreaterThan(0);
    expect(Math.max(...a)).toBeLessThan(1);
    expect(Math.abs(average(a) - 0.5)).toBeLessThan(0.03);
  });
});
