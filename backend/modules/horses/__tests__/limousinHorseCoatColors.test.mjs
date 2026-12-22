/**
 * Limousin horse coat colors (Equoria-8i6z5). The bead's targets, as shares of the whole
 * generated breed (game estimates for a historical reconstruction, never observations,
 * never shown to players):
 *   Bay 48%       Standard 23.52, Golden 4.32, Blood 5.76, Copper 4.32, Mahogany 7.68, Honey 2.4, Wild 0
 *   Chestnut 39%  Standard 11.31, Red 12.48, Light 4.29, Golden 2.73, Dark 5.85 + Liver 2.34
 *   Gray 13%
 * Representation, solved in order: gray G/g 0.13 (gray hides the base coat), then e/e = 39/87 gives
 * the chestnut : bay mix of the other 87. A_Agouti allows only A (A/A, A/At, At/At), so no black can
 * be foaled; no roan, dun, cream or pinto. Dark Chestnut never rolls on its own: the engine names it
 * Liver Chestnut by genotype, so the two are tested together (8.19).
 * The seal brown ruling (Q-DESK-672) moves 4% of the bay family to seal brown (bay kept 0.96, the
 * At/At share). The bead's bay target includes it.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Limousin horse.txt');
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
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];

describe('Limousin horse coat colors (Equoria-8i6z5)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Limousin horse.txt'));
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
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only bay, seal brown, chestnut and gray coats, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 48 (seal brown inside), chestnut 39, gray 13, no black', () => {
    near([...bayNames, ...sealBrownNames], 48, 0.25);
    near(chestnutNames, 39, 0.25);
    near(grayNames(), 13, 0.2);
    expect(grayNames().length).toBeGreaterThan(0);
    expect(share(['Nonfading Black', 'Fading Black'])).toBe(0);
  });

  it('rolls seal brown at the ruled 4% of the bay family, in all six shades', () => {
    near(sealBrownNames, 48 * (1 - bayKept), 0.15);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 23.52 * bayKept * plainBayKept, 0.2);
    near(['Golden Bay'], 4.32 * bayKept * plainBayKept, 0.12);
    near(['Blood Bay'], 5.76 * bayKept * plainBayKept, 0.12);
    near(['Copper Bay'], 4.32 * bayKept * plainBayKept, 0.15);
    near(['Mahogany Bay'], 7.68 * bayKept * plainBayKept, 0.12);
    near(['Honey Bay'], 2.4 * bayKept * plainBayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 8.19)', () => {
    near(['Standard Chestnut'], 11.31, 0.15);
    near(['Red Chestnut'], 12.48, 0.2);
    near(['Light Chestnut'], 4.29, 0.1);
    near(['Golden Chestnut'], 2.73, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 8.19, 0.15);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed (bay without its seal brown part) x 0.05 / total weight
    const total = family => Object.values(profile.shadeBias[family]).reduce((sum, weight) => sum + weight, 0);
    const shift = (familyPercent, family) => (familyPercent * 0.05) / total(family);
    expect(0.2).toBeLessThan(shift(48 * bayKept, 'Bay'));
    expect(0.2).toBeLessThan(shift(39, 'Chestnut'));
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
