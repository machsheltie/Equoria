/**
 * Welara coat colors (Equoria-9t0au). The bead's targets (game estimates, never observations,
 * never shown to players), as shares of the whole generated breed in exclusive categories:
 *   Bay 35%        Standard 17.15, Golden 3.15, Blood 4.2, Copper 3.15, Mahogany 5.6, Honey 1.75, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Gray 21%       every gray coat together
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Palomino 4%    Classic 1.4, Golden 1, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Roan 2%        every roan coat together
 * Solved in order: gray (G/g 0.21), roan (Rn/rn 0.0253 = 2 / 79 of the non-gray horses), then the E
 * and A loci and cream (n/Cr 0.118) on the remaining 77 percent. No tobiano, dun, splash, sabino,
 * frame or leopard. Breeding keeps any non-lethal genotype whose alleles both belong to the breed,
 * so two grays can foal a G/G, two roans an Rn/Rn and two cream carriers a Cr/Cr; this test covers
 * starting horses only. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls
 * on its own: the engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Seal brown (owner ruling Q-DESK-672): 20 percent of the A copies are At, so At/At 0.0224 and
 * At/a 0.048 of the E/- horses show as Seal Brown (0.088 of the bay-based horses): 3.08 of every
 * 100 horses, taken from inside the bay target (35 = bay 31.91 + seal brown 3.08), and cream on it
 * is Seal Buckskin (0.41, inside the buckskin family). The modifiers on the seal brown base are
 * named and counted here: Seal Buckskin (cream on At) and Seal Brown Roan (roan on At); a roan
 * keeps the roan category whatever its base, so the roan family holds Bay Roan, Blue Roan, Red
 * Roan, Buckskin Roan, Palomino Roan and Seal Brown Roan. The seal brown shades are the seven
 * shade names at one seventh of the seal share each.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino
 * : buckskin follows chestnut : bay (about 1 : 1.4) and the bead's palomino 4 / buckskin 4 cannot
 * both be hit. The least-squares fit (e/e 0.356, a/a 0.2, n/Cr 0.118) gives, as constants below,
 * palomino 3.23 (target 4, short 0.77), buckskin 4.68 (target 4, over 0.68), chestnut 24.18,
 * bay 34.99 and black 9.92 (plain Nonfading 6.74 + Fading 2.01, plus Smoky Black 1.17, which is
 * counted in the black family). The bead's shade splits are applied to those fitted family shares.
 *
 * Seeded streams: the family shares (tolerance at most 0.3 points) and the shade shares (tolerance
 * at most 0.15 points, each below the shift a 0.05 change of that shade's own weight causes) come
 * from separate seeded samples, genotypes and phenotype shade rolls each on their own stream.
 * Expected shares are hard-coded from the bead, never computed from the seed file's tables.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Welara.txt');
const familyRolls = 100000;
const shadeRolls = 300000;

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
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan', 'Buckskin Roan', 'Palomino Roan'];

// Fitted family shares of the whole breed (e/e 0.356, a/a 0.2, n/Cr 0.118 on the 77.0 percent that is
// neither gray nor roan); hard-coded from the fit, never read from the seed file.
const bayKept = 0.912; // share of the bay-based horses that keep a plain Bay name (the rest are Seal Brown)
const bayFamily = 34.99; // Bay plus Seal Brown
const sealBrownShare = 3.08;
const sealBuckskinShare = 0.41;
const chestnutFamily = 24.18;
const plainBlackFamily = 8.75;
const smokyBlack = 1.17;
const palominoFamily = 3.23;
const buckskinFamily = 4.68; // Buckskin plus Seal Buckskin

// Hard-coded targets from bead Equoria-9t0au ("Equoria profile targets": named shade targets are
// percentages of all generated horses) and the bead's family totals (Bay 35, Chestnut 24, Black 10,
// Palomino 4, Buckskin 4). Expected shares are built from these numbers, never from the table under test.
const beadShade = {
  'Standard Bay': 17.15,
  'Golden Bay': 3.15,
  'Blood Bay': 4.2,
  'Copper Bay': 3.15,
  'Mahogany Bay': 5.6,
  'Honey Bay': 1.75,
  'Standard Chestnut': 6.96,
  'Red Chestnut': 7.68,
  'Light Chestnut': 2.64,
  'Golden Chestnut': 1.68,
  'Dark Chestnut': 3.6,
  'Liver Chestnut': 1.44,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
  'Classic Palomino': 1.4,
  'Golden Palomino': 1,
  'Light Palomino': 0.6,
  'Dark Palomino': 0.48,
  'Chocolate Palomino': 0.32,
  'Isabella Palomino': 0.2,
  'Classic Buckskin': 1.8,
  'Golden Buckskin': 1.12,
  'Buttermilk Buckskin': 0.68,
  'Copper Buckskin': 0.4,
};
const beadFamilyTotal = { Bay: 35, Chestnut: 24, Black: 10, Palomino: 4, Buckskin: 4 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the tolerance (percent of the whole breed), the family, the
// shadeBias key whose weight sets it, and the family's fitted percent of the whole breed.
const bayPlain = bayFamily * bayKept;
const buckskinPlain = buckskinFamily * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], tolerance: 0.15, family: 'Bay', key: 'standard', familyPercent: bayPlain },
  { names: ['Golden Bay'], tolerance: 0.15, family: 'Bay', key: 'light', familyPercent: bayPlain },
  { names: ['Blood Bay'], tolerance: 0.15, family: 'Bay', key: 'blood', familyPercent: bayPlain },
  { names: ['Copper Bay'], tolerance: 0.15, family: 'Bay', key: 'copper', familyPercent: bayPlain },
  { names: ['Mahogany Bay'], tolerance: 0.15, family: 'Bay', key: 'dark', familyPercent: bayPlain },
  { names: ['Honey Bay'], tolerance: 0.15, family: 'Bay', key: 'honey', familyPercent: bayPlain },
  { names: ['Standard Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'standard', familyPercent: chestnutFamily },
  { names: ['Red Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'medium', familyPercent: chestnutFamily },
  { names: ['Light Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'light', familyPercent: chestnutFamily },
  { names: ['Golden Chestnut'], tolerance: 0.15, family: 'Chestnut', key: 'golden', familyPercent: chestnutFamily },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    tolerance: 0.15,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFamily,
  },
  { names: ['Nonfading Black'], tolerance: 0.09, family: 'Black', key: 'standard', familyPercent: plainBlackFamily },
  { names: ['Fading Black'], tolerance: 0.09, family: 'Black', key: 'faded', familyPercent: plainBlackFamily },
  { names: ['Classic Palomino'], tolerance: 0.07, family: 'Palomino', key: 'standard', familyPercent: palominoFamily },
  { names: ['Golden Palomino'], tolerance: 0.07, family: 'Palomino', key: 'golden', familyPercent: palominoFamily },
  { names: ['Light Palomino'], tolerance: 0.07, family: 'Palomino', key: 'light', familyPercent: palominoFamily },
  { names: ['Dark Palomino'], tolerance: 0.07, family: 'Palomino', key: 'dark', familyPercent: palominoFamily },
  {
    names: ['Chocolate Palomino'],
    tolerance: 0.07,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: palominoFamily,
  },
  { names: ['Isabella Palomino'], tolerance: 0.07, family: 'Palomino', key: 'isabella', familyPercent: palominoFamily },
  { names: ['Classic Buckskin'], tolerance: 0.08, family: 'Buckskin', key: 'standard', familyPercent: buckskinPlain },
  { names: ['Golden Buckskin'], tolerance: 0.08, family: 'Buckskin', key: 'golden', familyPercent: buckskinPlain },
  { names: ['Buttermilk Buckskin'], tolerance: 0.08, family: 'Buckskin', key: 'cream', familyPercent: buckskinPlain },
  { names: ['Copper Buckskin'], tolerance: 0.08, family: 'Buckskin', key: 'copper', familyPercent: buckskinPlain },
];

const rollBreed = (profile, genotypeSeed, phenotypeSeed, rolls) => {
  const rng = seededRng(genotypeSeed);
  const shadeRng = seededRng(phenotypeSeed);
  const counts = new Map();
  const flags = new Set();
  let offList = 0;
  let grays = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (const flag of [
      'isAppaloosa',
      'isWhite',
      'isBrindle',
      'hasTobiano',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.isGrey) {
      grays++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, offList, grays, rolls };
};

describe('Welara coat colors (Equoria-9t0au)', () => {
  let profile;
  let family;
  let shade;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Welara.txt'));
    family = rollBreed(profile, 20261215, 20261216, familyRolls);
    shade = rollBreed(profile, 20261217, 20261218, shadeRolls);
  }, 60000);

  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (sample, names, percent, tolerance) =>
    expect([names, Math.abs(share(sample, names) - percent) < tolerance]).toEqual([names, true]);
  const shadePercent = ({ names, family: familyName, familyPercent }) => beadShare(names, familyName) * familyPercent;

  it('rolls only the named coats, the grays and the roans, with no other pattern or overlay flags', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...roanNames,
      'Seal Buckskin',
    ]);
    for (const sample of [family, shade]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('rolls gray at 21 and roan at 2 of the whole breed', () => {
    expect(Math.abs((family.grays / familyRolls) * 100 - 21) < 0.3).toBe(true);
    near(family, roanNames, 2, 0.1);
    // the seal brown base is a roan base too: Seal Brown Roan is rolled, named and counted here
    expect(shade.counts.get('Seal Brown Roan') ?? 0).toBeGreaterThan(0);
  });

  it('rolls bay (with seal brown), chestnut and black at the fitted shares', () => {
    near(family, [...bayNames, ...sealBrownNames], bayFamily, 0.3);
    near(family, sealBrownNames, sealBrownShare, 0.3);
    near(family, chestnutNames, chestnutFamily, 0.3);
    near(family, blackNames, plainBlackFamily + smokyBlack, 0.3);
    near(family, ['Smoky Black'], smokyBlack, 0.15);
  });

  it('rolls the cream coats at the fit: palomino 3.23 (target 4) and buckskin 4.68 (target 4)', () => {
    near(family, palominoNames, palominoFamily, 0.2);
    near(family, [...buckskinNames, 'Seal Buckskin'], buckskinFamily, 0.2);
    near(family, ['Seal Buckskin'], sealBuckskinShare, 0.1);
  });

  // The documented cost (owner question Q-DESK-740, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 35, bayFamily, -0.01],
    ['chestnut', 24, chestnutFamily, 0.18],
    ['black with Smoky Black', 10, plainBlackFamily + smokyBlack, -0.08],
    ['palomino', 4, palominoFamily, -0.77],
    ['buckskin with Seal Buckskin', 4, buckskinFamily, 0.68],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-740): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Bay')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls each of the seven seal brown shades at one seventh of the seal brown share', () => {
    for (const name of sealBrownNames) {
      // A 0.05 change of one seal shade weight moves its share by about 0.12 points, so 0.1 is tight.
      near(shade, [name], sealBrownShare / 7, 0.1);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(shade.counts.has('Wild Bay')).toBe(false);
    expect(family.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares (targets 6.96, 7.68, 2.64, 1.68, Dark and Liver 5.04 of 24)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Chestnut')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the plain black shades 7.7 : 2.3 of the 10, less the Smoky Black cream takes', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Black')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the palomino shades at the fit (bead splits 1.4, 1, 0.6, 0.48, 0.32, 0.2 of 4)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Palomino')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls the buckskin shades at the fit (bead splits 1.8, 1.12, 0.68, 0.4 of 4)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Buckskin')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes, and at most 0.15', () => {
    for (const { names, tolerance, family: familyName, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[familyName];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance <= 0.15 && tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray and roan: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.A_Agouti).toContain('At/a');
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Palomino',
      'Seal Brown',
    ]);
  });
});
