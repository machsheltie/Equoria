/**
 * Indian half-bred coat colors (Equoria-zymh3). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 45%        Standard 22.05, Golden 4.05, Blood 5.4, Copper 4.05, Mahogany 7.2, Honey 2.25, Wild 0
 *   Chestnut 27%   Standard 7.83, Red 8.64, Light 2.97, Golden 1.89, Dark 4.05 + Liver 1.62
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Grey 15%       every gray coat together
 *   Tobiano 3%     (a pattern on top of any coat; tobiano horses are counted apart here)
 * The five add to 100, so there is no unknown share. Solved in order: tobiano (TO/to 0.03), gray
 * (G/g 0.1546 of the rest), then the E and A loci (e/e 0.3293, a/a 0.1818 of the E/- horses) on the
 * remaining 82 percent. No dun, roan, cream, splash or leopard among starting horses. Breeding keeps
 * any non-lethal genotype whose alleles both belong to the breed, so two tobiano parents can foal a
 * TO/TO and two gray parents a G/G; this test covers starting horses only. Wild Bay has no shade
 * weight, so it never rolls. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Indian half-bred.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.84% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8916;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Indian half-bred coat colors (Equoria-zymh3)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Indian half-bred.txt'));
    const rng = seededRng(20261214);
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, the grays and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 3 and gray at 15 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 3) < 0.15).toBe(true);
    near(grayNames(), 15, 0.25);
  });

  it('rolls bay 45, chestnut 27 and black 10 at the targets', () => {
    near([...bayNames, ...sealBrownNames], 45, 0.3);
    near(sealBrownNames, 45 * (1 - bayKept), 0.3);
    near(chestnutNames, 27, 0.3);
    near(blackNames, 10, 0.2);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 22.05 * bayKept, 0.25);
    near(['Golden Bay'], 4.05 * bayKept, 0.15);
    near(['Blood Bay'], 5.4 * bayKept, 0.15);
    near(['Copper Bay'], 4.05 * bayKept, 0.15);
    near(['Mahogany Bay'], 7.2 * bayKept, 0.2);
    near(['Honey Bay'], 2.25 * bayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed', () => {
    near(['Standard Chestnut'], 7.83, 0.2);
    near(['Red Chestnut'], 8.64, 0.2);
    near(['Light Chestnut'], 2.97, 0.15);
    near(['Golden Chestnut'], 1.89, 0.12);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.67, 0.2);
  });

  it('rolls nonfading black 7.7 and fading black 2.3', () => {
    near(['Nonfading Black'], 7.7, 0.2);
    near(['Fading Black'], 2.3, 0.12);
  });

  it('keeps the seed file to base color, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
