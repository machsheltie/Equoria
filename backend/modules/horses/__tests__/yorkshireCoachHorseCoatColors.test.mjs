/**
 * Yorkshire Coach Horse coat colors (Equoria-in9yu). The bead's targets (game estimates for an Equoria
 * reconstruction of a historic population, never observations, never shown to players), as shares of the
 * whole generated breed:
 *   Bay 86%        Standard 32.68, Golden 4.3, Blood 8.6, Copper 6.02, Mahogany 30.96, Honey 3.44, Wild 0
 *   Brown 14%      the bead's "Brown (type unresolved)", mapped to Seal Brown (owner ruling Q-DESK-672)
 * The two add to 100 in the bead: no unknown share, no chestnut (E/E only). Seal Brown is At/At and At/a
 * under the 20% At split (At/At 0.04 of the A/A copies, At/a 0.2 of the A/a copies); with original A/A 0.375 and
 * A/a 0.625 the rule reaches exactly 14, so no owner question is needed. The bead has no Seal Brown shade
 * targets: all six are 1/6 of 14 = 2.3333 (ruling, 0.167 each). No roan, dun, cream or other modifier is
 * allowed, so no modifier coat on the seal brown base exists.
 *
 * Expected shares are hard-coded constants from the bead, never computed from the seed. Each
 * sample has its own genotype and phenotype streams: a family sample (100,000 rolls) and a shade
 * sample (500,000 rolls), so no shade tolerance exceeds 0.15 points.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: no a/a, so Black
 * comes in foals only. New contract: no color comes in foals only, so a/a rolls at 0.005; Bay is 85.57, Seal Brown 13.93
 * and Black 0.5 of the breed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yorkshire Coach Horse.txt');
const familyRolls = 100000;
// Equoria-j6cg4: 1,600,000 shade rolls, not 500,000. The 0.15 tolerance is unchanged and now holds four sampling
// deviations for the largest shade.
const shadeRolls = 1600000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];

// Hard-coded from the bead (Equoria-in9yu).
// Since Equoria-dklvd.2 both make room for black.
const shares = { bay: 85.57, sealBrown: 13.93, black: 0.5 };
const blackNames = ['Nonfading Black', 'Fading Black'];
const blackShadePercent = 0.25;
// A rare coat is checked within 4.2 sampling deviations of its own share.
const rareTolerance = (percent, rolls) => 4.2 * 100 * Math.sqrt(((percent / 100) * (1 - percent / 100)) / rolls);
// Wild Bay (A+) is counted inside bay and has no shade weight, so the six weighted shades share the rest of bay.
const wildBay = 0.74;
const shadedBay = 84.83;
const sealShadePercent = 13.93 / 6;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 32.2354, family: 'Bay', key: 'standard', familyPercent: shadedBay },
  { names: ['Golden Bay'], percent: 4.2415, family: 'Bay', key: 'light', familyPercent: shadedBay },
  { names: ['Blood Bay'], percent: 8.483, family: 'Bay', key: 'blood', familyPercent: shadedBay },
  { names: ['Copper Bay'], percent: 5.9381, family: 'Bay', key: 'copper', familyPercent: shadedBay },
  { names: ['Mahogany Bay'], percent: 30.5388, family: 'Bay', key: 'dark', familyPercent: shadedBay },
  { names: ['Honey Bay'], percent: 3.3932, family: 'Bay', key: 'honey', familyPercent: shadedBay },
  { names: ['Standard Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'standard' },
  { names: ['Dark Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'dark' },
  { names: ['Light Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'light' },
  { names: ['Black Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'black' },
  { names: ['Mahogany Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'mahogany' },
  { names: ['Chocolate Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'chocolate' },
].map(check => ({
  ...check,
  familyPercent: check.familyPercent ?? 13.93,
  tolerance: 0.15,
}));

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isGrey',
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

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;

describe('Yorkshire Coach Horse coat colors (Equoria-in9yu)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yorkshire Coach Horse.txt'));
    family = roll(profile, familyRolls, 20261214, 20261215);
    shades = roll(profile, shadeRolls, 20261216, 20261217);
  }, 300000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls bay 85.57, seal brown 13.93 (the bead brown) and black 0.5', () => {
    nearTarget(family, bayNames, shares.bay, 0.3);
    nearTarget(family, sealBrownNames, shares.sealBrown, 0.3);
    nearTarget(family, blackNames, shares.black, rareTolerance(shares.black, familyRolls));
  });

  it('rolls each bay and seal brown shade at its share of the whole breed (own larger stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls each black shade at its own rare share', () => {
    for (const name of blackNames) {
      nearTarget(shades, [name], blackShadePercent, rareTolerance(blackShadePercent, shadeRolls));
    }
  });

  it('rolls Wild Bay from the A+ allele at its small share, not from a shade weight', () => {
    nearTarget(shades, ['Wild Bay'], wildBay, 0.05);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only bay, seal brown and the rare black: no white, gray, roan, dun, pinto or off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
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

  it('keeps the seed file honest: only A varies (E is fixed at E/E, so no chestnut), and the A split is the 20% At rule', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'A_Agouti') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(
      ['A/A', 'A/At', 'A/a', 'At/At', 'At/a', 'A+/A', 'A+/A+', 'A+/At', 'A+/a', 'a/a'].sort(),
    );
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Seal Brown']);
  });
});
