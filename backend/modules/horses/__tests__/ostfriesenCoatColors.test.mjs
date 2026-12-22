/**
 * Ostfriesen founder colors (Equoria-br6eq, Q-DESK-965 A). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Rn_Roan rn/rn 0.97, Rn/rn 0.03 (classic Roan 3% of founders that were not Grey).
 * New contract: no starter Ostfriesen is roan: rn/rn 1, Rn/rn 0. Rn/rn stays an allowed pair and the Red Roan and Blue Roan shade sets
 * stay, so a foal of an existing roan Ostfriesen can still be roan. Grey and every other weight are unchanged.
 *
 * Expected shares are hard-coded percents of the whole breed, worked by hand from the weights (E e/e 0.30, E/e 0.42, E/E 0.28; Agouti
 * black 0.30, Bay 0.6048, Seal Brown 0.0952; Grey 0.12) and, for the names the engine picks from the genotype (the Grey names over the 54 E x
 * Agouti x Dun combinations at G/g; Dark against Liver Chestnut over the 18 chestnut Agouti x Dun combinations), enumerated by script,
 * never read from the seed under test. Chestnut splits
 * Light 30 / Red 40 / Dark 23.3496 / Liver 6.6504 of the family, Bay Standard 40 / Golden 30 / Mahogany 30, Black 50 / 50, Seal Brown one sixth
 * each. Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family; no
 * check reaches a cap, so every measured multiple is 4.20.
 *
 * Coverage table (every family with a shadeBias entry that a founder can roll, plus Grey; shares of the whole breed; one stream of 1.5M
 * founders, seed 20269650; tolerances in points; computed by script):
 *   family (shadeBias)  founder share  tolerance                                                                   sd multiple
 *   Chestnut            26.4000%       Light 0.0926, Red 0.1054, Dark 0.0825, Liver 0.0450; family 0.1512            4.20
 *   Bay                 37.2557%       Standard 0.1221, Golden and Mahogany 0.1081; family 0.1658                    4.20
 *   Black               18.4800%       each name 0.0993; family 0.1331                                               4.20
 *   Seal Brown           5.8643%       each of 7 shades (0.8378%) 0.0313; family 0.0806                              4.20
 *   Grey (no shadeBias) 12.0000%       White 0.0651, Dapple 0.0580, Rose 0.0575, Light Dapple 0.0329,               4.20
 *                                      Steel 0.0324, Fleabitten 0.0260; family 0.1114
 *   genotypes           e/e 30%, E/e 42%, E/E 28%, G/g 12%: 0.1571, 0.1693, 0.1540, 0.1114; rn/rn 100% exact         4.20
 *   Red Roan, Blue Roan  0%            founders: Rn/rn count 0 and no Roan name (exact); foals of carriers checked below
 * Worst deviation of any share or genotype check over five other seed offsets (+11, +22, +33, +44, +55): 1.30, 1.89, 2.11, 1.58 and 2.40
 * sampling deviations (Rose Grey, offset 55), against a limit of 4.2; the committed seed peaks at 2.31 (Light Seal Brown).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Ostfriesen.txt');
const rolls = 1500000;
const wholeSeed = 20269650;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = percent => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / rolls) * 100;
};
const shareTolerance = (percent, cap) => Math.min(cap, sigmas * sampleDeviation(percent));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const greyNames = ['Dapple Grey', 'White Grey', 'Rose Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];
const patternFlags = [
  'isRoan',
  'isAppaloosa',
  'isWhite',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'hasTobiano',
];

// Equoria-br6eq: percent of the whole breed, hard-coded (worked by hand, Grey names by script; see the header).
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 2.904 },
  { names: ['Red Chestnut'], percent: 8.448 },
  { names: ['Dark Chestnut'], percent: 2.772 },
  { names: ['Liver Chestnut'], percent: 2.772 },
  { names: ['Standard Chestnut'], percent: 7.656 },
  { names: ['Golden Chestnut'], percent: 1.848 },
  { names: ['Standard Bay'], percent: 18.0998 },
  { names: ['Golden Bay'], percent: 3.3244 },
  { names: ['Mahogany Bay'], percent: 5.9101 },
  { names: ['Blood Bay'], percent: 4.4326 },
  { names: ['Copper Bay'], percent: 3.3244 },
  { names: ['Honey Bay'], percent: 1.8469 },
  { names: ['Wild Bay'], percent: 0.3174 },
  { names: ['Nonfading Black'], percent: 9.24 },
  { names: ['Fading Black'], percent: 9.24 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9774 })),
  { names: ['White Grey'], percent: 1.3333 },
  { names: ['Dapple Grey'], percent: 2.6667 },
  { names: ['Rose Grey'], percent: 4 },
  { names: ['Light Dapple Grey'], percent: 1.3333 },
  { names: ['Steel Grey'], percent: 1.3333 },
  { names: ['Fleabitten Grey'], percent: 1.3333 },
];
const familyTargets = [
  { label: 'Chestnut (visible, after Grey)', names: chestnutNames, percent: 26.4 },
  { label: 'Bay', names: bayNames, percent: 37.25568 },
  { label: 'Seal Brown', names: sealNames, percent: 5.86432 },
  { label: 'Black', names: blackNames, percent: 18.48 },
  { label: 'Grey', names: greyNames, percent: 12 },
];
const genotypeTargets = [
  { key: 'e/e', percent: 30 },
  { key: 'E/e', percent: 42 },
  { key: 'E/E', percent: 28 },
  { key: 'G/g', percent: 12 },
];

describe('Ostfriesen coat colors (Equoria-br6eq)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const flags = new Set();
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Ostfriesen.txt'));
    const rng = seededRng(wholeSeed);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotype.E_Extension);
      bump(genotype.G_Gray);
      bump(genotype.Rn_Roan);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 600000);

  const near = (names, percent, cap) => {
    const share = (names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / rolls) * 100;
    expect([names, Math.abs(share - percent) < shareTolerance(percent, cap)]).toEqual([names, true]);
  };

  it('reads its own seed file and only listed genotypes roll', () => {
    expect(breedName).toBe('Ostfriesen');
    expect(offList).toBe(0);
  });

  it('takes Roan out of the founder draw only: rn/rn 1, Rn/rn 0, the pair and its shade sets stay for foals', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.shadeBias['Red Roan']).toEqual({ light: 0.45, standard: 0.35, dark: 0.2 });
    expect(profile.shadeBias['Blue Roan']).toEqual({ light: 0.4, standard: 0.4, dark: 0.2 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
  });

  it('rolls no roan founder', () => {
    expect(genotypeCounts['rn/rn']).toBe(rolls);
    expect(genotypeCounts['Rn/rn'] ?? 0).toBe(0);
    expect([...shadeCounts.keys()].filter(name => name.includes('Roan'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls only the named coats, and every one of them', () => {
    const known = shadeTargets.flatMap(target => target.names);
    expect([...shadeCounts.keys()].sort()).toEqual([...known].sort());
  });

  it('rolls every coat name, each seal brown shade included, within its own tolerance', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family and genotype share within tolerance', () => {
    for (const { names, percent } of familyTargets) {
      near(names, percent, familyCap);
    }
    for (const { key, percent } of genotypeTargets) {
      const share = ((genotypeCounts[key] ?? 0) / rolls) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, familyCap)]).toEqual([key, true]);
    }
  });

  // Equoria-br6eq: existing roan horses keep their genes. Foals go through the real inheritance path with the new profile.
  it.each([
    ['one roan parent', 'rn/rn', 50],
    ['two roan parents', 'Rn/rn', 75],
  ])('a foal of %s can still be roan', (_, damRoan, percent) => {
    const rng = seededRng(20269651);
    const parent = { ...generateGenotype(profile, rng), E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'g/g' };
    const foals = 100000;
    let roan = 0;
    for (let i = 0; i < foals; i++) {
      const foal = inheritColorGenotype({ ...parent, Rn_Roan: 'Rn/rn' }, { ...parent, Rn_Roan: damRoan }, profile, rng);
      const phenotype = calculateBreedPhenotype(foal, profile, rng);
      expect(phenotype.colorName.includes('Roan')).toBe(phenotype.isRoan);
      roan += phenotype.isRoan ? 1 : 0;
    }
    expect(Math.abs((roan / foals) * 100 - percent)).toBeLessThan(0.7);
  });
});
