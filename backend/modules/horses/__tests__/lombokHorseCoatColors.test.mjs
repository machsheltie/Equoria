/**
 * Lombok horse coat colors (Equoria-5t0y3). The bead's targets, as shares of the whole
 * generated breed (game estimates, never observations, never shown to players):
 *   Bay 75%       Standard 36.75, Golden 6.75, Blood 9, Copper 6.75, Mahogany 12, Honey 3.75, Wild 0
 *   Chestnut 25%  Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75 + Liver 1.5
 * Representation: e/e = chestnut 0.25; A_Agouti allows only A (A/A, A/At, At/At), so no black can
 * be foaled; no gray, roan, dun, cream or pinto. Dark Chestnut never rolls on its own: the engine
 * names it Liver Chestnut by genotype, so the two are tested together (5.25).
 * The seal brown ruling (Q-DESK-672) moves 4% of the bay family to seal brown (bay kept 0.96, the
 * At/At share; measured 4.05% over the 100k sample). The bead's bay target includes it.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG (its own stream for the phenotype rolls), so every run checks the same sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lombok horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

describe('Lombok horse coat colors (Equoria-5t0y3)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lombok horse.txt'));
    const rng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, phenotypeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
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

  it('rolls only bay, seal brown and chestnut coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 75 (seal brown inside), chestnut 25, no black or gray', () => {
    near([...bayNames, ...sealBrownNames], 75, 0.35);
    near(chestnutNames, 25, 0.35);
    expect(share(['Nonfading Black', 'Fading Black'])).toBe(0);
  });

  it('rolls seal brown at the ruled 4% of the bay family, in all six shades', () => {
    near(sealBrownNames, 75 * (1 - bayKept), 0.25);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 36.75 * bayKept, 0.3);
    near(['Golden Bay'], 6.75 * bayKept, 0.2);
    near(['Blood Bay'], 9 * bayKept, 0.2);
    near(['Copper Bay'], 6.75 * bayKept, 0.2);
    near(['Mahogany Bay'], 12 * bayKept, 0.25);
    near(['Honey Bay'], 3.75 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.25)', () => {
    near(['Standard Chestnut'], 7.25, 0.25);
    near(['Red Chestnut'], 8, 0.25);
    near(['Light Chestnut'], 2.75, 0.15);
    near(['Golden Chestnut'], 1.75, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.25, 0.2);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed (bay without its seal brown part) x 0.05 / total weight
    const total = family => Object.values(profile.shadeBias[family]).reduce((sum, weight) => sum + weight, 0);
    const shift = (familyPercent, family) => (familyPercent * 0.05) / total(family);
    expect(0.3).toBeLessThan(shift(75 * bayKept, 'Bay'));
    expect(0.25).toBeLessThan(shift(25, 'Chestnut'));
  });

  it('keeps the seed file to base color: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
