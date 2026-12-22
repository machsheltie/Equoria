/**
 * Dartmoor pony coat colors (Equoria-20bk8). The bead's targets (Dartmoor Pony Society breed standard
 * and Livestock Conservancy profile; game estimates, never shown to players), as shares of the whole
 * generated breed:
 *   Bay 49%       Standard 24.01, Golden 4.41, Blood 5.88, Copper 4.41, Mahogany 7.84, Honey 2.45, Wild 0
 *   Black 37%     Nonfading 28.49, Fading 8.51
 *   Gray 7%       every gray coat together
 *   Chestnut 5%   Standard 1.45, Red 1.6, Light 0.55, Golden 0.35, Dark 0.75, Liver 0.3
 *   Roan 2%       every roan coat together (Bay, Blue and Red Roan forms)
 * Representation: loci are solved in order. Gray (G/g 6 + G/G 1 of all horses) hides everything under
 * it and is counted apart. Classic roan (Rn/rn) is 2 / 93 of the non-gray horses, so 2% of all
 * horses; roan horses are counted apart (roan only) and take the breed's base mix underneath. Rn/Rn
 * is never a starting genotype; a foal of two roans can be Rn/Rn, an ordinary roan (not lethal). Base colour: e/e = 5 / 91 chestnut; of the
 * rest a/a = 37 / 86 black, so bay : black : chestnut is 49 : 37 : 5. The standard's brown counts as
 * Bay. Dark Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark and Liver
 * are tested together. Wild Bay has no shade weight. No dun, cream, silver or pinto.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dartmoor pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 9.62% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.9038;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Dartmoor pony coat colors (Equoria-20bk8)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat
  let roanCount = 0; // roan horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dartmoor pony.txt'));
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
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        grayCount++;
        continue;
      }
      if (phenotype.isRoan) {
        roanCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 72% share is about 0.14 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, gray and roan: no dun, cream or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 49, black 37, gray 7, chestnut 5, roan 2', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 7)).toBeLessThan(0.3);
    expect(Math.abs((roanCount / rolls) * 100 - 2)).toBeLessThan(0.25);
    near([...bayNames, ...sealBrownNames], 49, 0.6);
    near(sealBrownNames, 49 * (1 - bayKept), 0.6);
    near(blackNames, 37, 0.5);
    near(chestnutNames, 5, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 24.01 * bayKept, 0.45);
    near(['Golden Bay'], 4.41 * bayKept, 0.25);
    near(['Blood Bay'], 5.88 * bayKept, 0.3);
    near(['Copper Bay'], 4.41 * bayKept, 0.25);
    near(['Mahogany Bay'], 7.84 * bayKept, 0.35);
    near(['Honey Bay'], 2.45 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 28.49, fading 8.51', () => {
    near(['Nonfading Black'], 28.49, 0.5);
    near(['Fading Black'], 8.51, 0.3);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 1.05)', () => {
    near(['Standard Chestnut'], 1.45, 0.2);
    near(['Red Chestnut'], 1.6, 0.2);
    near(['Light Chestnut'], 0.55, 0.12);
    near(['Golden Chestnut'], 0.35, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 1.05, 0.15);
  });

  it('keeps the seed file to supported genes: chestnut, gray and classic roan beyond base color, roan never homozygous', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
