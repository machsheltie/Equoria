/**
 * Walkaloosa coat colours (Equoria-437zc). Q-DESK-680 (main studbook: full registration requires visible Appaloosa
 * colour) with Q-DESK-682 B (one 5-point step) lowers lp/lp; Q-DESK-760 (pure-breed evidence only) lowers rabicano.
 *
 * Old contract (seed before this bead): rabicano 0.06; LP_LeopardComplex lp/lp 0.10, LP/lp 0.55, LP/LP 0.35.
 * New contract: rabicano 0.01; lp/lp 0.05, LP/lp 0.60, LP/LP 0.35. Everything else unchanged.
 *
 * Drives the real allele sampler and colour engine with the real seed profile and fixed seeds. generateGenotype itself is
 * too slow for millions of rolls under Jest, so the streams draw each locus with its sampleWeightedAllele, in its locus
 * order; one test proves this gives the very same genotypes as generateGenotype from the same seed. Expected shares are
 * hard-coded (computed once by exact enumeration of the weighted genotypes and shade slots, in per cent).
 *
 * Coverage table (tolerance 0.15 points everywhere; sd multiple = 0.15 / sd of the largest share in the family):
 *   family                      seed share            stream                          rolls    sd multiple (min)
 *   every allele pair (23)      1 to 90 of founders   whole breed genotypes           2000000  4.3
 *   leopard names x shades (20) 1.1 to 10.3 founders  whole breed phenotypes          2000000  6.9
 *   non-leopard names (53)      5 of founders in all  forced lp/lp, within non-leopard 1600000 5.6
 *   seal brown names (11)       0.07 of founders      forced E/E At/At lp/lp          800000   4.3
 *   sooty / pangare / flaxen    15 / 6 / 10           generateBooleanModifiers        1000000  4.2
 *   rabicano                    1                     generateBooleanModifiers        1000000  15.0
 * Worst deviation over 6 seeds (the committed one and 5 others, scratch run): at most 0.083 (genotype pairs; leopard names 0.046, non-leopard 0.061, seal brown 0.082, modifiers 0.056) points.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, sampleWeightedAllele } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Walkaloosa.txt');
const tolerance = 0.15;
const rolls = { whole: 2000000, nonLeopard: 1600000, sealBrown: 800000, modifiers: 1000000 };
const seeds = { whole: 20261224, nonLeopard: 20261225, sealBrown: 20261226, modifiers: 20261227 };

const variedWeights = {
  E_Extension: { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 },
  A_Agouti: { 'a/a': 0.3, 'A/a': 0.36, 'A/A': 0.16, 'A/At': 0.08, 'At/At': 0.01, 'At/a': 0.09 },
  Cr_Cream: { 'n/n': 0.9, 'n/Cr': 0.1 },
  D_Dun: { 'D/nd1': 0.05, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.7 },
  Rn_Roan: { 'rn/rn': 0.9, 'Rn/rn': 0.1 },
  LP_LeopardComplex: { 'lp/lp': 0.05, 'LP/lp': 0.6, 'LP/LP': 0.35 },
  PATN1_Pattern1: { 'patn1/patn1': 0.4, 'PATN1/patn1': 0.45, 'PATN1/PATN1': 0.15 },
};
const fixedPairs = {
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

/** Share of all founders, per cent, of each leopard-complex name and shade (lp/lp 0.05 leaves 95). */
const leopardShares = {
  'Blanket|light blanket': 3.6336,
  'Blanket|mottled blanket': 3.6336,
  'Blanket|spotted blanket': 1.8168,
  'Fewspot Leopard|frosted': 4.7516,
  'Fewspot Leopard|porcelain': 7.1274,
  'Heavy Frost Roan Varnish|heavy frost': 4.4803,
  'Heavy Snowflake Leopard|heavy snowflake': 6.319,
  'Leopard|bold spotted': 1.1463,
  'Leopard|freckled': 2.2927,
  'Leopard|light spotted': 2.2927,
  'Light Frost Roan Varnish|light frost': 6.5563,
  'Light Snowflake Leopard|light snowflake': 5.1754,
  'Moderate Frost Roan Varnish|moderate frost': 10.2823,
  'Moderate Snowflake Leopard|moderate snowflake': 9.3709,
  'Snowcap|cream': 6.5682,
  'Snowcap|ivory': 3.2841,
  'Snowcap|porcelain': 6.5682,
  'Varnish Roan|faded': 1.9401,
  'Varnish Roan|peppered': 3.8802,
  'Varnish Roan|roan wash': 3.8802,
};
/** Share of the non-leopard horses, per cent, of each name and shade. */
const nonLeopardShares = {
  'Bay Dun Roan|standard': 0.189,
  'Bay Dun|dark': 0.5103,
  'Bay Dun|light': 0.5103,
  'Bay Dun|standard': 0.6804,
  'Bay Roan|standard': 3.612,
  'Black Seal Brown|standard': 0.7695,
  'Blue Roan|dark': 0.4011,
  'Blue Roan|light': 0.8022,
  'Blue Roan|standard': 0.8022,
  'Buckskin Roan|standard': 0.399,
  'Buttermilk Buckskin|standard': 1.0773,
  'Chocolate Seal Brown|standard': 0.7695,
  'Classic Buckskin|standard': 1.0773,
  'Dark Chestnut|standard': 4.3315,
  'Dark Palomino|standard': 0.7695,
  'Dark Seal Brown|standard': 0.7695,
  'Dunalino|standard': 0.135,
  'Dunskin|standard': 0.189,
  'Fading Black|standard': 8.0797,
  'Golden Bay|standard': 9.6957,
  'Golden Buckskin|standard': 1.4364,
  'Golden Palomino|standard': 1.026,
  'Grulla Roan|standard': 0.0945,
  'Grulla|dark': 0.1701,
  'Grulla|light': 0.1701,
  'Grulla|mouse': 0.1701,
  'Grulla|slate': 0.1701,
  'Grulla|standard': 0.1701,
  'Light Chestnut|standard': 6.9255,
  'Light Palomino|standard': 0.7695,
  'Light Seal Brown|standard': 0.7695,
  'Liver Chestnut|standard': 2.594,
  'Mahogany Bay|standard': 9.6957,
  'Mahogany Seal Brown|standard': 0.7695,
  'Nonfading Black|standard': 8.0797,
  'Palomino Roan|standard': 0.285,
  'Red Chestnut|standard': 9.234,
  'Red Dun Roan|standard': 0.135,
  'Red Dun|dark': 0.3645,
  'Red Dun|light': 0.486,
  'Red Dun|standard': 0.3645,
  'Red Roan|dark': 0.4691,
  'Red Roan|light': 1.1727,
  'Red Roan|standard': 0.9382,
  'Seal Brown Dunskin|standard': 0.0315,
  'Seal Brown Roan|standard': 0.7,
  'Seal Buckskin|standard': 0.5985,
  'Seal Dun|standard': 0.2835,
  'Sealskin|standard': 0.7695,
  'Smoky Black|standard': 1.7955,
  'Smoky Grulla|standard': 0.0945,
  'Standard Bay|standard': 12.9276,
  'Standard Seal Brown|standard': 0.7695,
};
/** Share of the non-leopard seal browns, per cent, of each name and shade. */
const sealBrownShares = {
  'Black Seal Brown|standard': 10.9929,
  'Chocolate Seal Brown|standard': 10.9929,
  'Dark Seal Brown|standard': 10.9929,
  'Light Seal Brown|standard': 10.9929,
  'Mahogany Seal Brown|standard': 10.9929,
  'Seal Brown Dunskin|standard': 0.45,
  'Seal Brown Roan|standard': 10,
  'Seal Buckskin|standard': 8.55,
  'Seal Dun|standard': 4.05,
  'Sealskin|standard': 10.9929,
  'Standard Seal Brown|standard': 10.9929,
};
const modifierShares = { sooty: 15, pangare: 6, flaxen: 10, rabicano: 1 };

const sdPoints = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const withPairs = (profile, forced) => ({
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    ...Object.fromEntries(Object.entries(forced).map(([locus, pair]) => [locus, { [pair]: 1 }])),
  },
});

/** generateGenotype's own draw for a profile with weights on every locus and nothing disallowed. */
const drawGenotype = (streamProfile, loci, rng) => {
  const genotype = {};
  for (const locus of loci) {
    genotype[locus] = sampleWeightedAllele(streamProfile.alleleWeights[locus], rng);
  }
  return genotype;
};
const streamForces = {
  whole: {},
  nonLeopard: { LP_LeopardComplex: 'lp/lp' },
  sealBrown: { LP_LeopardComplex: 'lp/lp', E_Extension: 'E/E', A_Agouti: 'At/At' },
};

describe('Walkaloosa coat colours (Equoria-437zc)', () => {
  let breedName;
  let profile;
  const pairCounts = {};
  const counts = { whole: {}, nonLeopard: {}, sealBrown: {} };
  const modifierCounts = { sooty: 0, pangare: 0, flaxen: 0, rabicano: 0 };

  let loci;

  function roll(stream, onGenotype) {
    const streamProfile = withPairs(profile, streamForces[stream]);
    const rng = seededRng(seeds[stream]);
    for (let i = 0; i < rolls[stream]; i++) {
      const genotype = drawGenotype(streamProfile, loci, rng);
      onGenotype?.(genotype);
      const phenotype = calculateBreedPhenotype(genotype, streamProfile, rng);
      const key = `${phenotype.colorName}|${phenotype.shade}`;
      counts[stream][key] = (counts[stream][key] ?? 0) + 1;
    }
  }

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Walkaloosa.txt'));
    loci = Object.keys(generateGenotype(profile, () => 0));
    roll('whole', genotype => {
      for (const [locus, pair] of Object.entries(genotype)) {
        pairCounts[locus] ??= {};
        pairCounts[locus][pair] = (pairCounts[locus][pair] ?? 0) + 1;
      }
    });
    roll('nonLeopard');
    roll('sealBrown');
    const modifierRng = seededRng(seeds.modifiers);
    for (let i = 0; i < rolls.modifiers; i++) {
      const plain = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', modifierRng);
      const chestnut = generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Red Chestnut', modifierRng);
      modifierCounts.sooty += plain.isSooty ? 1 : 0;
      modifierCounts.pangare += plain.hasPangare ? 1 : 0;
      modifierCounts.rabicano += plain.isRabicano ? 1 : 0;
      modifierCounts.flaxen += chestnut.isFlaxen ? 1 : 0;
    }
  }, 140000);

  const deviation = (stream, key, expected) => Math.abs(((counts[stream][key] ?? 0) / rolls[stream]) * 100 - expected);
  const outside = (stream, table) =>
    Object.entries(table)
      .filter(([key, expected]) => deviation(stream, key, expected) > tolerance)
      .map(([key]) => key);

  it('parses the Walkaloosa seed with the new rabicano rate and unchanged shading rates', () => {
    expect(breedName).toBe('Walkaloosa');
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0.01 });
  });

  it.each(Object.keys(streamForces))('draws the %s stream exactly as generateGenotype does', stream => {
    const streamProfile = withPairs(profile, streamForces[stream]);
    const drawn = seededRng(seeds[stream]);
    const generated = seededRng(seeds[stream]);
    for (let i = 0; i < 2000; i++) {
      expect(drawGenotype(streamProfile, loci, drawn)).toEqual(generateGenotype(streamProfile, generated));
    }
  });

  it('keeps every locus at exactly its allowed pairs and weights', () => {
    const weights = {
      ...variedWeights,
      ...Object.fromEntries(Object.entries(fixedPairs).map(([locus, pair]) => [locus, { [pair]: 1 }])),
    };
    expect(profile.alleleWeights).toEqual(weights);
    expect(Object.keys(profile.allowedAlleles).sort()).toEqual(Object.keys(weights).sort());
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      expect([locus, [...pairs].sort()]).toEqual([locus, Object.keys(weights[locus]).sort()]);
    }
  });

  it('rolls every allele pair of the varied loci at its weight, and no other pair', () => {
    for (const [locus, weights] of Object.entries(variedWeights)) {
      expect(Object.keys(pairCounts[locus]).sort()).toEqual(Object.keys(weights).sort());
      for (const [pair, weight] of Object.entries(weights)) {
        const gap = Math.abs((pairCounts[locus][pair] / rolls.whole - weight) * 100);
        expect([locus, pair, gap <= tolerance]).toEqual([locus, pair, true]);
      }
    }
    for (const [locus, pair] of Object.entries(fixedPairs)) {
      expect(pairCounts[locus]).toEqual({ [pair]: rolls.whole });
    }
  });

  it('rolls every leopard-complex name and shade at its founder share', () => {
    const rolled = Object.keys(counts.whole).filter(key => Object.hasOwn(leopardShares, key));
    expect(rolled.sort()).toEqual(Object.keys(leopardShares).sort());
    expect(outside('whole', leopardShares)).toEqual([]);
  });

  it('rolls every non-leopard name and shade at its share, and no name outside the list', () => {
    expect(Object.keys(counts.nonLeopard).sort()).toEqual(Object.keys(nonLeopardShares).sort());
    expect(outside('nonLeopard', nonLeopardShares)).toEqual([]);
  });

  it('rolls every seal brown shade and modifier name at its share', () => {
    expect(Object.keys(counts.sealBrown).sort()).toEqual(Object.keys(sealBrownShares).sort());
    expect(outside('sealBrown', sealBrownShares)).toEqual([]);
  });

  it.each(['Seal Buckskin', 'Seal Dun', 'Seal Brown Roan', 'Seal Brown Dunskin'])('rolls %s at its share', name => {
    const key = `${name}|standard`;
    expect(counts.sealBrown[key]).toBeGreaterThan(0);
    expect(deviation('sealBrown', key, sealBrownShares[key])).toBeLessThanOrEqual(tolerance);
  });

  it.each(Object.entries(modifierShares))('rolls %s at %s per cent within 0.15 points', (name, expected) => {
    expect(Math.abs((modifierCounts[name] / rolls.modifiers) * 100 - expected)).toBeLessThanOrEqual(tolerance);
  });

  it('sizes every share check so that 0.15 points is at least 4 standard deviations', () => {
    const checks = [
      ...Object.values(variedWeights).flatMap(w => Object.values(w).map(p => [p * 100, rolls.whole])),
      ...Object.values(leopardShares).map(p => [p, rolls.whole]),
      ...Object.values(nonLeopardShares).map(p => [p, rolls.nonLeopard]),
      ...Object.values(sealBrownShares).map(p => [p, rolls.sealBrown]),
      ...Object.values(modifierShares).map(p => [p, rolls.modifiers]),
    ];
    expect(Object.keys(variedWeights)).toHaveLength(7);
    expect(Object.keys(leopardShares)).toHaveLength(20);
    expect(Object.keys(nonLeopardShares)).toHaveLength(53);
    expect(Object.keys(sealBrownShares)).toHaveLength(11);
    expect(Object.keys(modifierShares)).toHaveLength(4);
    expect(checks).toHaveLength(23 + 20 + 53 + 11 + 4);
    expect(checks.filter(([p, n]) => tolerance < 4 * sdPoints(p, n))).toEqual([]);
  });

  it('leaves the derived appearance tendency means as the rule computes them (no changed input feeds them)', () => {
    const means = profile.appearanceTendencyMeans;
    const expected = { bayBlackDistribution: 545, sooty: 396, pangare: 345, flaxen: 372 };
    expect({
      bayBlackDistribution: means.bayBlackDistribution.value,
      sooty: means.sooty.value,
      pangare: means.pangare.value,
      flaxen: means.flaxen.value,
    }).toEqual(expected);
    expect(ruleComputedMeans(profile)).toEqual(expected);
  });
});
