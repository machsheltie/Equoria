/**
 * Polish Half-bred coat colors (Equoria-q4w64). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed, in seven
 * exclusive categories that sum to 100:
 *   Bay 46%        Standard 22.54, Golden 4.14, Blood 5.52, Copper 4.14, Mahogany 7.36, Honey 2.3, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3 + Liver 1.32
 *   Black 11%      Nonfading 8.47, Fading 2.53
 *   Gray 16%       every gray coat that is not pinto
 *   Pinto 3%       tobiano, a pattern over any coat (counted apart here)
 *   Palomino 1%    Classic 0.35, Golden 0.25, Light 0.15, Dark 0.12, Chocolate 0.08, Isabella 0.05
 *   Leopard 1%     leopard complex (LP) coats that are not pinto or gray
 * The categories are classified in the order tobiano, gray, leopard, then the plain base coat; the
 * seed file solves its loci in the same order. No dun, roan, silver, champagne, splash or other
 * pattern among starting horses.
 *
 * KNOWN COST (queued as an owner question): cream (carriers 0.011, of them 0.001 with two copies) rolls independently of base colour,
 * so palomino : buckskin follows chestnut : bay (about 1 : 2) and the bead's Palomino 1 with no
 * buckskin cannot both be hit. The shipped least-squares fit gives palomino about 0.22 (target 1)
 * and an unlisted Buckskin about 0.47 (target 0); bay 46.09 and chestnut 22.15 follow from the fit
 * and cream on black makes Smoky Black about 0.11, counted in the black family (so plain Nonfading
 * and Fading Black are the bead's shares of 11 less that). Dark and Liver Chestnut share one shade weight and
 * split it evenly, so the two are tested together. Wild Bay has no shade weight: it comes from the A+ pairs,
 * rarely.
 *
 * SEAL BROWN (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 14.67% of the
 * bay-like horses roll as seal brown (At/At and At/a, the brown end of the bay range) and the bay
 * coats keep bayKept; a seal brown with cream is named Seal Buckskin. No modifier on At/At exists
 * in this breed (no roan, dun or silver), so no other seal brown name appears.
 *
 * Three seeded streams: one for the overlays and families, one (longer) for the shades, and one on
 * forced cream profiles for the palomino and buckskin shade splits (they are too rare to test in
 * a whole-breed run). Each expected share is a hard-coded constant from the bead's targets (or the
 * documented fit above), never computed from the seed file.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams and two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-
 * colors; it authorizes changing this test). Old contract: a new horse has at most one Cream, two are for foals. New
 * contract: a new horse can have two, taken from the share of one copy, so the total of Cream carriers stays. Old
 * contract: a new horse has at most one leopard copy, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of leopard horses stays; only two copies make a Snowcap or a Fewspot
 * Leopard. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesByLpCopies } from './leopardSpellings.mjs';
import { namesWithLeopards } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Polish Half-bred.txt');
// Equoria-j6cg4: 1,000,000 family rolls, not 200,000. The tolerances are unchanged; the old size gave under two sampling
// deviations for the largest family, so a new random order could fail it by luck.
const familyRolls = 1000000;
const shadeRolls = 400000;
const forcedRolls = 20000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Owner ruling 2026-12-11: 14.67% of the researched bay share rolls as seal brown.
const bayKept = 0.8533;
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
const wildBuckskin = 'Wild Buckskin';

// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

// Fit factors of the documented cream cost: bay family 46.09 of 46, chestnut 22.15 of 22, plain
// black 0.989 of its 11 (Smoky Black takes the rest).
const bayFit = 1.0019;
const chestnutFit = 1.0068;
const plainBlackFit = 0.989;

// Each shade check: the names counted, the percent of the whole breed (the bead's share, scaled by
// the documented fit), the tolerance, and the family and key that carry its weight.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 22.3428 * bayKept * bayFit, family: 'Bay', key: 'standard', total: 46 * bayKept },
  { names: ['Golden Bay'], percent: 4.1038 * bayKept * bayFit, family: 'Bay', key: 'light', total: 46 * bayKept },
  { names: ['Blood Bay'], percent: 5.4717 * bayKept * bayFit, family: 'Bay', key: 'blood', total: 46 * bayKept },
  { names: ['Copper Bay'], percent: 4.1038 * bayKept * bayFit, family: 'Bay', key: 'copper', total: 46 * bayKept },
  { names: ['Mahogany Bay'], percent: 7.2956 * bayKept * bayFit, family: 'Bay', key: 'dark', total: 46 * bayKept },
  { names: ['Honey Bay'], percent: 2.2799 * bayKept * bayFit, family: 'Bay', key: 'honey', total: 46 * bayKept },
  ...sealBrownNames.map(name => ({
    names: [name],
    percent: (46 * (1 - bayKept) * bayFit) / 6,
    family: 'Seal Brown',
    key: ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'][sealBrownNames.indexOf(name)],
    total: 46 * (1 - bayKept),
  })),
  { names: ['Standard Chestnut'], percent: 6.38 * chestnutFit, family: 'Chestnut', key: 'standard', total: 22 },
  { names: ['Red Chestnut'], percent: 7.04 * chestnutFit, family: 'Chestnut', key: 'medium', total: 22 },
  { names: ['Light Chestnut'], percent: 2.42 * chestnutFit, family: 'Chestnut', key: 'light', total: 22 },
  { names: ['Golden Chestnut'], percent: 1.54 * chestnutFit, family: 'Chestnut', key: 'golden', total: 22 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 4.62 * chestnutFit,
    family: 'Chestnut',
    key: 'dark',
    total: 22,
  },
  {
    names: ['Nonfading Black'],
    percent: 8.47 * plainBlackFit,
    family: 'Black',
    key: 'standard',
    total: 11,
    tolerance: 0.11,
  },
  { names: ['Fading Black'], percent: 2.53 * plainBlackFit, family: 'Black', key: 'faded', total: 11 },
];
const shadeTolerance = 0.15;

describe('Polish Half-bred coat colors (Equoria-q4w64)', () => {
  let profile;
  const families = new Map(); // plain base coats by colour name, family stream
  const categories = new Map(); // exclusive overlay categories, family stream
  const shadeCounts = new Map(); // plain base coats by colour name, shade stream
  const unexpected = new Set();
  const forced = { palomino: new Map(), buckskin: new Map() };
  let offList = 0;
  let sealBuckskinFamilies = 0;

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Polish Half-bred.txt'));

    const familyRng = seededRng(20261214);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      const phenotype = namedBreedPhenotype(genotype, profile, familyRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.isWhite || phenotype.isBrindle || phenotype.hasSplash) {
        unexpected.add(phenotype.colorName);
      }
      if (phenotype.hasTobiano) {
        bump(categories, 'tobiano');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isAppaloosa) {
        bump(categories, 'leopard');
      } else {
        bump(families, phenotype.colorName);
      }
      if (phenotype.colorName === 'Seal Buckskin') {
        sealBuckskinFamilies++;
      }
    }

    const shadeRng = seededRng(20261216);
    for (let i = 0; i < shadeRolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, shadeRng), profile, shadeRng);
      if (!phenotype.hasTobiano && !phenotype.isGrey && !phenotype.isAppaloosa) {
        bump(shadeCounts, phenotype.colorName);
      }
    }

    // Forced cream profiles: the palomino (e/e, n/Cr) and buckskin (E/E, A/A, n/Cr) shade splits.
    const forcedProfile = (e, a) => ({
      ...profile,
      allowedAlleles: {
        ...profile.allowedAlleles,
        G_Gray: ['g/g'],
        TO_Tobiano: ['to/to'],
        LP_LeopardComplex: ['lp/lp'],
      },
      alleleWeights: {
        ...profile.alleleWeights,
        E_Extension: { [e]: 1 },
        A_Agouti: { [a]: 1 },
        Cr_Cream: { 'n/Cr': 1 },
        G_Gray: { 'g/g': 1 },
        TO_Tobiano: { 'to/to': 1 },
        LP_LeopardComplex: { 'lp/lp': 1 },
      },
    });
    const palominoProfile = forcedProfile('e/e', 'A/A');
    const buckskinProfile = forcedProfile('E/E', 'A/A');
    const forcedRng = seededRng(20261217);
    for (let i = 0; i < forcedRolls; i++) {
      bump(
        forced.palomino,
        namedBreedPhenotype(generateGenotype(palominoProfile, forcedRng), palominoProfile, forcedRng).colorName,
      );
      bump(
        forced.buckskin,
        namedBreedPhenotype(generateGenotype(buckskinProfile, forcedRng), buckskinProfile, forcedRng).colorName,
      );
    }
  }, 300000);

  const category = key => ((categories.get(key) ?? 0) / familyRolls) * 100;
  const familyShare = names => names.reduce((sum, name) => sum + (families.get(name) ?? 0), 0) / familyRolls;
  const shadeShare = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const nearFamily = (names, target, tolerance) =>
    expect([names, Math.abs(familyShare(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray, tobiano and leopard at their bead targets', () => {
    // 1,000,000 seeded rolls: one standard deviation of a 16% share is about 0.04 points.
    expect(Math.abs(category('tobiano') - 3)).toBeLessThan(0.15);
    expect(Math.abs(category('gray') - 16)).toBeLessThan(0.15);
    expect(Math.abs(category('leopard') - 1)).toBeLessThan(0.1);
  });

  it('rolls bay, chestnut, black and the cream coats at the documented fit', () => {
    nearFamily([...bayNames, ...sealBrownNames], 46.09, 0.2);
    nearFamily(sealBrownNames, 46 * (1 - bayKept), 0.2);
    nearFamily(chestnutNames, 22.15, 0.2);
    nearFamily([...blackNames, 'Smoky Black', 'Smoky Cream'], 11, 0.2);
    nearFamily(['Smoky Black'], 0.11, 0.06);
    nearFamily(palominoNames, 0.22, 0.08);
    nearFamily([...buckskinNames, wildBuckskin, 'Seal Buckskin'], 0.47, 0.1);
    // the documented cream cost keeps each listed family within 0.2 points of the bead target, except
    // palomino (0.78 short) and the unlisted buckskin (0.47 over)
    nearFamily([...bayNames, ...sealBrownNames], 46, 0.3);
    nearFamily(chestnutNames, 22, 0.3);
    expect(sealBuckskinFamilies).toBeGreaterThan(0);
  });

  it('rolls each bay, seal brown, chestnut and black shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      expect([names, Math.abs(shadeShare(names) * 100 - percent) < (tolerance ?? shadeTolerance)]).toEqual([
        names,
        true,
      ]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    expect(shadeCounts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    expect(shadeTolerance).toBeLessThanOrEqual(0.15);
    for (const { names, family, key, total, tolerance = shadeTolerance } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const weightTotal = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / weightTotal) * total;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = weightTotal - weights[key] + changed;
        return Math.abs((changed / changedTotal) * total - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('splits palomino and buckskin into their shades by the bead shares within each family', () => {
    const within = (counts, names, target, tolerance) => {
      const familyTotal = [...counts.values()].reduce((sum, value) => sum + value, 0);
      const part = names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
      expect([names, Math.abs(part / familyTotal - target) < tolerance]).toEqual([names, true]);
    };
    // 20,000 forced rolls: one standard deviation of a 35% share is about 0.003.
    expect([...forced.palomino.keys()].sort()).toEqual([...palominoNames].sort());
    within(forced.palomino, ['Classic Palomino'], 0.35, 0.02);
    within(forced.palomino, ['Golden Palomino'], 0.25, 0.02);
    within(forced.palomino, ['Light Palomino'], 0.15, 0.02);
    within(forced.palomino, ['Dark Palomino'], 0.12, 0.02);
    within(forced.palomino, ['Chocolate Palomino'], 0.08, 0.02);
    within(forced.palomino, ['Isabella Palomino'], 0.05, 0.02);
    within(forced.buckskin, ['Classic Buckskin'], 0.45, 0.02);
    within(forced.buckskin, ['Golden Buckskin'], 0.28, 0.02);
    within(forced.buckskin, ['Buttermilk Buckskin'], 0.17, 0.02);
    within(forced.buckskin, ['Copper Buckskin'], 0.1, 0.02);
  });

  it('rolls only the named plain coats, never white, splash or brindle, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    expect([...families.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest about its starting pairs', () => {
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.989, 'n/Cr': 0.01, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.9877, 'LP/lp': 0.0113, 'LP/LP': 0.001 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual([
      'A+/A',
      'A+/A+',
      'A+/At',
      'A+/a',
      'A/A',
      'A/At',
      'A/a',
      'At/At',
      'At/a',
      'a/a',
    ]);
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1);
    expect(profile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(1);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no pattern or gray covers, a group of their own
    nearFamily(twoCreamNames, 0.08, 0.012);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
