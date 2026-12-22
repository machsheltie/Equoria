/**
 * Strelets Arab coat colors (Equoria-l2w2d). The bead's targets (the extinct Strelets or
 * Streletskaya Arabian-type riding horse of the Striletsky stud, an Equoria reconstruction; game
 * estimates, never observations, never shown to players), as shares of the whole generated breed in
 * exclusive categories:
 *   Gray 76%      every gray coat together (silver-gray is gray, not a silver dilution)
 *   Bay 15%       Standard 7.35, Golden 1.35, Blood 1.8, Copper 1.35, Mahogany 2.4, Honey 0.75, Wild 0
 *   Chestnut 9%   Standard 2.61, Red 2.88, Light 0.99, Golden 0.63, Dark 1.35 + Liver 0.54
 * The bead has no Unknown share and no black, so the targets are used as given. Solved in order:
 * gray first (G/g 0.76; gray hides the base coat), then the E locus gives the bay : chestnut mix
 * 15 : 9 of the other 24 percent (e/e 9/24 = 0.375). The only agouti pairs are A/A, A/At and At/At,
 * so no black foal can occur even by breeding. No roan, dun, cream, pinto or leopard, so no
 * modifier coat exists on the seal brown base; breeding keeps any non-lethal genotype whose alleles
 * both belong to the breed, so two gray parents can foal a G/G gray; this test covers starting
 * horses only. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its
 * own: the engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Seal brown (owner ruling Q-DESK-672): 20 percent of the A copies are At, so At/At (0.04 of the
 * bay-based horses) shows as Seal Brown: 0.6 of every 100 horses, taken from inside the bead's bay
 * 15 (bay 15 = plain Bay 14.4 + Seal Brown 0.6). The seven seal brown shades are one seventh each.
 *
 * Seeded streams: the family shares (tolerance at most 0.3 points) and the shade shares (tolerance
 * at most 0.15 points, each below the shift a 0.05 change of that shade's own weight causes; the
 * seal brown shades 0.02) come from separate seeded samples, genotypes and phenotype shade rolls
 * each on their own stream. Expected shares are hard-coded from the bead and the ruling, never
 * computed from the seed file's tables.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Strelets Arab.txt');
const familyRolls = 200000;
const shadeRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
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

// Hard-coded from bead Equoria-l2w2d ("named shade targets are percentages of all generated
// horses"; family totals Gray 76, Bay 15, Chestnut 9) and the seal brown ruling (At/At 0.04 of the
// bay-based horses, so 0.96 of the bay target keeps a plain Bay name).
const beadShade = {
  'Standard Bay': 7.301,
  'Golden Bay': 1.341,
  'Blood Bay': 1.788,
  'Copper Bay': 1.341,
  'Mahogany Bay': 2.384,
  'Honey Bay': 0.745,
  'Standard Chestnut': 2.61,
  'Red Chestnut': 2.88,
  'Light Chestnut': 0.99,
  'Golden Chestnut': 0.63,
  'Dark Chestnut': 0.945,
  'Liver Chestnut': 0.945,
};
const bayTarget = 15;
const chestnutTarget = 9;
const grayTarget = 76;
const bayKept = 0.96;
const sealBrownShare = bayTarget * (1 - bayKept); // 0.6 of every 100 horses

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the
// family's percent of the whole breed. Tolerances are percent of the whole breed.
const shadeTolerance = 0.15;
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey' },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark' },
].map(check => ({ ...check, tolerance: shadeTolerance }));
const familyPercent = { Bay: bayTarget * bayKept, Chestnut: chestnutTarget };
const familyTotal = { Bay: bayTarget, Chestnut: chestnutTarget };
const shadePercent = ({ names, family }) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / familyTotal[family]) * familyPercent[family];
const sealShadeTolerance = 0.02;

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

describe('Strelets Arab coat colors (Equoria-l2w2d)', () => {
  let profile;
  let family;
  let shade;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Strelets Arab.txt'));
    family = rollBreed(profile, 20261215, 20261216, familyRolls);
    shade = rollBreed(profile, 20261217, 20261218, shadeRolls);
  }, 40000);

  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (sample, names, percent, tolerance) =>
    expect([names, Math.abs(share(sample, names) - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown and chestnut coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    for (const sample of [family, shade]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('rolls the families at the targets: gray 76, bay 15 (with seal brown), chestnut 9, and no black', () => {
    expect(Math.abs((family.grays / familyRolls) * 100 - grayTarget) < 0.3).toBe(true);
    near(family, [...bayNames, ...sealBrownNames], bayTarget, 0.3);
    near(family, chestnutNames, chestnutTarget, 0.3);
    near(family, sealBrownNames, sealBrownShare, 0.15);
    expect([...family.counts.keys()].filter(name => name.includes('Black') && !sealBrownNames.includes(name))).toEqual(
      [],
    );
  });

  it('rolls each bay shade at its target share of the whole breed (plain Bay is 0.96 of the bay 15)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Bay')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the 0.6 seal brown share', () => {
    for (const name of sealBrownNames) {
      near(shade, [name], sealBrownShare / 6, sealShadeTolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shade.counts.has('Wild Bay')).toBe(true);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their target share of the whole breed (Dark and Liver together 1.89)', () => {
    for (const check of shadeChecks.filter(c => c.family === 'Chestnut')) {
      near(shade, check.names, shadePercent(check), check.tolerance);
    }
  });

  it('keeps every shade tolerance at most 0.15 and smaller than the shift a 0.05 change in its own weight causes', () => {
    const percents = { Bay: familyPercent.Bay, Chestnut: familyPercent.Chestnut, 'Seal Brown': sealBrownShare };
    const checks = [
      ...shadeChecks.map(c => ({ ...c, label: c.names.join('+') })),
      ...['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(key => ({
        family: 'Seal Brown',
        key,
        tolerance: sealShadeTolerance,
        label: `Seal Brown ${key}`,
      })),
    ];
    for (const { label, tolerance, family: familyName, key } of checks) {
      const weights = profile.shadeBias[familyName];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * percents[familyName];
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * percents[familyName] - base);
      });
      expect([label, tolerance <= 0.15 && tolerance < Math.min(...shifts)]).toEqual([label, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair (agouti: bay and seal brown)', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
