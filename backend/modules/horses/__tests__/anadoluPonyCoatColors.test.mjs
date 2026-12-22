/**
 * Anadolu Pony coat colors (Equoria-0ss51). The bead's targets (game estimates, never shown to
 * players), as stated: Gray 41, Bay 36, Chestnut 17, Black 4, Unknown 2 (percent of all horses).
 * The Unknown 2% covers locally described dilutions and pinto classes that the research does not
 * resolve, so it stays out of the allele weights and the four supported families are rescaled to
 * 100 (divide each target by 0.98):
 *   Gray 41.84     Bay 36.73   Standard 18.00, Golden 3.31, Blood 4.41, Copper 3.31, Mahogany 5.88, Honey 1.84, Wild 0
 *   Chestnut 17.35 Standard 5.03, Red 5.55, Light 1.91, Golden 1.21, Dark + Liver 3.64
 *   Black 4.08     Nonfading 3.14, Fading 0.94
 * No dun, cream, roan or pinto is allowed (nothing in the research establishes them). Solved in
 * order: gray 41.84 (G/g 0.40 + G/G 0.0184); the E and A loci then give bay : chestnut : black
 * 36.73 : 17.35 : 4.08 of the 58.16 left. Gray hides the base color, so gray horses are one family.
 * Dark Chestnut never rolls on its own; the engine names it Liver Chestnut, so the two are tested
 * together. Wild Bay has no shade weight.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Anadolu Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.88;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Anadolu Pony coat colors (Equoria-0ss51)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Anadolu Pony.txt'));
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
  // 100,000 seeded rolls: one standard deviation of a 25% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the rescaled targets: gray 41.84, bay 36.73, chestnut 17.35, black 4.08', () => {
    near(grayNames(), 41.84, 0.4);
    near([...bayNames, ...sealBrownNames], 36.73, 0.4);
    near(sealBrownNames, 36.73 * (1 - bayKept), 0.4);
    near(chestnutNames, 17.35, 0.35);
    near(blackNames, 4.08, 0.2);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 18.0 * bayKept, 0.35);
    near(['Golden Bay'], 3.31 * bayKept, 0.2);
    near(['Blood Bay'], 4.41 * bayKept, 0.2);
    near(['Copper Bay'], 3.31 * bayKept, 0.2);
    near(['Mahogany Bay'], 5.88 * bayKept, 0.25);
    near(['Honey Bay'], 1.84 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 3.14, fading 0.94', () => {
    near(['Nonfading Black'], 3.14, 0.2);
    near(['Fading Black'], 0.94, 0.12);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.64)', () => {
    near(['Standard Chestnut'], 5.03, 0.25);
    near(['Red Chestnut'], 5.55, 0.25);
    near(['Light Chestnut'], 1.91, 0.15);
    near(['Golden Chestnut'], 1.21, 0.12);
    near(['Dark Chestnut', 'Liver Chestnut'], 3.64, 0.2);
  });

  it('keeps the seed file to supported genes: gray beyond base color, no dun, cream or pattern', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
