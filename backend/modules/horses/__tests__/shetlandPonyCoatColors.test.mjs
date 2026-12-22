/**
 * Shetland pony coat colors (Equoria-7r8mj). The bead's targets (game estimates: the British studbook
 * allows every coat except spotted and the research gives no counts; never shown to players), as shares
 * of the whole generated breed, in nine exclusive categories that sum to 100:
 *   Black 40%      Nonfading 30.8, Fading 9.2
 *   Bay 15%        Standard 7.35, Golden 1.35, Blood 1.8, Copper 1.35, Mahogany 2.4, Honey 0.75, Wild 0
 *   Chestnut 14%   Standard 4.06, Red 4.48, Light 1.54, Golden 0.98, Dark 2.1, Liver 0.84
 *   Pinto 12%      any tobiano flag, over any other coat
 *   Gray 6%        every gray coat that is not pinto
 *   Dun 5%         every dun name (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, Seal Dun)
 *   Roan 3%        every roan name (Blue Roan, Red Roan, Seal Brown Roan)
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 2%    Classic 0.9, Golden 0.56, Buttermilk 0.34, Copper 0.2
 * The categories are classified in the order pinto, gray, roan, dun, then the plain base coat; the seed
 * file solves its loci in the same order (tobiano 0.12, gray 6/88, roan 3/82, dun 5/79, base mix over
 * the 74 left).
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.146) is independent of base colour, so
 * palomino : buckskin is fixed near chestnut : bay (17 : 17), and the bead asks 3 : 2. The least-squares
 * rate gives Palomino 2.42 (target 3) and Buckskin 2.55 (target 2). Cream also turns black into Smoky
 * Black (5.84 of the 40), counted in the black family, so plain black is 34.13 and the bead's Nonfading
 * 30.8 / Fading 9.2 fall by the same 14.6 percent to 26.28 / 7.85 (the shade weights keep the exact
 * 0.77 / 0.23). Dark Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark and
 * Liver are tested together. Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Seal brown (owner ruling Q-DESK-672): 20% of the A copies became At, so 14.737% of the bay family
 * (0.0448 of 0.304) rolls as seal brown and 85.263% stays plain Bay. On a seal brown base a roan, dun
 * or tobiano keeps its own name (Seal Brown Roan, Seal Dun, Seal Brown Dunskin) and its own category:
 * seal brown horses are 3.476 of every 100 (E_ and At/At or At/a), so 0.104 of the 3 roan and 0.174 of
 * the 5 dun are seal-based. Cream on seal brown is Seal Buckskin, counted in the buckskin family.
 *
 * Expected shares below are hard-coded constants from the bead's targets and the documented cost
 * (family target x shade fraction x leak factor), never computed from the seed file. Three seeded
 * streams: the family shares come from a 100,000-roll stream; the shade shares (tolerance at most 0.15
 * points, each smaller than the shift a 0.05 change of its own weight would cause) come from their own,
 * larger stream; the seal-modifier names are counted in a third stream.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Shetland pony.txt');
const familyRolls = 100000;
const shadeRolls = 300000;
const sealRolls = 300000;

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
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Hard-coded model constants (percent of all horses): the bay family without cream is 14.908, of which
// 14.737% is seal brown (bayKept 0.85263); chestnut without cream 14.156; palomino 2.420; buckskin
// family (with Seal Buckskin) 2.549 of which 0.3756 is Seal Buckskin; Smoky Black 5.836.
const bayFamily = 14.908;
const bayKept = 0.85263;
const sealFamily = 2.197;
const chestnutFamily = 14.156;
const palominoFamily = 2.42;
const buckskinFamily = 2.549;
const sealBuckskin = 0.3756;
const plainBuckskin = 2.1732;
const plainBlack = 34.13;

const rollBreed = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive overlay categories
  const sealOverlay = { roan: 0, dun: 0 };
  const unexpected = new Set();
  const flags = { tobiano: 0, other: 0 };
  let offList = 0;
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isWhite || phenotype.isBrindle || phenotype.isAppaloosa) {
      unexpected.add(phenotype.colorName);
    }
    if (phenotype.hasTobiano) {
      flags.tobiano++;
    }
    if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
      flags.other++;
    }
    const name = phenotype.colorName;
    if (phenotype.hasTobiano) {
      bump(categories, 'pinto');
    } else if (phenotype.isGrey) {
      bump(categories, 'gray');
    } else if (phenotype.isRoan || name.includes('Roan')) {
      bump(categories, 'roan');
      if (name.includes('Seal')) {
        sealOverlay.roan++;
      }
    } else if (name.includes('Dun') || name.includes('Grulla')) {
      bump(categories, 'dun');
      if (name.includes('Seal')) {
        sealOverlay.dun++;
      }
    } else {
      bump(counts, name);
    }
  }
  return { counts, categories, sealOverlay, unexpected, flags, offList, rolls };
};

describe('Shetland pony coat colors (Equoria-7r8mj)', () => {
  let profile;
  let family;
  let shade;
  let seal;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Shetland pony.txt'));
    family = rollBreed(profile, 20261215, familyRolls);
    shade = rollBreed(profile, 20261216, shadeRolls);
    seal = rollBreed(profile, 20261217, sealRolls);
  }, 100000);

  const category = (sample, key) => ((sample.categories.get(key) ?? 0) / sample.rolls) * 100;
  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  const near = (sample, names, target, tolerance) =>
    expect([names, Math.abs(share(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (pinto 12, gray 6, dun 5, roan 3)', () => {
    expect(Math.abs(category(family, 'pinto') - 12)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'gray') - 6)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'dun') - 5)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'roan') - 3)).toBeLessThan(0.3);
  });

  it('builds pinto from tobiano only, 12 of all horses, with no frame overo, sabino or splash', () => {
    expect(Math.abs((family.flags.tobiano / familyRolls) * 100 - 12)).toBeLessThan(0.3);
    expect(family.flags.other).toBe(0);
    expect(shade.flags.other).toBe(0);
  });

  it('rolls the base families near the bead targets: black 40, bay 15 (with seal brown), chestnut 14', () => {
    near(family, [...blackNames, 'Smoky Black'], 40, 0.3);
    near(family, [...bayNames, ...sealBrownNames], 15, 0.3);
    near(family, sealBrownNames, sealFamily, 0.3);
    near(family, chestnutNames, 14, 0.3);
  });

  it('rolls palomino and buckskin at the documented cream fit, short of palomino 3 and over buckskin 2', () => {
    near(family, palominoNames, palominoFamily, 0.3);
    near(family, [...buckskinNames, 'Seal Buckskin', 'Sealskin'], buckskinFamily, 0.3);
    near(family, ['Smoky Black'], 5.836, 0.3);
    // the cost: one cream rate serves both, so the bead's 3 : 2 cannot be met
    expect(share(family, palominoNames)).toBeLessThan(3);
    expect(share(family, [...buckskinNames, 'Seal Buckskin', 'Sealskin'])).toBeGreaterThan(2);
  });

  it('rolls each bay shade at its bead share of the whole breed (seal brown taken out)', () => {
    near(shade, ['Standard Bay'], 7.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Golden Bay'], 1.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Blood Bay'], 1.8 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Copper Bay'], 1.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Mahogany Bay'], 2.4 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Honey Bay'], 0.75 * (bayFamily / 15) * bayKept, 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near(shade, [name], sealFamily / 6, 0.08);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shade.counts.has('Wild Bay')).toBe(true);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its bead share of the whole breed (Dark and Liver together)', () => {
    near(shade, ['Standard Chestnut'], 4.06 * (chestnutFamily / 14), 0.15);
    near(shade, ['Red Chestnut'], 4.48 * (chestnutFamily / 14), 0.15);
    near(shade, ['Light Chestnut'], 1.54 * (chestnutFamily / 14), 0.15);
    near(shade, ['Golden Chestnut'], 0.98 * (chestnutFamily / 14), 0.15);
    near(shade, ['Dark Chestnut', 'Liver Chestnut'], 2.94 * (chestnutFamily / 14), 0.15);
  });

  it('rolls the black shades at the bead split of plain black: nonfading 26.28, fading 7.85', () => {
    near(shade, ['Nonfading Black'], 0.77 * plainBlack, 0.15);
    near(shade, ['Fading Black'], 0.23 * plainBlack, 0.15);
    // the bead's Nonfading 30.8 / Fading 9.2 cannot both be met: Smoky Black takes 14.6 percent
    expect(share(shade, ['Nonfading Black'])).toBeLessThan(30.8);
    expect(share(shade, ['Fading Black'])).toBeLessThan(9.2);
  });

  it('rolls each palomino and buckskin shade at its bead fraction of the documented family', () => {
    near(shade, ['Classic Palomino'], 0.35 * palominoFamily, 0.1);
    near(shade, ['Golden Palomino'], 0.25 * palominoFamily, 0.1);
    near(shade, ['Light Palomino'], 0.15 * palominoFamily, 0.1);
    near(shade, ['Dark Palomino'], 0.12 * palominoFamily, 0.1);
    near(shade, ['Chocolate Palomino'], 0.08 * palominoFamily, 0.1);
    near(shade, ['Isabella Palomino'], 0.05 * palominoFamily, 0.1);
    near(shade, ['Classic Buckskin'], 0.45 * plainBuckskin, 0.1);
    near(shade, ['Golden Buckskin'], 0.28 * plainBuckskin, 0.1);
    near(shade, ['Buttermilk Buckskin'], 0.17 * plainBuckskin, 0.1);
    near(shade, ['Copper Buckskin'], 0.1 * plainBuckskin, 0.1);
    near(shade, ['Seal Buckskin', 'Sealskin'], sealBuckskin, 0.1);
  });

  it('keeps every shade tolerance below the shift a 0.05 change of its own weight would cause', () => {
    const shift = (familyShare, mapName, key) => {
      const weights = profile.shadeBias[mapName];
      const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
      expect(weights[key]).toBeGreaterThan(0);
      return (familyShare * 0.05) / total;
    };
    // [family share of all horses, map, key, tolerance used above]
    const checks = [
      [bayFamily * bayKept, 'Bay', 'honey', 0.15],
      [bayFamily * bayKept, 'Bay', 'standard', 0.15],
      [sealFamily, 'Seal Brown', 'standard', 0.08],
      [chestnutFamily, 'Chestnut', 'golden', 0.15],
      [plainBlack, 'Black', 'faded', 0.15],
      [palominoFamily, 'Palomino', 'isabella', 0.1],
      [plainBuckskin, 'Buckskin', 'copper', 0.1],
    ];
    for (const [familyShare, mapName, key, tolerance] of checks) {
      expect([mapName, key, tolerance < shift(familyShare, mapName, key)]).toEqual([mapName, key, true]);
    }
  });

  it('counts a roan or dun on a seal brown base in its own category, named Seal, never Bay Roan or Bay Dun', () => {
    // 3.476 of every 100 horses are seal brown based: 0.104 of the 3 roan and 0.174 of the 5 dun
    expect(Math.abs((seal.sealOverlay.roan / sealRolls) * 100 - 0.104)).toBeLessThan(0.06);
    expect(Math.abs((seal.sealOverlay.dun / sealRolls) * 100 - 0.174)).toBeLessThan(0.06);
    expect(seal.sealOverlay.roan).toBeGreaterThan(0);
    expect(seal.sealOverlay.dun).toBeGreaterThan(0);
  });

  it('rolls only the named plain coats, never white, brindle or leopard, and no genotype outside the list', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      'Sealskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    for (const sample of [family, shade, seal]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.unexpected]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, no leopard or splash', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
