/**
 * Venezuelan Criollo horse coat colors (Equoria-89nld). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Gray 60%      every gray coat together (gray hides dun)
 *   Bayo 14%      the bead's "yellow phenotype, dilution unresolved", mapped to DUN (D/nd2): Bay Dun,
 *                 Grulla, Red Dun and Seal Dun together (owner question Q-DESK-736 queued)
 *   Bay 15%       Standard 7.35, Golden 1.35, Blood 1.8, Copper 1.35, Mahogany 2.4, Honey 0.75, Wild 0
 *   Chestnut 8%   Standard 2.32, Red 2.56, Light 0.88, Golden 0.56, Dark 1.2 + Liver 0.48
 *   Black 3%      Nonfading 2.31, Fading 0.69
 * The five add to 100: no unknown share. Seal brown (owner ruling Q-DESK-672, 20% At split) is counted
 * inside the Bay family: 16.8% of the 15 (2.52 of all horses) rolls as Seal Brown, so each named bay coat
 * keeps 83.2% of its bead share (bayKept). The only modifier on the seal brown base is Seal Dun, a dun
 * coat counted in Bayo; no roan, cream or other modifier is allowed. Dark Chestnut never rolls on its own
 * (the engine names it Liver Chestnut by genotype), so the two are counted together.
 *
 * Expected shares are hard-coded constants from the bead, never computed from the seed. Each sample has
 * its own genotype and phenotype streams: a family sample (100,000 rolls) and a shade sample (500,000
 * rolls). No shade tolerance exceeds 0.15 points; Black and Seal Brown shades use tighter tolerances
 * because a 0.05 change in their own weight moves them by only 0.033 / 0.103 points.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Venezuelan Criollo horse.txt');
const familyRolls = 100000;
const shadeRolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'];

// Hard-coded from the bead (Equoria-89nld).
const shares = { gray: 60, bayo: 14, bay: 15, chestnut: 8, black: 3 };
const sealBrownPercent = 2.52; // 16.8% of the bay 15 (At/At 0.0067 + At/a 0.1333 of the non-chestnut horses)
const bayKept = 0.832;
const sealShadePercent = sealBrownPercent / 7;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 7.35 * bayKept, family: 'Bay', key: 'standard', familyPercent: 15 * bayKept },
  { names: ['Golden Bay'], percent: 1.35 * bayKept, family: 'Bay', key: 'light', familyPercent: 15 * bayKept },
  { names: ['Blood Bay'], percent: 1.8 * bayKept, family: 'Bay', key: 'blood', familyPercent: 15 * bayKept },
  { names: ['Copper Bay'], percent: 1.35 * bayKept, family: 'Bay', key: 'copper', familyPercent: 15 * bayKept },
  { names: ['Mahogany Bay'], percent: 2.4 * bayKept, family: 'Bay', key: 'dark', familyPercent: 15 * bayKept },
  { names: ['Honey Bay'], percent: 0.75 * bayKept, family: 'Bay', key: 'honey', familyPercent: 15 * bayKept },
  { names: ['Standard Chestnut'], percent: 2.32, family: 'Chestnut', key: 'standard', familyPercent: 8 },
  { names: ['Red Chestnut'], percent: 2.56, family: 'Chestnut', key: 'medium', familyPercent: 8 },
  { names: ['Light Chestnut'], percent: 0.88, family: 'Chestnut', key: 'light', familyPercent: 8 },
  { names: ['Golden Chestnut'], percent: 0.56, family: 'Chestnut', key: 'golden', familyPercent: 8 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.68, family: 'Chestnut', key: 'dark', familyPercent: 8 },
  { names: ['Nonfading Black'], percent: 2.31, family: 'Black', key: 'standard', familyPercent: 3 },
  { names: ['Fading Black'], percent: 0.69, family: 'Black', key: 'faded', familyPercent: 3 },
  { names: ['Standard Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'standard' },
  { names: ['Dark Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'dark' },
  { names: ['Light Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'light' },
  { names: ['Sealskin'], percent: sealShadePercent, family: 'Seal Brown', key: 'sealskin' },
  { names: ['Black Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'black' },
  { names: ['Mahogany Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'mahogany' },
  { names: ['Chocolate Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'chocolate' },
].map(check => ({
  ...check,
  familyPercent: check.familyPercent ?? sealBrownPercent,
  tolerance: { Black: 0.03, 'Seal Brown': 0.09 }[check.family] ?? 0.15,
}));

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isRoan',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map();
  const flags = new Set();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, offList, rolls };
};

const grayNames = sample => [...sample.counts.keys()].filter(name => name.endsWith('Grey'));

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;

describe('Venezuelan Criollo horse coat colors (Equoria-89nld)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Venezuelan Criollo horse.txt'));
    family = roll(profile, familyRolls, 20261216, 20261217);
    shades = roll(profile, shadeRolls, 20261218, 20261219);
  }, 60000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 60, bayo (dun) 14, bay 15 (with seal brown), chestnut 8 and black 3', () => {
    nearTarget(family, grayNames(family), shares.gray, 0.3);
    nearTarget(family, dunNames, shares.bayo, 0.3);
    nearTarget(family, [...bayNames, ...sealBrownNames], shares.bay, 0.3);
    nearTarget(family, sealBrownNames, sealBrownPercent, 0.3);
    nearTarget(family, chestnutNames, shares.chestnut, 0.3);
    nearTarget(family, blackNames, shares.black, 0.3);
  });

  it('rolls each bay, chestnut, black and seal brown shade at its share of the whole breed (own larger stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(family.counts.has('Wild Bay')).toBe(false);
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls Seal Dun (the dun modifier on the seal brown base) and every dun coat', () => {
    for (const name of dunNames) {
      expect([name, (family.counts.get(name) ?? 0) > 0]).toEqual([name, true]);
    }
  });

  it('rolls only the named coats and the grays: no white, roan, cream, pinto or off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: only E, A, D and G vary, and the A split is the 20% At rule', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
    ]);
  });
});
