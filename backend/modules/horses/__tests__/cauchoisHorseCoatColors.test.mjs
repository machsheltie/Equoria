/**
 * Cauchois horse coat colors (Equoria-dyf1d). The bead's targets (game estimates for a historical
 * reconstruction; never shown to players), as shares of the whole generated breed:
 *   Roan 64%   every roan coat together
 *   Bay 36%    Standard 17.64, Golden 3.24, Blood 4.32, Copper 3.24, Mahogany 5.76, Honey 1.8, Wild 0
 * Roan is one gene (Rn/rn 0.64) and the base is bay only (E/E, no a allele), so the plain horses are
 * the non-roan 36 percent.
 *
 * KNOWN COST (owner question Q-DESK-706): the research says the roan is mostly blue roan on a dark
 * base, but the bead also fixes Bay at 36 percent of the whole breed. Loci roll independently, so a
 * black base would take plain bay below 36; the numeric targets win and Blue Roan never rolls. Roans on
 * the bay base are Bay Roan; roans on the At/At base are Seal Brown Roan, 0.64 x 0.04 = 2.56 percent of
 * the whole breed (Q-DESK-672 seal brown split). The test states that cost.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): At is 20 percent of the A copies (A/A 0.64, A/At 0.32,
 * At/At 0.04) and only At/At shows as seal brown, 4 percent of the bay horses, so the named bay coats
 * keep 0.96 (bayKept) of each bay target.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-dyf1d), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Shades are measured on a stream of their own (genotypes first, the plain bay
 * horses only). The last tests prove every shade tolerance is smaller than the shift a 0.05 change in
 * that shade's own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Cauchois horse.txt');
const rolls = 100000;
const familyRolls = 1000000;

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
const bayKept = 0.96;

// Hard-coded targets from bead Equoria-dyf1d (named shade targets are percentages of all horses).
const beadShade = {
  'Standard Bay': 17.64,
  'Golden Bay': 3.24,
  'Blood Bay': 4.32,
  'Copper Bay': 3.24,
  'Mahogany Bay': 5.76,
  'Honey Bay': 1.8,
};
const beadBayTotal = 36;

// Each shade check: the names counted, the shadeBias key whose weight sets it, and the tolerance in
// points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], key: 'light', tolerance: 0.12 },
  { names: ['Blood Bay'], key: 'blood', tolerance: 0.14 },
  { names: ['Copper Bay'], key: 'copper', tolerance: 0.12 },
  { names: ['Mahogany Bay'], key: 'dark', tolerance: 0.15 },
  { names: ['Honey Bay'], key: 'honey', tolerance: 0.08 },
];

const isPlain = genotype => genotype.Rn_Roan === 'rn/rn';

describe('Cauchois horse coat colors (Equoria-dyf1d)', () => {
  let profile;
  const counts = new Map();
  const roanCounts = new Map();
  const flags = new Set();
  let roan = 0;
  const bayCounts = new Map();
  let bayHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Cauchois horse.txt'));
    const rng = seededRng(20261214550);
    const shadeRng = seededRng(20261214551);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasTobiano', 'hasSabino', 'isGrey']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isRoan || phenotype.colorName.includes('Roan')) {
        roan++;
        roanCounts.set(phenotype.colorName, (roanCounts.get(phenotype.colorName) ?? 0) + 1);
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Shades: genotypes from one stream, the plain bay horses named on a stream of their own.
    const familyRng = seededRng(20261214552);
    const bayShadeRng = seededRng(20261214553);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isPlain(genotype)) {
        const name = calculateBreedPhenotype(genotype, profile, bayShadeRng).colorName;
        bayHorses++;
        bayCounts.set(name, (bayCounts.get(name) ?? 0) + 1);
      }
    }
  }, 600000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // Whole-breed share of a shade: its share of the plain bay horses times the bay 36.
  const measuredShade = names =>
    (names.reduce((sum, name) => sum + (bayCounts.get(name) ?? 0), 0) / bayHorses) * beadBayTotal;
  const targetShade = names =>
    (names.reduce((sum, name) => sum + beadShade[name], 0) / beadBayTotal) * bayKept * beadBayTotal;

  it('rolls only bay and seal brown coats and roans, with no other flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls roan 64 of the whole breed as Bay Roan and Seal Brown Roan only (the documented cost: no Blue Roan)', () => {
    expect(Math.abs((roan / rolls) * 100 - 64)).toBeLessThan(0.3);
    expect([...roanCounts.keys()].filter(name => name !== 'Bay Roan' && name !== 'Seal Brown Roan')).toEqual([]);
    // Seal Brown Roan = roan 0.64 x At/At 0.04 = 2.56 percent of the breed (bead target x Q-DESK-672 split).
    expect(Math.abs(((roanCounts.get('Seal Brown Roan') ?? 0) / rolls) * 100 - 2.56)).toBeLessThan(0.15);
    expect(roanCounts.has('Blue Roan')).toBe(false);
  });

  it('rolls bay 36 of the whole breed, seal brown 4 percent of the bay horses', () => {
    near([...bayNames, ...sealBrownNames], 36, 0.3);
    near(sealBrownNames, 36 * (1 - bayKept), 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(bayHorses).toBeGreaterThan(300000);
    for (const check of shadeChecks) {
      expect([check.names, Math.abs(measuredShade(check.names) - targetShade(check.names)) < check.tolerance]).toEqual([
        check.names,
        true,
      ]);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const weights = profile.shadeBias.Bay;
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    const scale = beadBayTotal * bayKept;
    for (const { names, tolerance, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to a bay base and roan', () => {
    const open = ['A_Agouti', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Seal Brown']);
  });
});
