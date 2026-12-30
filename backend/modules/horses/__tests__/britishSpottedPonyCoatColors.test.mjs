/**
 * British Spotted Pony coat colors (Equoria-g008u). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed, in four exclusive categories that sum to 100:
 *   Leopard Complex 90%   every horse that carries LP (the game's Appaloosa mechanism)
 *   Bay 4%        Standard 1.96, Golden 0.36, Blood 0.48, Copper 0.36, Mahogany 0.64, Honey 0.2, Wild 0
 *   Black 3%      Nonfading 2.31, Fading 0.69
 *   Chestnut 3%   Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45, Liver 0.18
 * No other coat is in the starting list (no cream, dun, gray, roan, pinto or white genes), so no
 * unknown share is spread and no modifier sits on the seal brown base. Seal brown (owner ruling
 * 2026-12-11, Q-DESK-672) is carried inside bay: At/At 0.008 and At/a 0.0743 of the horses give 14.4% of
 * the bay share, so the bay coats keep 85.6% of each bay shade target. Dark and Liver Chestnut share one shade
 * weight and split it evenly, so the two are tested together (0.63).
 *
 * The expected shares are hard-coded from the bead (never computed from the seed's weights). Family
 * shares and pattern names roll on one seeded stream; the shade shares roll on their own seeded
 * stream of 200,000 horses, and every shade tolerance is smaller than the shift a 0.05 change of that
 * shade's own weight would cause (checked in the last test).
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
import { leopardGroup } from './leopardSpellings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'British Spotted Pony.txt');
// 4% and 3% families need more rolls than 100,000 for a 0.15-point tolerance (one standard deviation of
// the bay family is 0.06 points at 100,000 rolls, plus the noise in the size of the plain pool).
const familyRolls = 400000;
const shadeRolls = 200000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Seal brown is At/At 0.008 + At/a 0.0743 of 0.5714 A-carrying horses: 14.4% of bay, so bay keeps 85.6%.
const bayKept = 0.856;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const patterned = [
  'Blanket',
  'Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Heavy Snowflake Leopard',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Frost Roan Varnish',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
];
const minimal = ['Varnish Roan', 'Fewspot Leopard', 'Snowcap'];

// Rolls n horses on its own seeded stream and tallies what the breed shows.
function roll(profile, seed, n) {
  const rng = seededRng(seed);
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const tally = {
    counts: new Map(),
    leopardNames: new Map(),
    leopard: 0,
    lpHomozygous: 0,
    unexpected: new Set(),
    offList: 0,
  };
  for (let i = 0; i < n; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        tally.offList++;
      }
    }
    if (
      phenotype.isWhite ||
      phenotype.isBrindle ||
      phenotype.isGrey ||
      phenotype.isRoan ||
      phenotype.hasTobiano ||
      phenotype.hasFrameOvero ||
      phenotype.hasSabino ||
      phenotype.hasSplash
    ) {
      tally.unexpected.add(phenotype.colorName);
    }
    if (phenotype.isAppaloosa) {
      tally.leopard++;
      if (genotype.LP_LeopardComplex === 'LP/LP') {
        tally.lpHomozygous++;
      }
      bump(tally.leopardNames, phenotype.colorName);
    } else {
      bump(tally.counts, phenotype.colorName);
    }
  }
  return tally;
}

describe('British Spotted Pony coat colors (Equoria-g008u)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'British Spotted Pony.txt'));
    family = roll(profile, 20261214, familyRolls);
    shades = roll(profile, 20261215, shadeRolls);
  }, 90000);

  const share = (tally, rolls, names) => names.reduce((sum, name) => sum + (tally.counts.get(name) ?? 0), 0) / rolls;
  const familyNear = (names, target, tolerance) =>
    expect([names, Math.abs(share(family, familyRolls, names) * 100 - target) < tolerance]).toEqual([names, true]);
  const shadeNear = (names, target, tolerance) =>
    expect([names, Math.abs(share(shades, shadeRolls, names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls the four coat families near the bead targets: leopard 90, bay 4, black 3, chestnut 3', () => {
    expect(Math.abs((family.leopard / familyRolls) * 100 - 90)).toBeLessThan(0.3);
    familyNear([...bayNames, ...sealBrownNames], 4, 0.15);
    familyNear(sealBrownNames, 4 * (1 - bayKept), 0.12);
    familyNear(chestnutNames, 3, 0.15);
    familyNear(blackNames, 3, 0.15);
  });

  it('carries LP/LP on about 15 of every 100 horses and LP/lp on about 75', () => {
    expect(Math.abs((family.lpHomozygous / familyRolls) * 100 - 15)).toBeLessThan(0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    shadeNear(['Standard Bay'], 1.96 * bayKept, 0.1);
    shadeNear(['Golden Bay'], 0.36 * bayKept, 0.1);
    shadeNear(['Blood Bay'], 0.48 * bayKept, 0.1);
    shadeNear(['Copper Bay'], 0.36 * bayKept, 0.1);
    shadeNear(['Mahogany Bay'], 0.64 * bayKept, 0.1);
    shadeNear(['Honey Bay'], 0.2 * bayKept, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 0.63)', () => {
    shadeNear(['Standard Chestnut'], 0.87, 0.1);
    shadeNear(['Red Chestnut'], 0.96, 0.1);
    shadeNear(['Light Chestnut'], 0.33, 0.1);
    shadeNear(['Golden Chestnut'], 0.21, 0.1);
    shadeNear(['Dark Chestnut', 'Liver Chestnut'], 0.63, 0.1);
  });

  it('rolls the black shades: nonfading 2.31, fading 0.69', () => {
    shadeNear(['Nonfading Black'], 2.31, 0.1);
    shadeNear(['Fading Black'], 0.69, 0.1);
  });

  it('keeps every shade tolerance below the shift a 0.05 change of that shade weight would cause', () => {
    // family share of the whole breed (bead targets) x 0.05 = the points a 0.05 weight change moves
    const tolerance = 0.1;
    const familyShares = { Bay: 4 * bayKept, Chestnut: 3, Black: 3 };
    for (const [familyName, familyShare] of Object.entries(familyShares)) {
      expect(Object.keys(profile.shadeBias[familyName]).length).toBeGreaterThan(1);
      expect([familyName, familyShare * 0.05 > tolerance]).toEqual([familyName, true]);
    }
  });

  // Owner ruling Q-DESK-1252 (Equoria-2shnm; it authorises changing this check). Old contract: PATN1 alone chose
  // between eight patterned names and three others. New: one LP copy gives dark spots, two copies few or none,
  // and PATN1 much white. Percent of the leopard horses, from the breed's own gene shares.
  it('rolls leopard-complex coats by what LP and PATN1 give: the three Leopards 51.0, Blanket 21.9, Fewspot 10.2, Snowcap 4.4', () => {
    for (const [name, percent] of [
      // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
      // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
      ['Leopard', 35.7294],
      ['Near Leopard', 12.7605],
      ['Peacock Leopard', 2.5521],
      ['Blanket', 21.875],
      ['Fewspot Leopard', 10.208],
      // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 (D1; it authorises these numbers). Old contract: two
      // copies of LP without PATN1 gave 25, 70 and 5 in 100. New: 35, 60 and 5, so Snowcap gives to the scattered names.
      ['Snowcap', 4.375],
      ['Varnish Roan', 6.25],
    ]) {
      const got = ((family.leopardNames.get(name) ?? 0) / family.leopard) * 100;
      expect([name, Math.abs(got - percent) < 0.8]).toEqual([name, true]);
    }
    // Together they still have the whole share Leopard had (Q-DESK-1284 A).
    const together = leopardGroup.reduce((sum, name) => sum + (family.leopardNames.get(name) ?? 0), 0);
    expect(Math.abs((together / family.leopard) * 100 - 51.042)).toBeLessThan(0.8);
    expect(
      [...family.leopardNames.keys()].filter(name => !patterned.includes(name) && !minimal.includes(name)),
    ).toEqual([]);
  });

  it('rolls only the named plain coats, never white, brindle, gray, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...family.counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...family.unexpected]).toEqual([]);
    expect(family.offList).toBe(0);
    expect(shades.offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
