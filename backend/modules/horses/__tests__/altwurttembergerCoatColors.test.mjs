/**
 * Altwürttemberger coat colors (Equoria-c8m9t). The bead's targets, as shares of the whole
 * generated breed (game estimates from relative descriptions only, never shown to players):
 *   Bay 39%       Standard 19.11, Golden 3.51, Blood 4.68, Copper 3.51, Mahogany 6.24, Honey 1.95, Wild 0
 *   Black 29%     Nonfading 22.33, Fading 6.67
 *   Chestnut 29%  Standard 8.41, Red 9.28, Light 3.19, Golden 2.03, Dark 4.35 + Liver 1.74
 *   Gray 3%
 * Representation: gray first (G/g 0.03, gray hides the base coat), then the E and A loci give the
 * bay : black : chestnut mix of the other 97 percent. No dun, cream, roan, pinto or leopard among
 * starting horses. Breeding keeps any non-lethal genotype whose alleles both belong to the breed,
 * so a foal of two gray parents can be G/G gray; this test covers starting horses only. Wild Bay
 * has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names
 * it Liver Chestnut by genotype, so the two are tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Altwürttemberger.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.36% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8764;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Altwürttemberger coat colors (Equoria-c8m9t)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Altwürttemberger.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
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

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 39, black 29, chestnut 29, gray 3', () => {
    near([...bayNames, ...sealBrownNames], 39, 0.4);
    near(sealBrownNames, 39 * (1 - bayKept), 0.4);
    near(blackNames, 29, 0.4);
    near(chestnutNames, 29, 0.4);
    near(grayNames(), 3, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 19.11 * bayKept, 0.3);
    near(['Golden Bay'], 3.51 * bayKept, 0.2);
    near(['Blood Bay'], 4.68 * bayKept, 0.2);
    near(['Copper Bay'], 3.51 * bayKept, 0.2);
    near(['Mahogany Bay'], 6.24 * bayKept, 0.25);
    near(['Honey Bay'], 1.95 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 22.33, fading 6.67', () => {
    near(['Nonfading Black'], 22.33, 0.35);
    near(['Fading Black'], 6.67, 0.25);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 6.09)', () => {
    near(['Standard Chestnut'], 8.41, 0.3);
    near(['Red Chestnut'], 9.28, 0.3);
    near(['Light Chestnut'], 3.19, 0.2);
    near(['Golden Chestnut'], 2.03, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 6.09, 0.25);
  });

  it('keeps the seed file to base color and gray: every other locus has exactly one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
