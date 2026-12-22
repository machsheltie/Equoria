/**
 * Canadian Warmblood coat colors (Equoria-bvi6j). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 49%       Standard 24.01, Golden 4.41, Blood 5.88, Copper 4.41, Mahogany 7.84, Honey 2.45, Wild 0
 *   Chestnut 24%  Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Black 14%     Nonfading 10.78, Fading 3.22
 *   Gray 13%      every gray coat together (no white-gene or cream coats are seeded)
 * Solved in order: gray (G/g 0.13), then the E and A loci on the other 87 percent: e/e = 24/87 is
 * chestnut, a/a = 14/63 of the E-bearing horses is black, A/- is bay. No dun, cream, roan or pinto
 * among starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the
 * breed, so two gray parents can foal a G/G (an ordinary gray); this test covers starting horses only.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): the bay breed carries seal brown. 20% of the
 * A copies are At, so about 13.83% of the bay share (At/At 0.012 and At/a 0.0956 of the A/- 0.7778)
 * rolls as seal brown, counted inside bay (about 6.78 of the 49); the other bay coats keep the rest.
 *
 * Dark Chestnut never rolls on its own: the engine names the dark shade Dark or Liver by genotype,
 * so the two are tested together. Wild Bay has no shade weight, so it never rolls.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and a test proves every shade tolerance is smaller than the shift a 0.05 change in
 * that shade's own weight would cause. Shades are measured on the non-gray horses of their own seeded
 * streams (genotypes, then phenotypes) as shares of their family; the phenotype rolls of the
 * whole-breed sample use a stream of their own too.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Canadian Warmblood.txt');
const rolls = 100000;
const shadeRolls = 300000;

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
const blackNames = ['Nonfading Black', 'Fading Black'];

// (At/At 0.012 + At/a 0.0956) / A/- 0.7778 of the bay horses are seal brown; bay is 49 of the whole.
const sealShare = (0.012 + 0.0956) / 0.7778;

// Hard-coded targets from bead Equoria-bvi6j ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 49, Chestnut 24, Black 14).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 23.8043,
  'Golden Bay': 4.3722,
  'Blood Bay': 5.8296,
  'Copper Bay': 4.3722,
  'Mahogany Bay': 7.7728,
  'Honey Bay': 2.429,
  'Standard Chestnut': 6.96,
  'Red Chestnut': 7.68,
  'Light Chestnut': 2.64,
  'Golden Chestnut': 1.68,
  'Dark Chestnut': 2.52,
  'Liver Chestnut': 2.52,
  'Nonfading Black': 10.78,
  'Fading Black': 3.22,
};
const beadFamilyTotal = { Bay: 49, Chestnut: 24, Black: 14 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Shade checks on the non-gray streams, as shares of their own family. The expected share is the
// shadeBias weight over the family total (bay: the non-seal bay coats).
const bayShadeChecks = [
  { names: ['Standard Bay'], key: 'standard' },
  { names: ['Golden Bay'], key: 'light' },
  { names: ['Blood Bay'], key: 'blood' },
  { names: ['Copper Bay'], key: 'copper' },
  { names: ['Mahogany Bay'], key: 'dark' },
  { names: ['Honey Bay'], key: 'honey' },
].map(check => ({ ...check, family: 'Bay', tolerance: 0.01 }));
const chestnutShadeChecks = [
  { names: ['Standard Chestnut'], key: 'standard' },
  { names: ['Red Chestnut'], key: 'medium' },
  { names: ['Light Chestnut'], key: 'light' },
  { names: ['Golden Chestnut'], key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], key: 'dark' },
].map(check => ({ ...check, family: 'Chestnut', tolerance: 0.01 }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], key: 'standard', family: 'Black', tolerance: 0.01 },
  { names: ['Fading Black'], key: 'faded', family: 'Black', tolerance: 0.01 },
];

describe('Canadian Warmblood coat colors (Equoria-bvi6j)', () => {
  let profile;
  const counts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Canadian Warmblood.txt'));
    const rng = seededRng(20261221);
    const phenotypeRng = seededRng(20261222);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, phenotypeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Shades: their own seeded streams, non-gray horses only (gray hides the base coat).
    const genotypeRng = seededRng(20261223);
    const shadePhenotypeRng = seededRng(20261224);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      if (genotype.G_Gray === 'g/g') {
        const name = calculateBreedPhenotype(genotype, profile, shadePhenotypeRng).colorName;
        shadeCounts.set(name, (shadeCounts.get(name) ?? 0) + 1);
      }
    }
  }, 240000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const shadeTotal = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0);
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only bay, seal brown, chestnut, black and gray coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(grayNames().length).toBeGreaterThan(0);
  });

  it('rolls bay 49 (seal brown inside it), chestnut 24, black 14 and gray 13 of the whole breed', () => {
    near([...bayNames, ...sealBrownNames], 49, 0.3);
    near(chestnutNames, 24, 0.3);
    near(blackNames, 14, 0.3);
    near(grayNames(), 13, 0.25);
  });

  it('rolls seal brown as about 13.83 percent of the bay share, in all six shades', () => {
    near(sealBrownNames, 49 * sealShare, 0.2);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('never rolls a dominant white or cream-diluted white coat (grays only; the engine names the gray shade by genotype)', () => {
    expect([...counts.keys()].filter(name => /cremello|perlino|dominant white|^white$/i.test(name))).toEqual([]);
    expect(flags.has('isWhite')).toBe(false);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(shadeCounts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each bay shade at its weight over the family total (non-seal bay coats)', () => {
    const family = shadeTotal(bayNames);
    expect(family).toBeGreaterThan(100000);
    for (const { names, family: familyName, tolerance } of bayShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls each chestnut shade at its weight over the family total (Dark and Liver together)', () => {
    const family = shadeTotal(chestnutNames);
    expect(family).toBeGreaterThan(60000);
    for (const { names, family: familyName, tolerance } of chestnutShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls Nonfading and Fading Black at 77 and 23 percent of the black horses', () => {
    const family = shadeTotal(blackNames);
    expect(family).toBeGreaterThan(30000);
    for (const { names, family: familyName, tolerance } of blackShadeChecks) {
      const observed = shadeTotal(names) / family;
      const expected = beadShare(names, familyName);
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs(changed / (total - weights[key] + changed) - base);
      });
    };
    for (const { names, tolerance, family, key } of [...bayShadeChecks, ...chestnutShadeChecks, ...blackShadeChecks]) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key))]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
