/**
 * Cheval du Morvan coat colors (Equoria-4d61o). The bead's targets (an Equoria reconstruction of an
 * extinct population: the research only tentatively mentions rouan and gris fer, with no genetic
 * evidence, so these are game estimates, never shown to players), as shares of the whole breed:
 *   Roan 45%      every roan coat together (Bay, Blue and Red Roan forms)
 *   Unknown 55%   gris fer is unresolved, so these horses get a plain base colour (an Equoria
 *                 default: bay 50 / black 25 / chestnut 25 of all horses, so 27.5 / 13.75 / 13.75
 *                 among the non-roan horses)
 *   Bay 27.5%     Standard 13.475, Golden 2.475, Blood 3.3, Copper 2.475, Mahogany 4.4, Honey 1.375, Wild 0
 *   Black 13.75%  Nonfading 10.5875, Fading 3.1625
 *   Chestnut 13.75% Standard 3.9875, Red 4.4, Light 1.5125, Golden 0.9625, Dark+Liver 2.8875
 * Representation: classic roan (Rn/rn, weight 0.45) is the only overlay; roan horses are counted apart
 * and take the same base mix underneath (checked by family name). Rn/Rn is not in the starting list,
 * so no starting horse is Rn/Rn, but a foal of two roans can be Rn/Rn, an ordinary roan (not lethal).
 * Base colour: e/e = 25% chestnut; a/a = 25 / 75 of the non-chestnut horses. Dark Chestnut never
 * rolls on its own (the engine names it Liver Chestnut), so Dark and Liver are tested together. No
 * gray (gris fer is unresolved), dun, cream, silver or pinto; Wild Bay has no shade weight.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Cheval du Morvan.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 8.8% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.912;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Cheval du Morvan coat colors (Equoria-4d61o)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0;
  const roanFamilies = { bay: 0, black: 0, chestnut: 0 };
  let roanCount = 0; // roan horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Cheval du Morvan.txt'));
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
        const family = /Bay|Seal/.test(phenotype.colorName)
          ? 'bay'
          : /Blue|Black/.test(phenotype.colorName)
            ? 'black'
            : 'chestnut';
        roanFamilies[family]++;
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

  it('rolls only the named coats and roan: no gray, dun, cream or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(grayCount).toBe(0);
    expect([...flags]).toEqual([]);
  });

  it('rolls roan 45 and the unknown 55 as a plain base mix: bay 27.5, black 13.75, chestnut 13.75', () => {
    expect(Math.abs((roanCount / rolls) * 100 - 45)).toBeLessThan(0.5);
    near([...bayNames, ...sealBrownNames], 27.5, 0.5);
    near(sealBrownNames, 27.5 * (1 - bayKept), 0.5);
    near(blackNames, 13.75, 0.4);
    near(chestnutNames, 13.75, 0.4);
  });

  it('puts roan on the same base mix: bay roan 50, blue roan 25, red roan 25 of the roans', () => {
    expect(Math.abs((roanFamilies.bay / roanCount) * 100 - 50)).toBeLessThan(1);
    expect(Math.abs((roanFamilies.black / roanCount) * 100 - 25)).toBeLessThan(1);
    expect(Math.abs((roanFamilies.chestnut / roanCount) * 100 - 25)).toBeLessThan(1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 13.475 * bayKept, 0.4);
    near(['Golden Bay'], 2.475 * bayKept, 0.2);
    near(['Blood Bay'], 3.3 * bayKept, 0.25);
    near(['Copper Bay'], 2.475 * bayKept, 0.2);
    near(['Mahogany Bay'], 4.4 * bayKept, 0.25);
    near(['Honey Bay'], 1.375 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 10.5875, fading 3.1625', () => {
    near(['Nonfading Black'], 10.5875, 0.35);
    near(['Fading Black'], 3.1625, 0.2);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 2.8875)', () => {
    near(['Standard Chestnut'], 3.9875, 0.3);
    near(['Red Chestnut'], 4.4, 0.3);
    near(['Light Chestnut'], 1.5125, 0.2);
    near(['Golden Chestnut'], 0.9625, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 2.8875, 0.25);
  });

  it('keeps the seed file to supported genes: chestnut and classic roan beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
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
