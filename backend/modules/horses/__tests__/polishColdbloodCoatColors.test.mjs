/**
 * Polish Coldblood coat colors (Equoria-dkjto). The bead's targets, as shares of the whole generated
 * breed (game estimates, never observations, never shown to players; the studbook permits all colors
 * and no whole-studbook counts exist):
 *   Chestnut 39%  Standard 11.31, Red 12.48, Light 4.29, Golden 2.73, Dark 5.85 + Liver 2.34
 *   Bay 32%       Standard 15.68, Golden 2.88, Blood 3.84, Copper 2.88, Mahogany 5.12, Honey 1.6, Wild 0
 *   Black 18%     Nonfading 13.86, Fading 4.14
 *   Roan 6%       Gray 4%       Pinto (tobiano) 1%
 * Representation, solved in order: tobiano (TO/to 0.01; tobiano horses are counted apart whatever
 * their base), gray (G/g 0.04 / 0.99), roan (Rn/rn 0.06 / 0.95 of the non-pinto, non-gray horses; gray
 * hides roan), then the E and A loci give the chestnut : bay : black mix 39 : 32 : 18 of the other 89
 * percent (e/e 39/89, a/a 18/50 of the E/- horses). Roan is its own family (Bay, Red, Blue or Seal
 * Brown Roan), so the shade shares are of the whole breed among the plain horses (no pinto, gray or
 * roan). No dun, cream, silver, champagne, splash, frame, sabino or leopard. Breeding keeps any
 * non-lethal genotype whose alleles both belong to the breed, so two roan parents can foal an Rn/Rn
 * roan, two gray parents a G/G gray and two tobiano parents a TO/TO; this test covers starting horses
 * only. Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the
 * engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Every shade tolerance is below 0.15 points and below the shift a 0.05 change of that shade's own
 * weight would cause (the last test computes this from the profile). The shades are measured on
 * streams of their own: 500k real genotypes per family, keeping only the plain horses of that family,
 * through the real color engine; the whole-breed share is the within-family share times the family
 * percent. The family and overlay shares use a separate seeded stream of 100k whole-breed horses.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Polish Coldblood.txt');
const rolls = 100000;
const familyRolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At; At/a (0.06) and At/At (0.0136) horses are seal brown, the brown end of the
// researched bay share. A bay-based horse (E/- with an A copy) is 0.64 of the A locus, so the bay
// coats keep that fraction (bayKept) of each bay target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = (0.24 + 0.2176 + 0.1088) / 0.64;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Each shade check: the names counted, the target percent of the whole breed, the tolerance (points
// of the whole breed), the family and the shadeBias key whose weight sets it, and the percent of the
// whole breed the family's named shades share (the dark chestnut shade is one weight).
const shadeChecks = [
  { names: ['Standard Bay'], percent: 15.5533 * bayKept, tolerance: 0.15, family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], percent: 2.8567 * bayKept, tolerance: 0.1, family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], percent: 3.809 * bayKept, tolerance: 0.1, family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], percent: 2.8567 * bayKept, tolerance: 0.1, family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], percent: 5.0786 * bayKept, tolerance: 0.12, family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], percent: 1.5871 * bayKept, tolerance: 0.06, family: 'Bay', key: 'honey' },
  { names: ['Standard Chestnut'], percent: 11.31, tolerance: 0.15, family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], percent: 12.48, tolerance: 0.15, family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], percent: 4.29, tolerance: 0.1, family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], percent: 2.73, tolerance: 0.08, family: 'Chestnut', key: 'golden' },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 8.19,
    tolerance: 0.12,
    family: 'Chestnut',
    key: 'dark',
  },
  { names: ['Nonfading Black'], percent: 13.86, tolerance: 0.15, family: 'Black', key: 'standard' },
  { names: ['Fading Black'], percent: 4.14, tolerance: 0.15, family: 'Black', key: 'faded' },
];
const familyPercent = { Bay: 32 * bayKept, Chestnut: 39, Black: 18 };

const isPlain = genotype =>
  genotype.TO_Tobiano === 'to/to' && genotype.G_Gray === 'g/g' && genotype.Rn_Roan === 'rn/rn';

describe('Polish Coldblood coat colors (Equoria-dkjto)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;
  const families = {
    Bay: { counts: new Map(), horses: 0 },
    Chestnut: { counts: new Map(), horses: 0 },
    Black: { counts: new Map(), horses: 0 },
  };

  const rollFamily = (seed, family, inFamily) => {
    const rng = seededRng(seed);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      if (isPlain(genotype) && inFamily(genotype)) {
        families[family].horses++;
        const name = calculateBreedPhenotype(genotype, profile, rng).colorName;
        families[family].counts.set(name, (families[family].counts.get(name) ?? 0) + 1);
      }
    }
  };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Polish Coldblood.txt'));
    const rng = seededRng(20261214480);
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
    // Shades: a stream of their own per family, keeping the plain horses of that family.
    rollFamily(20261215, 'Bay', genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti !== 'a/a');
    rollFamily(20261216, 'Chestnut', genotype => genotype.E_Extension === 'e/e');
    rollFamily(20261217, 'Black', genotype => genotype.E_Extension.includes('E') && genotype.A_Agouti === 'a/a');
  }, 300000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const grayNames = () => [...counts.keys()].filter(name => name.endsWith('Grey'));
  const roanNames = () => [...counts.keys()].filter(name => name.endsWith('Roan') && !name.endsWith('Grey'));
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);
  // Whole-breed share of a shade: its share of the plain horses of the family times the family percent.
  const familyShare = (family, names) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
    (family === 'Bay' ? 32 : familyPercent[family]);

  it('rolls only the named coats, the grays, the roans and tobiano, with no other pattern flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(
      [...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey') && !name.endsWith('Roan')),
    ).toEqual([]);
    expect(roanNames().sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: chestnut 39, bay 32, black 18, roan 6, gray 4, pinto 1', () => {
    near([...bayNames, ...sealBrownNames], 32, 0.3);
    near(sealBrownNames, 32 * (1 - bayKept), 0.3);
    near(chestnutNames, 39, 0.3);
    near(blackNames, 18, 0.25);
    near(grayNames(), 4, 0.15);
    near(roanNames(), 6, 0.15);
    expect(Math.abs((tobiano / rolls) * 100 - 1) < 0.15).toBe(true);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(50000);
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Bay')) {
      expect([names, Math.abs(familyShare('Bay', names) - percent) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 8.19)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      expect([names, Math.abs(familyShare('Chestnut', names) - percent) < tolerance]).toEqual([names, true]);
    }
  });

  it('rolls the black shades at their share of the whole breed: nonfading 13.86, fading 4.14', () => {
    expect(families.Black.horses).toBeGreaterThan(50000);
    expect([...families.Black.counts.keys()].sort()).toEqual([...blackNames].sort());
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Black')) {
      expect([names, Math.abs(familyShare('Black', names) - percent) < tolerance]).toEqual([names, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const shift = (weights, key, scale) => {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = weights[key] / total;
      return [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed) - base) * scale);
      });
    };
    for (const { names, tolerance, family, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      expect([names, tolerance < Math.min(...shift(profile.shadeBias[family], key, familyPercent[family]))]).toEqual([
        names,
        true,
      ]);
    }
  });

  it('keeps the seed file to base color, gray, roan and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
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
  });
});
