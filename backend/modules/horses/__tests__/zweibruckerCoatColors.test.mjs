/**
 * Zweibrücker coat colors (Equoria-co79r, Q-DESK-681 A). Game estimates, never observations, never shown to players.
 * Old contract: Cream n/n only (no Palomino, Buckskin, Smoky Black or Seal Buckskin ever rolled at the start).
 * New contract: one copy Cream (n/Cr) at 0.005 of founders, from the registered 1995 Palomino Mascarpone GF; never Cr/Cr at the start.
 * Everything else is unchanged: e/e 0.3, E/e 0.45, E/E 0.25; a/a 0.2, A/At/seal weights as in the seed; Gray G/g 0.15; no dun, roan,
 * silver, champagne, pinto or splash. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two Cream
 * carriers can foal a Cr/Cr; this test covers starting horses only.
 *
 * Whole-breed shares (percent), solved by hand from the seed weights (never read from the seed under test):
 *   Gray 15 | the other 85 percent splits E/A then Cream n/n 0.995:
 *   Chestnut 25.37 (Light .3, Red .4, Dark+Liver .3) | Bay 40.73 (Standard .4, Golden .3, Mahogany .3) |
 *   Seal Brown 6.63 (six shades, one sixth each) | Black 11.84 (Nonfading .5, Fading .5) | Cream carriers 0.5 of all founders.
 * Coverage table (family, founder share, stream, rolls, tolerance, measured sd multiple at the measured stream):
 *   Gray 15 whole 1,000,000 0.25 (sd 0.036, 6.9) | Chestnut 25.37 whole 1,000,000 0.25 (sd 0.043, 5.8)
 *   Bay 40.73 whole 1,000,000 0.25 (sd 0.049, 5.1) | Seal Brown 6.63 whole 1,000,000 0.25 (sd 0.025, 10)
 *   Black 11.84 whole 1,000,000 0.25 (sd 0.032, 7.7) | every shade 0.15 (sd <= 0.037, >= 4.0)
 *   Cream carriers 0.5 whole 1,000,000 0.05 (sd 0.0071, 7.0; halving or doubling the weight fails)
 *   Cream coats (Palomino 25.5, Buckskin 40.94, Smoky Black 11.9, Seal Buckskin 6.66, Gray 15 of the Cream carriers)
 *   forced-Cream stream 40,000 1.0 (sd <= 0.25, >= 4.0); a 0.05 change in E or A weight shifts these by 3.5 points or more.
 * Cream is invisible on gray and gray hides it, so the Cream coats are counted in the forced stream.
 * Phenotype rolls use a seeded stream of their own, never the genotype stream. Drives the real generator and color engine.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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
import { namesWithTwoCreams, noteWrongCreamName, sampledWithin } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Zweibrücker.txt');
// Equoria-j6cg4: 1,200,000 rolls, not 1,000,000. The tolerances are unchanged and hold four sampling deviations.
const rolls = 1200000;
const creamRolls = 40000;

const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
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

// Hard-coded targets in percent of all founders (see the header).
const targets = {
  gray: 15,
  chestnut: 25.37,
  bay: 40.73,
  sealBrown: 6.63,
  black: 11.84,
};
const shadeTargets = {
  'Standard Chestnut': 7.358,
  'Red Chestnut': 8.1192,
  'Light Chestnut': 2.791,
  'Golden Chestnut': 1.7761,
  'Dark Chestnut': 2.6641,
  'Liver Chestnut': 2.6641,
  'Standard Bay': 19.7872,
  'Golden Bay': 3.6344,
  'Mahogany Bay': 6.4611,
  'Blood Bay': 4.8458,
  'Copper Bay': 3.6344,
  'Honey Bay': 2.0191,
  'Nonfading Black': 5.9202,
  'Fading Black': 5.9202,
  'Wild Bay': 0.3493,
};
const sealBrownShadeTarget = 6.63 / 6;
// Within the Cream carriers (forced stream), percent.
const creamTargets = {
  'Classic Buckskin': 18.263,
  'Smoky Black': 11.9,
  'Golden Buckskin': 11.364,
  'Classic Palomino': 8.925,
  'Buttermilk Buckskin': 6.899,
  'Golden Palomino': 6.375,
  'Seal Buckskin': 6.664,
  'Copper Buckskin': 4.058,
  'Light Palomino': 3.825,
  'Dark Palomino': 3.06,
  'Chocolate Palomino': 2.04,
  'Isabella Palomino': 1.275,
  'Wild Buckskin': 0.351,
  gray: 15,
};

describe('Zweibrücker coat colors (Equoria-co79r)', () => {
  let profile;
  let breedName;
  const counts = new Map();
  const flags = new Set();
  const wrongCreamNames = new Set();
  let creamCarriers = 0;
  let creamHomozygous = 0;
  const creamStream = new Map();

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Zweibrücker.txt'));
    const rng = seededRng(20261221);
    const phenotypeRng = seededRng(20261222);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const copies = genotype.Cr_Cream.split('/').filter(allele => allele === 'Cr').length;
      creamCarriers += copies > 0 ? 1 : 0;
      creamHomozygous += copies > 1 ? 1 : 0;
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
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
      if (copies === 0) {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }

    // Forced-Cream stream: the seed's real profile with only the Cream weights replaced, so every other weight is the seed's.
    const forced = { ...profile, alleleWeights: { ...profile.alleleWeights, Cr_Cream: { 'n/Cr': 1 } } };
    const forcedRng = seededRng(20261223);
    const forcedPhenotypeRng = seededRng(20261224);
    for (let i = 0; i < creamRolls; i++) {
      const genotype = generateGenotype(forced, forcedRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, forcedPhenotypeRng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      const key = phenotype.colorName.endsWith('Grey') ? 'gray' : phenotype.colorName;
      creamStream.set(key, (creamStream.get(key) ?? 0) + 1);
    }
  }, 240000);

  const percent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const grayPercent = () =>
    ([...counts.keys()].filter(name => name.endsWith('Grey')).reduce((sum, name) => sum + counts.get(name), 0) /
      rolls) *
    100;
  const within = (value, target, tolerance) =>
    expect([value, Math.abs(value - target) < tolerance]).toEqual([value, true]);

  it('parses as the Zweibrücker seed', () => {
    expect(breedName).toBe('Zweibrücker');
  });

  it('seeds Cream at 0.005, a fifth of it with two copies, and nothing else new at the Cream locus', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino']);
  });

  it('rolls Cream in about 1 in 200 founders, with two copies in 1 in 1,000', () => {
    within((creamCarriers / rolls) * 100, 0.5, 0.05);
    within((creamHomozygous / rolls) * 100, 0.1, sampledWithin(0.1, rolls));
  });

  it('rolls no pattern flag, and no dun coat among starting horses', () => {
    expect([...flags]).toEqual([]);
    const known = new Set([...chestnutNames, ...bayNames, ...sealBrownNames, ...blackNames]);
    const unknown = [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'));
    expect(unknown).toEqual([]);
  });

  it('rolls gray 15, chestnut 25.37, bay 40.73, seal brown 6.63 and black 11.84 of the whole breed', () => {
    within(grayPercent(), targets.gray, 0.25);
    within(percent(chestnutNames), targets.chestnut, 0.25);
    within(percent(bayNames), targets.bay, 0.25);
    within(percent(sealBrownNames), targets.sealBrown, 0.25);
    within(percent(blackNames), targets.black, 0.25);
  });

  it('rolls every shade at its weight: chestnut, bay and black shades within 0.15 points of the whole breed', () => {
    for (const [name, target] of Object.entries(shadeTargets)) {
      within(percent([name]), target, name === 'Wild Bay' ? 0.05 : 0.15);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of seal brown', () => {
    for (const name of sealBrownNames) {
      within(percent([name]), sealBrownShadeTarget, 0.15);
    }
  });

  it('rolls the Cream carriers as Palomino, Buckskin, Smoky Black, Seal Buckskin or gray, at the base-color shares (forced stream)', () => {
    expect([...creamStream.keys()].sort()).toEqual(Object.keys(creamTargets).sort());
    for (const [name, target] of Object.entries(creamTargets)) {
      // 1 point at most, and never more than 4.2 sampling deviations, so a rare shade is really checked.
      const deviation = Math.sqrt((target * (100 - target)) / creamRolls);
      within(((creamStream.get(name) ?? 0) / creamRolls) * 100, target, Math.min(1, 4.2 * deviation));
    }
    const creamShare = names => (names.reduce((sum, name) => sum + (creamStream.get(name) ?? 0), 0) / creamRolls) * 100;
    const all = Object.keys(creamTargets);
    within(creamShare(all.filter(name => name.endsWith('Palomino'))), 25.5, 1);
    within(creamShare(all.filter(name => name.endsWith('Buckskin') && name !== 'Seal Buckskin')), 40.94, 1);
    within(creamShare(['Seal Buckskin']), 6.66, 1);
  });
});
