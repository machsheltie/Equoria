/**
 * Landais pony coat colors (Equoria-7g5xb). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed:
 *   Bay 59%       Standard 28.91, Golden 5.31, Blood 7.08, Copper 5.31, Mahogany 9.44, Honey 2.95, Wild 0
 *   Chestnut 27%  Standard 7.83, Red 8.64, Light 2.97, Golden 1.89, Dark 4.05, Liver 1.62
 *   Black 14%     Nonfading 10.78, Fading 3.22
 * There is no unknown share and no overlay, so the targets are read directly. Base colour:
 * e/e = 0.27 chestnut; of the rest a/a = 14 / 73 black. Dark Chestnut never rolls on its own (the
 * engine names it Liver Chestnut), so Dark and Liver are tested together (5.67). Wild Bay has no
 * shade weight. No gray, dun, cream, silver, roan or pinto: those loci hold one allele pair.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Landais pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.91% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8709;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Landais pony coat colors (Equoria-7g5xb)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Landais pony.txt'));
    const rng = seededRng(20261211);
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
        'isRoan',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        flags.add('isGrey');
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 56% share is about 0.16 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats: no gray, dun, cream, roan or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 59, chestnut 27, black 14', () => {
    near([...bayNames, ...sealBrownNames], 59, 0.6);
    near(sealBrownNames, 59 * (1 - bayKept), 0.6);
    near(chestnutNames, 27, 0.5);
    near(blackNames, 14, 0.4);
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.67)', () => {
    near(['Standard Chestnut'], 7.83, 0.3);
    near(['Red Chestnut'], 8.64, 0.3);
    near(['Light Chestnut'], 2.97, 0.2);
    near(['Golden Chestnut'], 1.89, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.67, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 28.91 * bayKept, 0.5);
    near(['Golden Bay'], 5.31 * bayKept, 0.3);
    near(['Blood Bay'], 7.08 * bayKept, 0.3);
    near(['Copper Bay'], 5.31 * bayKept, 0.3);
    near(['Mahogany Bay'], 9.44 * bayKept, 0.35);
    near(['Honey Bay'], 2.95 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 10.78, fading 3.22', () => {
    near(['Nonfading Black'], 10.78, 0.35);
    near(['Fading Black'], 3.22, 0.25);
  });

  it('keeps the seed file to supported genes: base color only', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
