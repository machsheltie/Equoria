/**
 * Anglo-Norman horse coat colors (Equoria-5xfg9). The bead's targets (a historical estimate,
 * an Equoria reconstruction; game odds, never observations and never shown to players), as shares
 * of the whole generated breed:
 *   Chestnut 54%  Standard 15.66, Red 17.28, Light 5.94, Golden 3.78, Dark 8.1, Liver 3.24
 *   Bay 35%       Standard 17.15, Golden 3.15, Blood 4.2, Copper 3.15, Mahogany 5.6, Honey 1.75, Wild 0
 *   Black 4%      Nonfading 3.08, Fading 0.92
 *   Gray 3%       every gray coat together
 *   Unknown 4%    no gene can carry an unresolved horse
 * Representation: gray (G/g 0.0294 + G/G 0.0006) is 3% of all horses, hides everything under it and
 * is counted apart. The unknown 4% is spread over the named families in proportion, so the non-gray
 * base mix is the named 54 : 35 : 4 rescaled to the 97% that is not gray: every named family and
 * shade is expected at its target times 97 / 93 (chestnut 56.3, bay 36.5, black 4.2), and gray stays
 * exactly 3. Base colour: e/e = 54 / 93 chestnut; of the rest a/a = 4 / 39 black. Dark Chestnut never
 * rolls on its own (the engine names it Liver Chestnut), so Dark and Liver are tested together.
 * Wild Bay has no shade weight. No dun, cream, silver, roan or pinto.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Anglo-Norman horse.txt');
const rolls = 100000;
// The unknown 4% is spread over the named families: each named target is scaled by 97 / 93.
const scale = 97 / 93;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.02% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8798;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Anglo-Norman horse coat colors (Equoria-5xfg9)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Anglo-Norman horse.txt'));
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
        grayCount++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 56% share is about 0.16 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target * scale) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and gray: no dun, cream, roan or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: chestnut 54, bay 35, black 4, gray 3 (unknown 4 spread over the families)', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 3)).toBeLessThan(0.2);
    near(chestnutNames, 54, 0.6);
    near([...bayNames, ...sealBrownNames], 35, 0.5);
    near(sealBrownNames, 35 * (1 - bayKept), 0.5);
    near(blackNames, 4, 0.25);
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 11.34)', () => {
    near(['Standard Chestnut'], 15.66, 0.45);
    near(['Red Chestnut'], 17.28, 0.45);
    near(['Light Chestnut'], 5.94, 0.3);
    near(['Golden Chestnut'], 3.78, 0.25);
    near(['Dark Chestnut', 'Liver Chestnut'], 11.34, 0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 17.15 * bayKept, 0.45);
    near(['Golden Bay'], 3.15 * bayKept, 0.2);
    near(['Blood Bay'], 4.2 * bayKept, 0.25);
    near(['Copper Bay'], 3.15 * bayKept, 0.2);
    near(['Mahogany Bay'], 5.6 * bayKept, 0.3);
    near(['Honey Bay'], 1.75 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 3.08, fading 0.92', () => {
    near(['Nonfading Black'], 3.08, 0.2);
    near(['Fading Black'], 0.92, 0.12);
  });

  it('keeps the seed file to supported genes: chestnut and gray beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
