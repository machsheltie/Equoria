/**
 * Misaki horse coat colors (Equoria-0lhhk). The research (Kakoi et al., 99 Misaki horses) models
 * expected bay 79.2, black 12.9 and chestnut 8.0 from the E and A loci. These are model estimates,
 * so the bead rounds them to the game targets below (never observations, never shown to players),
 * as shares of the whole generated breed:
 *   Bay 79%        Standard 38.71, Golden 7.11, Blood 9.48, Copper 7.11, Mahogany 12.64, Honey 3.95, Wild 0
 *   Chestnut 8%    Standard 2.32, Red 2.56, Light 0.88, Golden 0.56, Dark 1.2 + Liver 0.48
 *   Black 13%      Nonfading 10.01, Fading 2.99
 * The three add to 100, so there is no unknown share. Only the E and A loci vary (e/e 0.08, a/a
 * 13 / 92 = 0.1413 of the E/- horses); every other locus has one allowed pair, so no overlay or
 * pattern flag ever appears. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls
 * on its own: the engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and the last test proves every shade tolerance is smaller than the shift a 0.05 change
 * in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Misaki horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At; At/a and At/At horses (0.07 + 0.0203 of all genotypes) are seal brown, the
// brown end of the researched bay share. A bay-based horse (E/- with an A copy) is 0.7684 of the
// 0.8587 that are not a/a, so the bay coats keep that fraction (bayKept) of each bay target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = (0.28 + 0.3256 + 0.1628) / 0.8587;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the target percent of the whole breed, the tolerance, the
// family and the shadeBias key whose weight sets it (the dark chestnut shade is one weight).
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: 38.71 * bayKept,
    tolerance: 0.5,
    family: 'Bay',
    key: 'standard',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Golden Bay'],
    percent: 7.11 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'light',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Blood Bay'],
    percent: 9.48 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'blood',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Copper Bay'],
    percent: 7.11 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'copper',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Mahogany Bay'],
    percent: 12.64 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'dark',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Honey Bay'],
    percent: 3.95 * bayKept,
    tolerance: 0.25,
    family: 'Bay',
    key: 'honey',
    familyPercent: 79 * bayKept,
  },
  {
    names: ['Standard Chestnut'],
    percent: 2.32,
    tolerance: 0.12,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: 8,
  },
  { names: ['Red Chestnut'], percent: 2.56, tolerance: 0.12, family: 'Chestnut', key: 'medium', familyPercent: 8 },
  { names: ['Light Chestnut'], percent: 0.88, tolerance: 0.12, family: 'Chestnut', key: 'light', familyPercent: 8 },
  { names: ['Golden Chestnut'], percent: 0.56, tolerance: 0.12, family: 'Chestnut', key: 'golden', familyPercent: 8 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 1.68,
    tolerance: 0.12,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: 8,
  },
  { names: ['Nonfading Black'], percent: 10.01, tolerance: 0.11, family: 'Black', key: 'standard', familyPercent: 13 },
  { names: ['Fading Black'], percent: 2.99, tolerance: 0.11, family: 'Black', key: 'faded', familyPercent: 13 },
];

describe('Misaki horse coat colors (Equoria-0lhhk)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Misaki horse.txt'));
    const rng = seededRng(20261214);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay 79, chestnut 8 and black 13 at the targets', () => {
    near([...bayNames, ...sealBrownNames], 79, 0.3);
    near(sealBrownNames, 79 * (1 - bayKept), 0.3);
    near(chestnutNames, 8, 0.15);
    near(blackNames, 13, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent, tolerance);
    }
  });

  it('rolls nonfading black 10.01 and fading black 2.99', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent, tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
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

  it('keeps the seed file to base color: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
