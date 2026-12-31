/**
 * Turkoman horse coat colors (Equoria-cruak). The bead's targets (game estimates: the research gives no
 * counts, the breed is an Equoria reconstruction and never shown to players), as shares of the whole
 * generated breed, in six exclusive categories that sum to 100:
 *   Bay 34%        Standard 16.66, Golden 3.06, Blood 4.08, Copper 3.06, Mahogany 5.44, Honey 1.7, Wild 0
 *   Chestnut 29%   Standard 8.41, Red 9.28, Light 3.19, Golden 2.03, Dark 4.35, Liver 1.74
 *   Black 13%      Nonfading 10.01, Fading 2.99
 *   Gray 12%       every gray coat
 *   Buckskin 7%    Classic 3.15, Golden 1.96, Buttermilk 1.19, Copper 0.7
 *   Palomino 5%    Classic 1.75, Golden 1.25, Light 0.75, Dark 0.6, Chocolate 0.4, Isabella 0.25
 * The categories are classified gray first, then the plain base coat; the seed file solves its loci in
 * the same order (gray G/g 0.12, then the base mix over the 88 left: chestnut e/e 0.387, black a/a 0.24
 * of the non-chestnut horses, cream n/Cr 0.16). The breed has no dun, roan, pinto, silver or champagne.
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.16) is independent of base colour, so
 * palomino : buckskin is fixed near chestnut family : bay family (34 : 41) and the bead asks 5 : 7. The
 * minimax fit lands Chestnut 28.61 (target 29), Palomino 5.45 (target 5), Bay 34.44 (target 34) and
 * Buckskin 6.56 (target 7), Black family 12.95 (target 13). Cream also turns black into Smoky Black (2.07
 * of the 12.95), counted in the black family, so plain black is 10.88 and the bead's Nonfading 10.01 /
 * Fading 2.99 fall by the same 16 percent to 8.37 / 2.50 (the shade weights keep the exact 0.77 / 0.23).
 * Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together. Wild Bay has
 * no shade weight (no sourced low black-point evidence).
 *
 * Seal brown (owner ruling Q-DESK-672): 20% of the A copies became At, so 16.842% of the bay family
 * (0.128 of 0.76) rolls as seal brown and 83.158% stays plain Bay. Cream on seal brown is Seal Buckskin,
 * counted in the buckskin family. No roan, dun or pinto exists on this breed, so no other seal modifier
 * name can occur (the known-name check below would catch one).
 *
 * Expected shares below are hard-coded constants from the bead's targets and the documented cost
 * (family target x shade fraction x leak factor), never computed from the seed file. Two seeded streams:
 * the family shares (tolerance 0.3 points) come from a 300,000-roll stream; the shade shares (tolerance
 * at most 0.15 points, each smaller than the shift a 0.05 change of its own weight would cause) come
 * from their own, larger stream.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Turkoman horse.txt');
// Equoria-j6cg4: 500,000 and 1,000,000 rolls, not 300,000 and 500,000. The tolerances are unchanged and now hold four
// sampling deviations.
const familyRolls = 500000;
const shadeRolls = 1000000;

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

// Hard-coded model constants (percent of all horses, from the bead's targets and the documented fit):
// the bay family without cream is 34.438, of which 16.842% is seal brown (5.800, so plain Bay is
// 28.638); chestnut without cream 28.607; plain black 10.875; gray 12. One Cream is on 15.3 per cent (it was 16, and
// 0.7 have two now): palomino 5.2106; buckskin family (with Seal Buckskin) 6.2726 of which 1.0564 is Seal Buckskin
// (plain Buckskin 5.2162); Smoky Black 1.9808. Two Creams, not gray: 0.616, in no family.
const bayFamily = 34.438;
const plainBay = 28.638;
const sealFamily = 5.8;
const chestnutFamily = 28.607;
const palominoFamily = 5.2106;
const buckskinFamily = 6.2726;
const sealBuckskin = 1.0564;
// Wild Bay (A+) is counted inside bay, and Wild Buckskin inside buckskin; neither has a shade weight.
const wildBay = 0.2673;
const wildBuckskin = 0.0487;
const shadedBay = plainBay - wildBay;
const plainBuckskin = 5.2162;
const shadedBuckskin = plainBuckskin - wildBuckskin;
const smokyBlack = 1.9808;
const blackFamily = 12.856;
const plainBlack = 10.875;

const rollBreed = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = new Map(); // plain base coats by colour name
  let gray = 0;
  const unexpected = new Set();
  const flags = { pinto: 0, overlay: 0 };
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = namedBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isWhite || phenotype.isBrindle || phenotype.isAppaloosa) {
      unexpected.add(phenotype.colorName);
    }
    if (phenotype.hasTobiano || phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
      flags.pinto++;
    }
    const name = phenotype.colorName;
    if (phenotype.isRoan || name.includes('Roan') || name.includes('Dun') || name.includes('Grulla')) {
      flags.overlay++;
    }
    if (phenotype.isGrey) {
      gray++;
    } else {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return { counts, gray, unexpected, flags, offList, rolls };
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Turkoman horse coat colors (Equoria-cruak)', () => {
  let profile;
  let family;
  let shade;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Turkoman horse.txt'));
    family = rollBreed(profile, 20261215, familyRolls);
    shade = rollBreed(profile, 20261216, shadeRolls);
  }, 300000);

  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  const near = (sample, names, target, tolerance) =>
    expect([names, Math.abs(share(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls gray at its bead target of 12 and no pinto, dun or roan coat at all', () => {
    expect(Math.abs((family.gray / familyRolls) * 100 - 12)).toBeLessThan(0.3);
    expect(Math.abs((shade.gray / shadeRolls) * 100 - 12)).toBeLessThan(0.3);
    expect(family.flags).toEqual({ pinto: 0, overlay: 0 });
    expect(shade.flags).toEqual({ pinto: 0, overlay: 0 });
  });

  it('rolls the base families near the bead targets: bay 34 (with seal brown), chestnut 29, black 13', () => {
    near(family, [...bayNames, ...sealBrownNames], bayFamily, 0.3);
    near(family, sealBrownNames, sealFamily, 0.3);
    near(family, chestnutNames, chestnutFamily, 0.3);
    near(family, [...blackNames, 'Smoky Black'], 13, 0.3);
    near(family, [...blackNames, 'Smoky Black'], blackFamily, 0.2);
    near(family, ['Smoky Black'], smokyBlack, 0.3);
  });

  it('rolls palomino and buckskin at the documented cream fit, over palomino 5 and short of buckskin 7', () => {
    near(family, palominoNames, palominoFamily, 0.3);
    near(family, [...buckskinNames, 'Wild Buckskin', 'Seal Buckskin'], buckskinFamily, 0.3);
    // the cost: one cream rate serves both, so the bead's 5 : 7 cannot be met
    expect(share(family, palominoNames)).toBeGreaterThan(5);
    expect(share(family, [...buckskinNames, 'Wild Buckskin', 'Seal Buckskin'])).toBeLessThan(7);
    expect(share(family, chestnutNames)).toBeLessThan(29);
    expect(share(family, [...bayNames, ...sealBrownNames])).toBeGreaterThan(34);
  });

  it('rolls each bay shade at its bead share of the whole breed (seal brown taken out)', () => {
    near(shade, ['Standard Bay'], (16.66 / 34) * shadedBay, 0.15);
    near(shade, ['Golden Bay'], (3.06 / 34) * shadedBay, 0.15);
    near(shade, ['Blood Bay'], (4.08 / 34) * shadedBay, 0.15);
    near(shade, ['Copper Bay'], (3.06 / 34) * shadedBay, 0.15);
    near(shade, ['Mahogany Bay'], (5.44 / 34) * shadedBay, 0.15);
    near(shade, ['Honey Bay'], (1.7 / 34) * shadedBay, 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near(shade, [name], sealFamily / 6, 0.08);
    }
  });

  it('rolls Wild Bay from the A+ allele at its small share, not from a shade weight', () => {
    near(shade, ['Wild Bay'], wildBay, 0.03);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its bead share of the whole breed (Dark and Liver together)', () => {
    near(shade, ['Standard Chestnut'], (8.41 / 29) * chestnutFamily, 0.15);
    near(shade, ['Red Chestnut'], (9.28 / 29) * chestnutFamily, 0.15);
    near(shade, ['Light Chestnut'], (3.19 / 29) * chestnutFamily, 0.15);
    near(shade, ['Golden Chestnut'], (2.03 / 29) * chestnutFamily, 0.15);
    near(shade, ['Dark Chestnut', 'Liver Chestnut'], (6.09 / 29) * chestnutFamily, 0.15);
  });

  it('rolls the black shades at the bead split of plain black: nonfading 8.37, fading 2.50', () => {
    near(shade, ['Nonfading Black'], 0.77 * plainBlack, 0.15);
    near(shade, ['Fading Black'], 0.23 * plainBlack, 0.15);
    // the bead's Nonfading 10.01 / Fading 2.99 cannot both be met: Smoky Black takes 16 percent
    expect(share(shade, ['Nonfading Black'])).toBeLessThan(10.01);
    expect(share(shade, ['Fading Black'])).toBeLessThan(2.99);
  });

  it('rolls each palomino and buckskin shade at its bead fraction of the documented family', () => {
    near(shade, ['Classic Palomino'], 0.35 * palominoFamily, 0.1);
    near(shade, ['Golden Palomino'], 0.25 * palominoFamily, 0.1);
    near(shade, ['Light Palomino'], 0.15 * palominoFamily, 0.1);
    near(shade, ['Dark Palomino'], 0.12 * palominoFamily, 0.1);
    near(shade, ['Chocolate Palomino'], 0.08 * palominoFamily, 0.1);
    near(shade, ['Isabella Palomino'], 0.05 * palominoFamily, 0.1);
    near(shade, ['Classic Buckskin'], 0.45 * shadedBuckskin, 0.1);
    near(shade, ['Golden Buckskin'], 0.28 * shadedBuckskin, 0.1);
    near(shade, ['Buttermilk Buckskin'], 0.17 * shadedBuckskin, 0.1);
    near(shade, ['Copper Buckskin'], 0.1 * shadedBuckskin, 0.1);
    near(shade, ['Seal Buckskin'], sealBuckskin, 0.1);
    near(shade, ['Wild Buckskin'], wildBuckskin, 0.025);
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
      [plainBay, 'Bay', 'honey', 0.15],
      [plainBay, 'Bay', 'standard', 0.15],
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

  it('rolls only the named plain coats, never white, brindle or leopard, and no genotype outside the list', () => {
    const known = new Set([
      ...twoCreamNames,
      'Wild Buckskin',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    for (const sample of [family, shade]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.unexpected]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, no leopard or splash', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.84, 'n/Cr': 0.153, 'Cr/Cr': 0.007 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(shade, twoCreamNames, 0.616, 0.035);
    near(shade, ['Cremello'], 0.2384, 0.02);
    near(shade, ['Perlino'], 0.2364, 0.02);
    near(shade, ['Smoky Cream'], 0.0906, 0.0125);
    near(shade, ['Seal Perlino'], 0.0483, 0.009);
  });
});
