/**
 * Galiceno coat colors (Equoria-9vlnn, Q-DESK-681 A). Game estimates, never observations, never shown to players.
 * Old contract: Cream n/n only and classic Roan rn/rn only (no Palomino, Buckskin, Smoky Black, Seal Buckskin or any Roan at the start).
 * New contract: one copy Cream (n/Cr) at 0.005 and one copy classic Roan (Rn/rn) at 0.005 of founders, from the registry color records
 * (Bay Roan NiNa, dark Buckskin Windfire, Red and Blue Roan); never two copies at the start. Everything else is unchanged: e/e 0.32,
 * E/e 0.42, E/E 0.26; a/a 0.35, A/At/seal weights as in the seed; Grey G/g 0.08; true Dun D/nd1 0.03; no silver, champagne, pinto,
 * leopard or splash. Breeding keeps any non-lethal genotype whose alleles both belong to the breed; this test covers starting horses only.
 *
 * Whole-breed shares (percent), solved by hand (never read from the seed under test). Grey 8 hides everything; the other 92 percent
 * splits Dun D/nd1 0.03, Roan 0.005, Cream 0.005, then E/A (chestnut .32 | bay .3808 | black .238 | seal brown .0612 of the non-chestnut):
 *   plain (no Dun, Cream or Roan) 88.35: Chestnut 28.27 (Light .3, Red .4, Dark+Liver .3) | Bay 33.64 (Standard .4, Golden .3, Mahogany .3)
 *   | Black 21.03 (Nonfading .5, Fading .5) | Seal Brown 5.41 (six shades, one sixth each)
 *   Dun 2.73: Red Dun .87 | Bay Dun 1.04 | Grulla .65 | Seal Dun .17 | Cream carriers .5 and Roan carriers .5 of all founders
 *   (Cream coats alone .444, Roan coats alone .444; the other .056 of each is a Dun or Cream/Roan mix, or Grey).
 * Coverage table (family, founder share, stream, rolls, tolerance, measured sd multiple):
 *   Grey 8 whole 1,000,000 0.25 (sd 0.027, 9) | Chestnut 28.27 whole 1,000,000 0.25 (sd 0.045, 5.5) | Bay 33.64 whole 1,000,000 0.25 (sd 0.047, 5.3)
 *   Black 21.03 whole 1,000,000 0.25 (sd 0.041, 6.1) | Seal Brown 5.41 whole 1,000,000 0.25 (sd 0.023, 11) | every shade and Dun coat 0.15 (sd <= 0.032, >= 4.7)
 *   Cream coats alone .444 whole 1,000,000 0.05 (sd 0.0067, 7.5; halving or doubling the weight fails); Roan coats alone the same
 *   Forced one-modifier streams: ONE shared genotype draw of 1,700,000 rolls (Cream, Roan and Dun fixed, every other weight the seed's),
 *   and five variants per draw that override only Cream, Roan and Dun: Cream, Roan, Cream+Dun, Roan+Dun, Cream+Roan. Every variant is
 *   checked by name at one tolerance, 0.15 points (sd <= 0.037, >= 4.0 for the 35.03 share; the other shares are 4.5 or more):
 *   Palomino 29.44 | Buckskin 35.03 | Smoky Black 21.90 | Seal Buckskin 5.63 | Grey 8, with the Roan variant Red, Bay, Blue and Seal Brown
 *   Roan, the Cream+Dun variant Dunalino, Dunskin, Smoky Grulla, Seal Brown Dunskin, the Roan+Dun variant Red Dun Roan, Bay Dun Roan,
 *   Grulla Roan, Seal Brown Roan, and the Cream+Roan variant Palomino Roan, Buckskin Roan, Blue Roan, Seal Brown Roan.
 *   Worst deviation of any variant share over five other seeds (11, 222, 3333, 44444, 555555), 1,700,000 draws each, measured by scratch
 *   script: 0.032, 0.025, 0.029, 0.050, 0.045 points, worst 0.050, against the 0.15 tolerance.
 * Phenotype rolls use a seeded stream of their own, never the genotype stream. Drives the real generator and color engine.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, sampledWithin } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Galiceno.txt');
const rolls = 1000000;
const forcedRolls = 1700000;

const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const creamCoatNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
  'Smoky Black',
  'Seal Buckskin',
];
// Two Creams: rare, so they may appear in the stream and are proven from the genes.
const doubleCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];
const roanCoatNames = ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'];
const dunCoatNames = ['Red Dun', 'Bay Dun', 'Grulla', 'Seal Dun'];

// Hard-coded targets in percent of all founders (see the header).
const targets = { gray: 8, chestnut: 28.27, bay: 33.64, black: 21.03, sealBrown: 5.41 };
const shadeTargets = {
  'Standard Chestnut': 8.1983,
  'Red Chestnut': 9.0464,
  'Light Chestnut': 3.1097,
  'Golden Chestnut': 1.9789,
  'Dark+Liver Chestnut': 5.9367,
  'Standard Bay': 16.3423,
  'Golden Bay': 3.0016,
  'Blood Bay': 4.0022,
  'Copper Bay': 3.0016,
  'Mahogany Bay': 5.3363,
  'Honey Bay': 1.6676,
  'Wild Bay': 0.2883,
  'Nonfading Black': 10.51,
  'Fading Black': 10.51,
};
const sealBrownShadeTarget = 5.41 / 6;
const dunTargets = { 'Red Dun': 0.87, 'Bay Dun': 1.04, Grulla: 0.65, 'Seal Dun': 0.17 };
// Within a forced one-modifier stream (Dun off), percent.
const forcedCreamTargets = {
  'Classic Palomino': 10.304,
  'Golden Palomino': 7.36,
  'Light Palomino': 4.416,
  'Dark Palomino': 3.5328,
  'Chocolate Palomino': 2.3552,
  'Isabella Palomino': 1.472,
  'Classic Buckskin': 15.6284,
  'Golden Buckskin': 9.7243,
  'Buttermilk Buckskin': 5.9041,
  'Copper Buckskin': 3.473,
  'Wild Buckskin': 0.3003,
  'Smoky Black': 21.9,
  'Seal Buckskin': 5.63,
  gray: 8,
};
const forcedRoanTargets = {
  'Red Roan': 29.44,
  'Bay Roan': 35.03,
  'Blue Roan': 21.9,
  'Seal Brown Roan': 5.63,
  gray: 8,
};
const mixTargets = {
  creamDun: { Dunalino: 29.44, Dunskin: 35.03, 'Smoky Grulla': 21.9, 'Seal Brown Dunskin': 5.63, gray: 8 },
  roanDun: { 'Red Dun Roan': 29.44, 'Bay Dun Roan': 35.03, 'Grulla Roan': 21.9, 'Seal Brown Roan': 5.63, gray: 8 },
  creamRoan: { 'Palomino Roan': 29.44, 'Buckskin Roan': 35.03, 'Blue Roan': 21.9, 'Seal Brown Roan': 5.63, gray: 8 },
};
// The five forced variants. Each overrides only the Cream, Roan and Dun loci of one shared genotype draw.
const variantLoci = {
  cream: { Cr_Cream: 'n/Cr', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2' },
  roan: { Cr_Cream: 'n/n', Rn_Roan: 'Rn/rn', D_Dun: 'nd2/nd2' },
  creamDun: { Cr_Cream: 'n/Cr', Rn_Roan: 'rn/rn', D_Dun: 'D/nd1' },
  roanDun: { Cr_Cream: 'n/n', Rn_Roan: 'Rn/rn', D_Dun: 'D/nd1' },
  creamRoan: { Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn', D_Dun: 'nd2/nd2' },
};

describe('Galiceno coat colors (Equoria-9vlnn)', () => {
  let profile;
  let breedName;
  const counts = new Map();
  const flags = new Set();
  let creamCarriers = 0;
  let roanCarriers = 0;
  let creamHomozygous = 0;
  let roanHomozygous = 0;
  const variantStreams = {};

  const forcedProfile = loci => ({ ...profile, alleleWeights: { ...profile.alleleWeights, ...loci } });

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Galiceno.txt'));
    const rng = seededRng(20261301);
    const phenotypeRng = seededRng(20261302);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const creamCopies = genotype.Cr_Cream.split('/').filter(allele => allele === 'Cr').length;
      const roanCopies = genotype.Rn_Roan.split('/').filter(allele => allele === 'Rn').length;
      creamCarriers += creamCopies > 0 ? 1 : 0;
      creamHomozygous += creamCopies > 1 ? 1 : 0;
      roanCarriers += roanCopies > 0 ? 1 : 0;
      roanHomozygous += roanCopies > 1 ? 1 : 0;
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const flag of [
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
        'isAppaloosa',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }

    // One shared genotype draw of the seed's real profile (Cream, Roan and Dun fixed so every other weight is the seed's); each of the
    // five variants copies the genotype, overrides only Cream, Roan and Dun, and gets its own phenotype roll from a seeded stream.
    const drawProfile = forcedProfile({
      Cr_Cream: { 'n/n': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      D_Dun: { 'nd2/nd2': 1 },
    });
    const drawRng = seededRng(20261303);
    const variantRngs = {};
    let variantSeed = 20261304;
    for (const variant of Object.keys(variantLoci)) {
      variantStreams[variant] = new Map();
      variantRngs[variant] = seededRng(variantSeed++);
    }
    for (let i = 0; i < forcedRolls; i++) {
      const base = generateGenotype(drawProfile, drawRng);
      for (const [variant, loci] of Object.entries(variantLoci)) {
        const phenotype = calculateBreedPhenotype({ ...base, ...loci }, drawProfile, variantRngs[variant]);
        const key = phenotype.colorName.endsWith('Grey') ? 'gray' : phenotype.colorName;
        variantStreams[variant].set(key, (variantStreams[variant].get(key) ?? 0) + 1);
      }
    }
  }, 600000);

  const percent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const grayPercent = () =>
    ([...counts.keys()].filter(name => name.endsWith('Grey')).reduce((sum, name) => sum + counts.get(name), 0) /
      rolls) *
    100;
  const within = (value, target, tolerance) =>
    expect([value, Math.abs(value - target) < tolerance]).toEqual([value, true]);
  const streamShares = (map, expected, total, tolerance) => {
    expect([...map.keys()].sort()).toEqual(Object.keys(expected).sort());
    for (const [name, target] of Object.entries(expected)) {
      within(((map.get(name) ?? 0) / total) * 100, target, tolerance);
    }
  };

  it('parses as the Galiceno seed', () => {
    expect(breedName).toBe('Galiceno');
  });

  it('seeds Cream (a fifth of it with two copies) and one-copy Roan at 0.005 each and nothing else new', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.995, 'Rn/rn': 0.005 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.03, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.72 });
    expect(profile.markingBias.face).toEqual({ none: 0.45, star: 0.24, strip: 0.14, blaze: 0.08, snip: 0.09 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
  });

  it('rolls Cream and one Roan copy in about 1 in 200 founders each, and two Creams in about 1 in 1,000', () => {
    within((creamCarriers / rolls) * 100, 0.5, 0.05);
    within((roanCarriers / rolls) * 100, 0.5, 0.05);
    within((creamHomozygous / rolls) * 100, 0.1, sampledWithin(0.1, rolls));
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
    expect(roanHomozygous).toBe(0);
  });

  it('rolls no pattern flag, and only the named coats', () => {
    expect([...flags]).toEqual([]);
    const known = new Set([
      ...chestnutNames,
      ...bayNames,
      ...sealBrownNames,
      ...blackNames,
      ...dunCoatNames,
      ...creamCoatNames,
      ...roanCoatNames,
      ...doubleCreamNames,
    ]);
    const mixes = new Set([
      'Dunalino',
      'Dunskin',
      'Smoky Grulla',
      'Seal Brown Dunskin',
      'Red Dun Roan',
      'Bay Dun Roan',
      'Grulla Roan',
      'Palomino Roan',
      'Buckskin Roan',
    ]);
    const unknown = [...counts.keys()].filter(name => !known.has(name) && !mixes.has(name) && !name.endsWith('Grey'));
    expect(unknown).toEqual([]);
  });

  it('rolls grey 8, chestnut 28.27, bay 33.64, black 21.03 and seal brown 5.41 of the whole breed', () => {
    within(grayPercent(), targets.gray, 0.25);
    within(percent(chestnutNames), targets.chestnut, 0.25);
    within(percent(bayNames), targets.bay, 0.25);
    within(percent(blackNames), targets.black, 0.25);
    within(percent(sealBrownNames), targets.sealBrown, 0.25);
  });

  it('rolls every chestnut, bay and black shade at its weight, within 0.15 points of the whole breed', () => {
    within(percent(['Light Chestnut']), shadeTargets['Light Chestnut'], 0.15);
    within(percent(['Red Chestnut']), shadeTargets['Red Chestnut'], 0.15);
    within(percent(['Standard Chestnut']), shadeTargets['Standard Chestnut'], 0.15);
    within(percent(['Golden Chestnut']), shadeTargets['Golden Chestnut'], 0.15);
    within(percent(['Dark Chestnut', 'Liver Chestnut']), shadeTargets['Dark+Liver Chestnut'], 0.15);
    within(percent(['Standard Bay']), shadeTargets['Standard Bay'], 0.15);
    within(percent(['Golden Bay']), shadeTargets['Golden Bay'], 0.15);
    within(percent(['Mahogany Bay']), shadeTargets['Mahogany Bay'], 0.15);
    within(percent(['Blood Bay']), shadeTargets['Blood Bay'], 0.15);
    within(percent(['Copper Bay']), shadeTargets['Copper Bay'], 0.15);
    within(percent(['Honey Bay']), shadeTargets['Honey Bay'], 0.15);
    within(percent(['Wild Bay']), shadeTargets['Wild Bay'], 0.03);
    within(percent(['Nonfading Black']), shadeTargets['Nonfading Black'], 0.15);
    within(percent(['Fading Black']), shadeTargets['Fading Black'], 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of seal brown', () => {
    for (const name of sealBrownNames) {
      within(percent([name]), sealBrownShadeTarget, 0.15);
    }
  });

  it('rolls each true Dun coat (Red Dun, Bay Dun, Grulla, Seal Dun) at its share of the whole breed', () => {
    for (const [name, target] of Object.entries(dunTargets)) {
      within(percent([name]), target, 0.15);
    }
  });

  it('rolls one-copy Cream coats alone at 0.355 and Roan coats alone at 0.444 of founders (halving or doubling fails)', () => {
    // 0.444 x 0.8: one Cream copy keeps four of the five carriers.
    within(percent(creamCoatNames), 0.3552, 0.05);
    within(percent(roanCoatNames), 0.444, 0.05);
  });

  it('rolls the Cream carriers as Palomino, Buckskin, Smoky Black, Seal Buckskin or grey, at the base-color shares (forced stream)', () => {
    streamShares(variantStreams.cream, forcedCreamTargets, forcedRolls, 0.15);
  });

  it('rolls the Roan carriers as Bay, Red, Blue and Seal Brown Roan or grey, at the base-color shares (forced stream)', () => {
    streamShares(variantStreams.roan, forcedRoanTargets, forcedRolls, 0.15);
  });

  it.each(Object.keys(mixTargets))('names the %s mix coats at the base-color shares (forced stream)', mix => {
    streamShares(variantStreams[mix], mixTargets[mix], forcedRolls, 0.15);
  });
});
