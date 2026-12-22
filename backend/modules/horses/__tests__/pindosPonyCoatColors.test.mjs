/**
 * Pindos Pony coat colors (Equoria-jubgm). The bead's targets (game estimates from the Amalthia breed
 * account and the FAO World Watch List; never shown to players), as shares of the whole generated
 * breed, in exclusive categories that sum to 100:
 *   Bay 41%        Standard 20.09, Golden 3.69, Blood 4.92, Copper 3.69, Mahogany 6.56, Honey 2.05, Wild 0
 *   Gray 24%       the gray coat itself (gray hides the base coat and any dun)
 *   Chestnut 17%   Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55 + Liver 1.02
 *   Black 13%      Nonfading 10.01, Fading 2.99
 *   Dun 5%         every dun coat together, on any base (Bay Dun, Grulla, Red Dun and Seal Dun)
 * Solved in order: gray (G/g 0.23 + G/G 0.01 = 0.24), dun on the 76 percent left (D/nd2 0.0658 = 5 / 76),
 * then the base mix on the 71 percent that are neither (e/e 0.2394 = 17 / 71, a/a 0.2407 = 13 / 54 of
 * the non-chestnut horses). No cream, silver, champagne, roan, pinto or leopard, so there are no leak
 * coats.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the A
 * copies are At: A/A 0.3401, A/At 0.1701, At/At 0.0213, A/a 0.1822, At/a 0.0456, a/a 0.2407. Seal brown
 * is At/At and At/a, 0.0669 / 0.7593 = 8.81 percent of the non-black, non-chestnut horses, and counts
 * inside the bay family (inside dun as Seal Dun, which is counted in the dun family). The bay coats keep
 * the other 91.19 percent (bayKept) of each bead shade. A modifier on the seal brown base has its own
 * name and is never bay: dun on it is Seal Dun.
 *
 * Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so the two are
 * tested together. Wild Bay has no shade weight, so it never rolls.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-jubgm), never read
 * from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed or the
 * migration fails here. Family and overlay shares are counted on a stream of their own (genotypes, one
 * million rolls); the horses of each family are named on a stream of their own per family. The last
 * test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own weight
 * would cause, and that none is above 0.15 points.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Pindos Pony.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunName = name => /Dun|Grulla/.test(name);
const grayName = name => name.endsWith('Grey');

// Seal brown (At/At 0.0213 and At/a 0.0456) is 0.0669 / 0.7593 of the non-black, non-chestnut horses.
const sealShare = 0.0669 / 0.7593;
const bayKept = 1 - sealShare;

// Bead targets (Equoria-jubgm "Equoria profile targets"): shares of all generated horses. The seed hits
// them directly (no leak coats), so each family's whole-breed percent is the bead's own number.
const beadFamilyTotal = { Bay: 41, Chestnut: 17, Black: 13 };
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1 };
const beadShade = {
  'Standard Bay': 19.9385,
  'Golden Bay': 3.6622,
  'Blood Bay': 4.8829,
  'Copper Bay': 3.6622,
  'Mahogany Bay': 6.5105,
  'Honey Bay': 2.0345,
  'Standard Chestnut': 4.93,
  'Red Chestnut': 5.44,
  'Light Chestnut': 1.87,
  'Golden Chestnut': 1.19,
  'Dark Chestnut': 1.785,
  'Liver Chestnut': 1.785,
  'Nonfading Black': 10.01,
  'Fading Black': 2.99,
};
// Whole-breed percent of a shade: the bead's shade percent, kept by the seal brown split for bay.
const shadePercent = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) * keptOfGroup[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the
// tolerance in points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', tolerance: 0.1 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', tolerance: 0.08 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', tolerance: 0.08 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', tolerance: 0.08 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', tolerance: 0.1 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', tolerance: 0.06 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.08 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.08 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.06 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.05 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.07 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.11 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.11 },
];

const isGray = genotype => genotype.G_Gray.includes('G');
const isDun = genotype => genotype.D_Dun.includes('D');
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackAgouti = genotype => genotype.A_Agouti === 'a/a';
// The non-gray, non-dun horses that make up each family; the dun horses of any base are the dun family.
const inFamily = {
  Bay: genotype => !chestnutBase(genotype) && !blackAgouti(genotype),
  Chestnut: genotype => chestnutBase(genotype),
  Black: genotype => !chestnutBase(genotype) && blackAgouti(genotype),
};

describe('Pindos Pony coat colors (Equoria-jubgm)', () => {
  let profile;
  const counts = new Map();
  const dunCounts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let dunWhole = 0;
  let grayWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Pindos Pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214650);
    const shadeRng = seededRng(20261214651);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasTobiano']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (grayName(phenotype.colorName) !== isGray(genotype)) {
        categoryMismatches++;
      }
      if (!isGray(genotype) && dunName(phenotype.colorName) !== isDun(genotype)) {
        categoryMismatches++;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214652);
    const dunRng = seededRng(20261214659);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214653 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      if (isDun(genotype)) {
        dunWhole++;
        if (i % 5 === 0) {
          const name = calculateBreedPhenotype(genotype, profile, dunRng).colorName;
          dunCounts.set(name, (dunCounts.get(name) ?? 0) + 1);
        }
        continue;
      }
      for (const [family, belongs] of Object.entries(inFamily)) {
        if (belongs(genotype)) {
          const name = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
          families[family].horses++;
          families[family].counts.set(name, (families[family].counts.get(name) ?? 0) + 1);
        }
      }
    }
  }, 200000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
  // Whole-breed share of a shade: its share of the horses of the family times the family target.
  const measuredShade = ({ names, family }) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
    beadFamilyTotal[family];
  const checkFamily = family => {
    for (const check of shadeChecks.filter(c => c.family === family)) {
      expect([
        check.names,
        Math.abs(measuredShade(check) - shadePercent(check.names, family)) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats and the grays, with the gray and dun categories matching the engine', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    const unknown = [...counts.keys()].filter(name => !known.has(name) && !dunName(name) && !grayName(name));
    expect(unknown).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    // the dun group holds the dun coats of every base, seal brown included
    for (const name of ['Bay Dun', 'Grulla', 'Red Dun']) {
      expect([name, dunCounts.has(name)]).toEqual([name, true]);
    }
    expect([...dunCounts.keys()].some(name => /Seal/.test(name))).toBe(true);
  });

  it('rolls gray 24 and dun 5 of the whole breed (gray hides dun)', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - 24)).toBeLessThan(0.15);
    expect(Math.abs((dunWhole / familyRolls) * 100 - 5)).toBeLessThan(0.1);
  });

  it('rolls bay 41, chestnut 17 and black 13 of the whole breed', () => {
    expect(Math.abs(wholePercent('Bay') - 41)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - 17)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Black') - 13)).toBeLessThan(0.15);
  });

  it('rolls seal brown inside bay (8.81 percent of it)', () => {
    const seal =
      (sealBrownNames.reduce((sum, name) => sum + (families.Bay.counts.get(name) ?? 0), 0) / families.Bay.horses) * 41;
    expect(Math.abs(seal - 41 * sealShare)).toBeLessThan(0.1);
    // no black coat is a seal brown: At/a is seal brown, only a/a is black
    expect([...families.Black.counts.keys()].every(name => blackNames.includes(name))).toBe(true);
  });

  it('rolls the six seal brown shades evenly (each 1/7 of the seal brown share)', () => {
    const each = (41 * sealShare) / 6;
    for (const name of sealBrownNames) {
      const share = ((families.Bay.counts.get(name) ?? 0) / families.Bay.horses) * 41;
      expect([name, Math.abs(share - each) < 0.05]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(300000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.57)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkFamily('Chestnut');
  });

  it('rolls the black shades at 0.77 / 0.23 of the black horses', () => {
    expect(families.Black.horses).toBeGreaterThan(80000);
    checkFamily('Black');
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[family];
      const scale = beadFamilyTotal[family] * keptOfGroup[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, dun and gray, with no cream, roan or pinto', () => {
    const open = ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'D/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
  });
});
