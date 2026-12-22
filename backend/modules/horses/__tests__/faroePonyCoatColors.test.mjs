/**
 * Faroe pony coat colors (Equoria-lyqpy). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 36%        Standard 17.64, Golden 3.24, Blood 4.32, Copper 3.24, Mahogany 5.76, Honey 1.8, Wild 0
 *   Black 32%      Nonfading 24.64, Fading 7.36
 *   Chestnut 21%   Standard 6.09, Red 6.72, Light 2.31, Golden 1.47, Dark 3.15 + Liver 1.26
 *   Tobiano 11%    (a pattern on top of a coat; tobiano horses are counted apart here)
 * The four add to 100, so there is no unknown share. Solved in order: tobiano (TO/to 0.11), then
 * e/e = 21 / 89 and a/a = 32 / 68 of the E/- horses on the remaining 89 percent. No gray, white,
 * cream, dun or roan (the conservation report says white and gray were lost). Breeding keeps any
 * non-lethal genotype whose alleles both belong to the breed, so two tobiano parents can foal a
 * TO/TO; this test covers starting horses only. Wild Bay has no shade weight, so it never rolls.
 * Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so the two
 * are tested together.
 *
 * KNOWN COST: the bead puts tobiano on black and bay, but the tobiano locus rolls independently
 * of the base colour, so some tobiano horses are chestnut (counted in the Tobiano 11, never in
 * Chestnut 21). disallowedCombinations works per locus, so it cannot tie tobiano to a base colour.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE the Bay 36 (At/a and At/At with E/-). The plain bay shades keep bayKept of each
 * bay target: (A/a 0.176 + A/A 0.198 + A/At 0.099) over the non-a/a 0.5294 = 0.8935. The only
 * modifier on the seal brown base is tobiano, a flag counted apart, so no Seal Brown Roan, Seal
 * Dun or other named modifier coat can occur (no roan, dun, cream, silver or champagne allele).
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's
 * weights. Every shade tolerance is at most 0.15 points, so the shade sample is its own seeded
 * stream of one million rolls (the timeout is 120 s); the last tests prove every shade tolerance
 * is smaller than the shift a 0.05 change in that shade's own weight would cause (so a wrong
 * weight cannot pass), and that tobiano is present at its target.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Faroe pony.txt');
// Own seeded stream for these checks (tolerance 0.15 needs this many rolls).
const rolls = 1000000;
const tolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// A-carrying (bay coat) genotypes 0.176 + 0.198 + 0.099 over the non-a/a 0.5294 (At/a and At/At are seal).
const bayKept = (0.176 + 0.198 + 0.099) / 0.5294;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 36 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 17.5005 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 3.2144 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 4.2858 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 3.2144 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 5.7145 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 1.7858 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Standard Chestnut'], percent: 6.09, family: 'Chestnut', key: 'standard', familyPercent: 21 },
  { names: ['Red Chestnut'], percent: 6.72, family: 'Chestnut', key: 'medium', familyPercent: 21 },
  { names: ['Light Chestnut'], percent: 2.31, family: 'Chestnut', key: 'light', familyPercent: 21 },
  { names: ['Golden Chestnut'], percent: 1.47, family: 'Chestnut', key: 'golden', familyPercent: 21 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.41, family: 'Chestnut', key: 'dark', familyPercent: 21 },
  { names: ['Nonfading Black'], percent: 24.64, family: 'Black', key: 'standard', familyPercent: 32 },
  { names: ['Fading Black'], percent: 7.36, family: 'Black', key: 'faded', familyPercent: 32 },
];

describe('Faroe pony coat colors (Equoria-lyqpy)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Faroe pony.txt'));
    const rng = seededRng(20261216);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named bay, seal brown, chestnut and black coats and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 11 of the whole breed', () => {
    expect([tobiano, Math.abs((tobiano / rolls) * 100 - 11) < tolerance]).toEqual([tobiano, true]);
  });

  it('rolls bay 36 (seal brown inside it), black 32 and chestnut 21 at the targets', () => {
    near([...bayNames, ...sealBrownNames], 36);
    near(sealBrownNames, 36 * (1 - bayKept));
    near(blackNames, 32);
    near(chestnutNames, 21);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('rolls nonfading black 24.64 and fading black 7.36', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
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

  it('keeps the seed file to base color and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
