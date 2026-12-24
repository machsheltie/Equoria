/**
 * Kentucky Mountain Saddle coat colors (Equoria-c18kq, Q-DESK-681 A). Game estimates, never observations, never shown to players.
 * Old contract: Ch_Champagne n/n only, so no Champagne coat could ever roll (seed and database).
 * New contract: one copy Champagne (Ch/n) at 0.005 of founders, never Ch/Ch at the start. Evidence: Cook et al. 2008 (PLoS Genetics,
 * Table 2) typed one Kentucky Mountain horse heterozygous for the causal SLC36A1 Champagne variant, and the International Champagne
 * Horse Registry lists two more (Touch of Honey #0194, Sherry's Sophie Delight #0655). A gene known from a few registered horses has
 * no breed-wide rate, so it is a very rare roll of about 1 in 200 founders (Q-DESK-681 A). Not applied (no evidence): any
 * Champagne + Cream/Silver stack rate, a double Champagne, body spotting, Pinto, Dun (nd1/nd2 is not dun), white markings (Q-DESK-783).
 * Every other weight is unchanged; Champagne only hides 0.45 of the 100 points behind a Champagne name (the visible total, after
 * Grey hides Champagne on the 10 percent of Grey founders), so each existing coat moves by 0.1 point or less.
 * The sixteen Champagne shade sets are the ones the American Warmblood seed already carries. Ivory Champagne and Silver Ivory Champagne
 * need two Cream copies and the breed allows only one, so they cannot roll at the start; they are stored for bred foals.
 *
 * Whole-breed shares (percent of all founders) below are the exact genotype-product enumeration of the real generator and namer
 * (every one of the 1728 allowed genotypes at 20000 namer rolls), hard-coded, never read from the seed under test. Old to new moves
 * from the same enumeration: Standard Bay 10.31 to 10.25, Red Chestnut 9.26 to 9.16, and Fading Black 8.05 to 7.96 (enumeration noise
 * about 0.05); the visible Champagne total goes from 0 to 0.45.
 * Coverage table (family, founder share, stream, rolls, tolerance, measured sd multiple at the measured stream):
 *   Champagne carriers (genotype)   0.5    whole          1,000,000  0.05  (sd 0.0071, 7.0; halving or doubling fails)
 *   Visible Champagne names         0.45   whole          1,000,000  0.05  (sd 0.0067, 7.5; halving or doubling fails)
 *   Bay family (Standard, Golden, Mahogany Bay) 25.5, Chestnut family (Light, Red, Dark, Liver) 23.0, Black 16, Grey 10,
 *   Smoky Black 1.4, Silver Bay 4.5, Silver Black 2.8, Silver Seal 0.8, Silver Buckskin 0.4, Silver Smoky Black 0.2,
 *   Silver Blue Roan 0.2, Bay Roan 2.0, Red Roan 1.7, Blue Roan 1.3, Seal Brown 4.1, Palomino 2.0, Buckskin 2.2,
 *   Seal Brown Roan 0.3, Silver Bay Roan 0.3, Buckskin Roan 0.2, Palomino Roan 0.2, Seal Buckskin 0.4
 *                                   (each "name | shade" row)  whole  1,000,000  0.15  (sd 0.0155 to 0.0300, >= 5.0)
 *   Champagne names of a carrier    27.6 Amber, 24.8 Gold, 16.0 Classic, 4.9 Silver Amber, 4.4 Sable, 3.0 Silver Classic,
 *                                   2.4 Amber Cream, 2.2 Gold Cream, 1.5 Classic Cream, 1.2 Classic Champagne Roan,
 *                                   0.8 Silver Sable, 0.4 Silver Amber Cream, 0.4 Sable Cream, 0.3 Silver Classic Cream,
 *                                   0.07 Silver Sable Cream, Grey 10   forced Ch/n  1,500,000  0.15  (sd <= 0.0364, >= 4.1)
 *   Shades of each of the 14 reachable Champagne names (one third each; Amber Champagne one third and two thirds)
 *                                   fixed genotype 1,600,000 each  0.15  (sd 0.0373, 4.0)
 * Other seeds tried by scratch script (whole stream, then forced stream): worst deviation 0.095 (Light Chestnut | standard) and
 * 0.082 (Classic Champagne) over seeds 1007, 2007, 3007, 4007, 5007; the shipped seeds pass at 0.15 as well.
 * Phenotype rolls use seeded streams of their own, never the genotype stream. Drives the real generator and color engine.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they
 * authorise changing this test).
 * Old contract: the sable, ivory and Silver champagnes had older words (faded, rich, medium, deep, silver, charcoal...),
 * three each at even thirds, but only two (ice and peachy, half each) for the two ivory ones.
 * New contract: light, standard and dark for each, at even thirds. Each color is as common as it was.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Kentucky Mountain Saddle.txt', import.meta.url);
const rolls = 1000000;
const forcedRolls = 1500000;
const shadeRolls = 1600000;

// Percent of all founders per "color name | shade" for every coat that is not a Champagne name (hard-coded, Equoria-c18kq).
const wholeShares = {
  'Standard Bay | standard': 12.4022,
  'Nonfading Black | standard': 7.978,
  'Fading Black | standard': 7.978,
  'Red Chestnut | standard': 7.3554,
  'Standard Chestnut | standard': 6.6659,
  'Mahogany Bay | standard': 4.0497,
  'Rose Grey | standard': 3.3333,
  'Blood Bay | standard': 3.0373,
  'Light Chestnut | standard': 2.5284,
  'Dark Chestnut | standard': 2.4135,
  'Liver Chestnut | standard': 2.4135,
  'Golden Bay | standard': 2.278,
  'Copper Bay | standard': 2.278,
  'Dapple Grey | standard': 2.2222,
  'Silver Bay | standard': 1.8021,
  'Golden Chestnut | standard': 1.609,
  'Smoky Black | standard': 1.3875,
  'Silver Bay | light': 1.3516,
  'Silver Bay | dark': 1.3516,
  'Honey Bay | standard': 1.2655,
  'Silver Black | standard': 1.1263,
  'White Grey | standard': 1.1111,
  'Steel Grey | standard': 1.1111,
  'Light Dapple Grey | standard': 1.1111,
  'Fleabitten Grey | standard': 1.1111,
  'Classic Buckskin | standard': 0.9904,
  'Silver Black | light': 0.8447,
  'Silver Black | dark': 0.8447,
  'Red Roan | light': 0.7864,
  'Bay Roan | standard': 0.7804,
  'Classic Palomino | standard': 0.6996,
  'Standard Seal Brown | standard': 0.6838,
  'Dark Seal Brown | standard': 0.6838,
  'Light Seal Brown | standard': 0.6838,
  'Black Seal Brown | standard': 0.6838,
  'Mahogany Seal Brown | standard': 0.6838,
  'Chocolate Seal Brown | standard': 0.6838,
  'Red Roan | standard': 0.6291,
  'Golden Buckskin | standard': 0.6163,
  'Bay Roan | light': 0.5853,
  'Bay Roan | dark': 0.5853,
  'Blue Roan | light': 0.5222,
  'Blue Roan | standard': 0.5222,
  'Golden Palomino | standard': 0.4997,
  'Buttermilk Buckskin | standard': 0.3742,
  'Red Roan | dark': 0.3146,
  'Silver Seal | standard': 0.3114,
  'Light Palomino | standard': 0.2998,
  'Blue Roan | dark': 0.2611,
  'Dark Palomino | standard': 0.2399,
  'Silver Seal | light': 0.2336,
  'Silver Seal | dark': 0.2336,
  'Copper Buckskin | standard': 0.2201,
  'Wild Bay | standard': 0.2188,
  'Chocolate Palomino | standard': 0.1599,
  'Silver Buckskin | standard': 0.1567,
  'Seal Brown Roan | standard': 0.1362,
  'Silver Bay Roan | standard': 0.1356,
  'Silver Buckskin | light': 0.1175,
  'Silver Buckskin | dark': 0.1175,
  'Seal Buckskin | light': 0.1399,
  'Seal Buckskin | standard': 0.1399,
  'Seal Buckskin | dark': 0.1399,
  'Seal Brown Roan | light': 0.1021,
  'Seal Brown Roan | dark': 0.1021,
  'Silver Bay Roan | light': 0.1017,
  'Silver Bay Roan | dark': 0.1017,
  'Isabella Palomino | standard': 0.0999,
  'Silver Smoky Black | standard': 0.0979,
  'Silver Blue Roan | standard': 0.0921,
  'Silver Smoky Black | light': 0.0735,
  'Silver Smoky Black | dark': 0.0735,
  'Silver Blue Roan | light': 0.0691,
  'Silver Blue Roan | dark': 0.0691,
  'Buckskin Roan | standard': 0.0668,
  'Palomino Roan | standard': 0.0602,
  'Buckskin Roan | light': 0.0501,
  'Buckskin Roan | dark': 0.0501,
  'Palomino Roan | light': 0.0451,
  'Palomino Roan | dark': 0.0451,
  'Wild Buckskin | standard': 0.0076,
  'Wild Buckskin | light': 0.0057,
  'Wild Buckskin | dark': 0.0057,
};

// Percent of Champagne carriers (forced Ch/n stream) per color name (hard-coded, Equoria-c18kq).
const forcedShares = {
  'Amber Champagne': 27.369,
  'Wild Amber Champagne': 0.2199,
  'Gold Champagne': 24.84,
  'Classic Champagne': 16.04,
  'Silver Amber Champagne': 4.87,
  'Sable Champagne': 4.43,
  'Silver Classic Champagne': 3.04,
  'Amber Cream Champagne': 2.3799,
  'Wild Amber Cream Champagne': 0.0191,
  'Gold Cream Champagne': 2.16,
  'Classic Cream Champagne': 1.5,
  'Classic Champagne Roan': 1.21,
  'Silver Sable Champagne': 0.78,
  'Silver Amber Cream Champagne': 0.42,
  'Sable Cream Champagne': 0.39,
  'Silver Classic Cream Champagne': 0.27,
  'Silver Sable Cream Champagne': 0.07,
  Grey: 10,
};

// Seed shade sets as shares (weights 0.333 each, normalized; Amber Champagne is 0.333 light and 0.666 standard).
const norm = weights => {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  return Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, (value / total) * 100]));
};
const shadeCases = [
  ['Gold Champagne', 'e/e', 'a/a', 'n/n', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Amber Champagne', 'E/e', 'A/A', 'n/n', 'n/n', norm({ light: 0.333, standard: 0.666 })],
  ['Classic Champagne', 'E/e', 'a/a', 'n/n', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Sable Champagne', 'E/e', 'At/At', 'n/n', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Gold Cream Champagne', 'e/e', 'a/a', 'n/Cr', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Amber Cream Champagne', 'E/e', 'A/A', 'n/Cr', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Classic Cream Champagne', 'E/e', 'a/a', 'n/Cr', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Sable Cream Champagne', 'E/e', 'At/At', 'n/Cr', 'n/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Amber Champagne', 'E/e', 'A/A', 'n/n', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Classic Champagne', 'E/e', 'a/a', 'n/n', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Sable Champagne', 'E/e', 'At/At', 'n/n', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Amber Cream Champagne', 'E/e', 'A/A', 'n/Cr', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Classic Cream Champagne', 'E/e', 'a/a', 'n/Cr', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Silver Sable Cream Champagne', 'E/e', 'At/At', 'n/Cr', 'Z/n', norm({ light: 0.333, standard: 0.333, dark: 0.333 })],
  ['Wild Amber Champagne', 'E/e', 'A+/A', 'n/n', 'n/n', { light: 30, standard: 40, dark: 30 }],
  ['Wild Amber Cream Champagne', 'E/e', 'A+/A', 'n/Cr', 'n/n', { light: 30, standard: 40, dark: 30 }],
];

describe('Kentucky Mountain Saddle coat colors (Equoria-c18kq)', () => {
  let profile;
  let breedName;
  const whole = new Map();
  const forced = new Map();
  const shadeResults = new Map();
  let carriers = 0;
  let doubleCopies = 0;
  let offList = 0;
  const flags = new Set();

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Kentucky Mountain Saddle.txt'));
    const rng = seededRng(20261251);
    const phenotypeRng = seededRng(20261252);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      carriers += genotype.Ch_Champagne === 'Ch/n' ? 1 : 0;
      doubleCopies += genotype.Ch_Champagne === 'Ch/Ch' ? 1 : 0;
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const flag of [
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'isBrindle',
        'hasTobiano',
        'isAppaloosa',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const key = `${phenotype.colorName} | ${phenotype.shade}`;
      whole.set(key, (whole.get(key) ?? 0) + 1);
    }

    // Forced-Champagne stream: the seed's real profile with only the Champagne weights replaced, so every other weight is the seed's.
    const forcedProfile = {
      ...profile,
      alleleWeights: { ...profile.alleleWeights, Ch_Champagne: { 'Ch/n': 1 } },
    };
    const forcedRng = seededRng(20261253);
    const forcedPhenotypeRng = seededRng(20261254);
    for (let i = 0; i < forcedRolls; i++) {
      const phenotype = calculateBreedPhenotype(
        generateGenotype(forcedProfile, forcedRng),
        forcedProfile,
        forcedPhenotypeRng,
      );
      const name = phenotype.colorName.endsWith('Grey') ? 'Grey' : phenotype.colorName;
      forced.set(name, (forced.get(name) ?? 0) + 1);
    }

    // Shade streams: one fixed genotype per reachable Champagne name through the real namer.
    const base = generateGenotype(profile, () => 0.5);
    shadeCases.forEach(([name, e, a, cream, silver], index) => {
      const genotype = {
        ...base,
        E_Extension: e,
        A_Agouti: a,
        Cr_Cream: cream,
        Z_Silver: silver,
        G_Gray: 'g/g',
        Rn_Roan: 'rn/rn',
        D_Dun: 'nd2/nd2',
        Ch_Champagne: 'Ch/n',
      };
      const shadeRng = seededRng(20261260 + index);
      const counts = new Map();
      let namedWrong = 0;
      for (let i = 0; i < shadeRolls; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
        if (phenotype.colorName !== name) {
          namedWrong++;
        }
        counts.set(phenotype.shade, (counts.get(phenotype.shade) ?? 0) + 1);
      }
      shadeResults.set(name, { counts, namedWrong });
    });
  }, 400000);

  const wholePercent = key => ((whole.get(key) ?? 0) / rolls) * 100;
  const visibleChampagnePercent = () =>
    ([...whole.entries()].filter(([key]) => key.includes('Champagne')).reduce((sum, [, count]) => sum + count, 0) /
      rolls) *
    100;
  const forcedPercent = name => ((forced.get(name) ?? 0) / forcedRolls) * 100;
  const within = (value, target, tolerance) =>
    expect([value, Math.abs(value - target) < tolerance]).toEqual([value, true]);

  it('parses as the Kentucky Mountain Saddle seed', () => {
    expect(breedName).toBe('Kentucky Mountain Saddle');
  });

  it('seeds one-copy Champagne at 0.005, with the nineteen shade sets, and changes no other locus or white marking', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
    expect(Object.keys(profile.shadeBias).filter(name => name.includes('Champagne'))).toHaveLength(19);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3168,
      'A/A': 0.1584,
      'A+/A': 0.0016,
      'A+/a': 0.0032,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.08,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.92, 'n/Cr': 0.08 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.85, 'Z/n': 0.15 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.93, 'Rn/rn': 0.07 });
    for (const locus of ['W_DominantWhite', 'TO_Tobiano', 'O_FrameOvero', 'SB1_Sabino1', 'SW_SplashWhite']) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
  });

  it('rolls only genotypes the seed lists, one Champagne copy on 1 in 200 founders (was none), never two', () => {
    expect(offList).toBe(0);
    expect(doubleCopies).toBe(0);
    within((carriers / rolls) * 100, 0.5, 0.05);
  });

  it('shows a Champagne name on 0.45 of all founders (was 0); halving or doubling the weight fails', () => {
    within(visibleChampagnePercent(), 0.45, 0.05);
  });

  it('rolls no Pinto, Dun or other pattern coat among starting horses', () => {
    expect([...flags]).toEqual([]);
    expect([...whole.keys()].filter(key => /Dun|Pinto|Tobiano|Leopard/.test(key))).toEqual([]);
  });

  it('rolls every existing coat and shade within 0.15 points of its share of all founders', () => {
    const rolled = [...whole.keys()].filter(key => !key.includes('Champagne')).sort();
    expect(rolled).toEqual(Object.keys(wholeShares).sort());
    for (const [key, target] of Object.entries(wholeShares)) {
      within(wholePercent(key), target, 0.15);
    }
  });

  it('names each seal-brown modifier its own coat (Seal Brown Roan, Seal Buckskin, Silver Seal, Silver Smoky Black)', () => {
    for (const key of [
      'Seal Brown Roan | standard',
      'Seal Buckskin | standard',
      'Silver Seal | standard',
      'Silver Smoky Black | standard',
    ]) {
      expect(whole.get(key)).toBeGreaterThan(0);
      within(wholePercent(key), wholeShares[key], 0.15);
    }
  });

  it('rolls only the named Champagne coats of a one-copy carrier, each at its share of carriers (forced stream)', () => {
    expect([...forced.keys()].sort()).toEqual(Object.keys(forcedShares).sort());
    for (const [name, target] of Object.entries(forcedShares)) {
      within(forcedPercent(name), target, 0.15);
    }
  });

  it.each(shadeCases.map(row => [row[0], row[5]]))(
    '%s rolls each of its shades at the seed shade set (fixed genotype stream)',
    (name, expected) => {
      const { counts, namedWrong } = shadeResults.get(name);
      expect(namedWrong).toBe(0);
      expect([...counts.keys()].sort()).toEqual(Object.keys(expected).sort());
      for (const [shade, target] of Object.entries(expected)) {
        within(((counts.get(shade) ?? 0) / shadeRolls) * 100, target, 0.15);
      }
    },
  );
});
