/**
 * Miyako horse coat colors (Equoria-eb5ja; D_Dun step Equoria-wif2f). The research (genotyping of 46 Miyako horses) gives bay 34/46
 * (74%), chestnut 10/46 (22%) and black 2/46 (4%); these are the game targets below (never shown to
 * players), as shares of the whole generated breed:
 *   Bay 74%        Standard 36.26, Golden 6.66, Blood 8.88, Copper 6.66, Mahogany 11.84, Honey 3.7, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *   Black 4%       Nonfading 3.08, Fading 0.92
 * The three add to 100, so there is no unknown share. The one roan-like chestnut and the dun-looking
 * wording are appearance evidence only: no roan or dun allele is added. Only the E and A loci vary (e/e
 * 0.22, a/a 4 / 78 = 0.0513 of the E/- horses); every other locus has one allowed pair, so no overlay or
 * pattern flag ever appears. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls
 * on its own: the engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and the last test proves every shade tolerance is smaller than the shift a 0.05 change
 * in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Black is 4 percent of the breed, too rare for 100k whole-breed rolls to meet that rule, so the black
 * shades are measured on their own stream: 400k real genotypes are rolled and the black ones (a/a, E
 * present) go through the real color engine. The chestnut shades (e/e) are measured the same way on
 * a third stream, as shares of the chestnut horses scaled to the 22 percent chestnut share. Phenotype rolls use a stream of their own.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Miyako horse.txt');
const rolls = 100000;
const blackRolls = 400000;
const chestnutRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies are At; At/a and At/At horses (0.07 + 0.0239 of all genotypes) are seal brown, the
// brown end of the researched bay share. A bay-based horse (E/- with an A copy) is 0.7539 of the
// 0.9487 that are not a/a, so the bay coats keep that fraction (bayKept) of each bay target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = (0.28 + 0.3832 + 0.1916) / 0.9487;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Bead Equoria-eb5ja: Black is 4 percent of the breed, Nonfading Black 3.08 and Fading Black 0.92, so the
// black horses split 3.08/4 and 0.92/4. Hard-coded from the bead, never read from the shadeBias table.
const blackShadeChecks = [
  { names: ['Nonfading Black'], key: 'standard', targetPercent: 3.08, tolerance: 0.008 },
  { names: ['Fading Black'], key: 'faded', targetPercent: 0.92, tolerance: 0.008 },
];

// Each shade check: the names counted, the target percent of the whole breed, the tolerance, the
// family and the shadeBias key whose weight sets it (the dark chestnut shade is one weight).
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: 36.26 * bayKept,
    tolerance: 0.5,
    family: 'Bay',
    key: 'standard',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Golden Bay'],
    percent: 6.66 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'light',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Blood Bay'],
    percent: 8.88 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'blood',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Copper Bay'],
    percent: 6.66 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'copper',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Mahogany Bay'],
    percent: 11.84 * bayKept,
    tolerance: 0.35,
    family: 'Bay',
    key: 'dark',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Honey Bay'],
    percent: 3.7 * bayKept,
    tolerance: 0.25,
    family: 'Bay',
    key: 'honey',
    familyPercent: 74 * bayKept,
  },
  {
    names: ['Standard Chestnut'],
    percent: 6.38,
    tolerance: 0.12,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: 22,
  },
  { names: ['Red Chestnut'], percent: 7.04, tolerance: 0.12, family: 'Chestnut', key: 'medium', familyPercent: 22 },
  { names: ['Light Chestnut'], percent: 2.42, tolerance: 0.12, family: 'Chestnut', key: 'light', familyPercent: 22 },
  { names: ['Golden Chestnut'], percent: 1.54, tolerance: 0.12, family: 'Chestnut', key: 'golden', familyPercent: 22 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 4.62,
    tolerance: 0.12,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: 22,
  },
];

describe('Miyako horse coat colors (Equoria-eb5ja)', () => {
  let profile;
  const counts = new Map();
  const blackCounts = new Map();
  const chestnutCounts = new Map();
  let chestnutHorses = 0;
  const flags = new Set();
  const dunPairs = new Map();
  let blackHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Miyako horse.txt'));
    const rng = seededRng(20261214470);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      dunPairs.set(genotype.D_Dun, (dunPairs.get(genotype.D_Dun) ?? 0) + 1);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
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
    // Black shades: their own seeded stream (black is 4 percent of the breed, too rare for 100k rolls).
    const blackRng = seededRng(20261215);
    for (let i = 0; i < blackRolls; i++) {
      const genotype = generateGenotype(profile, blackRng);
      if (genotype.A_Agouti === 'a/a' && genotype.E_Extension.includes('E')) {
        blackHorses++;
        const name = calculateBreedPhenotype(genotype, profile, blackRng).colorName;
        blackCounts.set(name, (blackCounts.get(name) ?? 0) + 1);
      }
    }
    // Chestnut shades: their own seeded stream, so each shade has enough rolls for a tight tolerance.
    const chestnutRng = seededRng(20261216);
    for (let i = 0; i < chestnutRolls; i++) {
      const genotype = generateGenotype(profile, chestnutRng);
      if (genotype.E_Extension === 'e/e') {
        chestnutHorses++;
        const name = calculateBreedPhenotype(genotype, profile, chestnutRng).colorName;
        chestnutCounts.set(name, (chestnutCounts.get(name) ?? 0) + 1);
      }
    }
  }, 180000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, chestnut and black coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay 74, chestnut 22 and black 4 at the targets', () => {
    near([...bayNames, ...sealBrownNames], 74, 0.3);
    near(sealBrownNames, 74 * (1 - bayKept), 0.3);
    near(chestnutNames, 22, 0.3);
    near(blackNames, 4, 0.2);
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
    expect(chestnutHorses).toBeGreaterThan(50000);
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      // Share of the chestnut horses on the chestnut stream, scaled to the 22 percent chestnut share of the breed.
      const observed = (names.reduce((sum, name) => sum + (chestnutCounts.get(name) ?? 0), 0) / chestnutHorses) * 22;
      expect([names, Math.abs(observed - percent) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls Nonfading and Fading Black at 77 and 23 percent of the black horses', () => {
    expect(blackHorses).toBeGreaterThan(10000);
    expect([...blackCounts.keys()].sort()).toEqual([...blackNames].sort());
    for (const { names, targetPercent, tolerance } of blackShadeChecks) {
      const observed = names.reduce((sum, name) => sum + (blackCounts.get(name) ?? 0), 0) / blackHorses;
      const expected = targetPercent / 4;
      expect([names, Math.abs(observed - expected) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key, scale) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed) - base) * scale);
      });
    };
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key, familyPercent))]).toEqual([
        names,
        true,
      ]);
    }
    for (const { names, tolerance, key } of blackShadeChecks) {
      expect([names, tolerance < Math.min(...shift(profile.shadeBias.Black, key, 1))]).toEqual([names, true]);
    }
  });

  // Equoria-wif2f (Q-DESK-682 B): Masuda 2026 found nd1 common (23 of 46 nd1/nd2); one 5-point step, never to the
  // quoted share. Old contract: D_Dun nd2/nd2 1.0. New: nd1/nd2 0.05, nd2/nd2 0.95. nd1/nd2 is not dun (q395), so
  // the color mix above is unchanged. Hard-coded: 0.05 of 100k rolls, sd 0.069 points, tolerance 0.3 (4.3 sd);
  // halving or doubling the weight moves the share 2.5 points and fails.
  it('rolls nd1/nd2 at 5 percent and nd2/nd2 at 95 percent, and never a dun copy or nd1/nd1', () => {
    expect([...dunPairs.keys()].sort()).toEqual(['nd1/nd2', 'nd2/nd2']);
    expect(Math.abs(((dunPairs.get('nd1/nd2') ?? 0) / rolls) * 100 - 5)).toBeLessThan(0.3);
    expect(Math.abs(((dunPairs.get('nd2/nd2') ?? 0) / rolls) * 100 - 95)).toBeLessThan(0.3);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd2': 0.05, 'nd2/nd2': 0.95 });
  });

  it('keeps the seed file to base color: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
