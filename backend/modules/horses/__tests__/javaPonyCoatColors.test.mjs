/**
 * Java Pony coat colors (Equoria-9hn92). The bead's targets (game estimates: the research gives
 * only the colour names bay, chestnut, black and gray, never counts, and they are never shown to
 * players), as shares of the whole generated breed:
 *   Bay 45%       Standard 22.05, Golden 4.05, Blood 5.4, Copper 4.05, Mahogany 7.2, Honey 2.25, Wild 0
 *   Chestnut 25%  Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75, Liver 1.5
 *   Black 17%     Nonfading 13.09, Fading 3.91
 *   Gray 13%      every gray coat together
 * Gray (G/g 0.12 + G/G 0.01 = 13% of all horses) is the only overlay, hides everything under it and
 * is counted apart. The four targets sum to 100 (no unknown share), so the other 87% is the base mix
 * and every named family and shade is expected at its target exactly: e/e = 25 / 87 chestnut; of
 * the rest a/a = 17 / 62 black. Dark Chestnut never rolls on its own (the engine names it Liver
 * Chestnut), so Dark and Liver are tested together (5.25). Wild Bay has no shade weight. No dun,
 * cream, silver, roan or pinto in the starting list: those loci hold one allele pair (breeding keeps
 * any non-lethal genotype whose alleles both belong to the breed, so none of them can appear in a
 * starting horse, and base colour and gray are the only loci with more than one pair).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Java Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.81% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8719;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Java Pony coat colors (Equoria-9hn92)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Java Pony.txt'));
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
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and gray: no dun, cream, roan or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 45, chestnut 25, black 17, gray 13', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 13)).toBeLessThan(0.4);
    near([...bayNames, ...sealBrownNames], 45, 0.5);
    near(sealBrownNames, 45 * (1 - bayKept), 0.5);
    near(chestnutNames, 25, 0.5);
    near(blackNames, 17, 0.5);
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.25)', () => {
    near(['Standard Chestnut'], 7.25, 0.3);
    near(['Red Chestnut'], 8, 0.3);
    near(['Light Chestnut'], 2.75, 0.2);
    near(['Golden Chestnut'], 1.75, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.25, 0.25);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 22.05 * bayKept, 0.5);
    near(['Golden Bay'], 4.05 * bayKept, 0.25);
    near(['Blood Bay'], 5.4 * bayKept, 0.25);
    near(['Copper Bay'], 4.05 * bayKept, 0.25);
    near(['Mahogany Bay'], 7.2 * bayKept, 0.3);
    near(['Honey Bay'], 2.25 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 13.09, fading 3.91', () => {
    near(['Nonfading Black'], 13.09, 0.25);
    near(['Fading Black'], 3.91, 0.15);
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
