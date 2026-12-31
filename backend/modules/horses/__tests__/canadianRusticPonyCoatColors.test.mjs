/**
 * Canadian Rustic Pony coat colors (Equoria-soebo). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed, in seven
 * exclusive categories that sum to 100:
 *   Dun 48%        every dun coat together (Bay Dun, Grulla, Red Dun and the cream and seal brown duns)
 *   Bay 24%        Standard 11.76, Golden 2.16, Blood 2.88, Copper 2.16, Mahogany 3.84, Honey 1.2, Wild 0
 *   Buckskin 12%   Classic 5.4, Golden 3.36, Buttermilk 2.04, Copper 1.2
 *   Grey 11%       every gray coat
 *   Black 2%       Nonfading 1.54, Fading 0.46
 *   Chestnut 2%    Standard 0.58, Red 0.64, Light 0.22, Golden 0.14, Dark 0.3 + Liver 0.12
 *   Roan 1%        every roan coat (a roan with dun, cream or seal brown is counted as roan)
 * Categories are classified in the order gray, roan, dun, then the base coat; the seed file solves
 * its loci in the same order (gray 0.11, roan 0.0112 of the non-gray, dun 0.5455 of the rest).
 * No pinto, leopard, silver, champagne, splash or white among starting horses.
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.33) rolls independently of base colour,
 * so it also lands on chestnut and black. The shipped least-squares fit gives chestnut 1.50 (bead 2)
 * and an unlisted Palomino 0.74 (bead 0); cream on black names it Smoky Black (0.63), counted in
 * the black family, so plain Nonfading and Fading Black together are 1.29 of the bead's 2 (their
 * shade shares keep the bead's 77 : 23 split). Bay (24.01) and Buckskin (11.83) land within 0.2 of
 * the bead. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together.
 * Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * SEAL BROWN (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 9.06% of the
 * bay-like horses (At/At and At/a) roll as seal brown and the bay coats keep bayKept. The seal
 * brown base also takes the other modifiers, each with its own name, and each is counted in its
 * modifier's family, not in Bay: Seal Dun and Seal Brown Dunskin (dun), Seal Buckskin (buckskin)
 * and Seal Brown Roan (roan).
 *
 * Streams: one for the overlays and families, and one forced-genotype stream per shade family
 * (bay, seal brown, chestnut, black, buckskin, palomino): every rolled horse of a forced stream is
 * a member of that family, so its shade shares scale by the family's total in the whole breed
 * (hard-coded below from the documented fit). Each expected share is a hard-coded constant from
 * the bead's targets or the fit above, never computed from the seed file. Every shade tolerance
 * is at most 0.15 points of the breed and below the shift a 0.05 change in its own weight causes.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Canadian Rustic Pony.txt');
// Measured: about 4 s per 100,000 rolls on this laptop; the whole file takes under 30 s.
const familyRolls = 200000;
const forcedRolls = 100000;
const smallForcedRolls = 20000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
// Owner ruling 2026-12-11: 9.06% of the bay-like horses roll as seal brown.
const bayKept = 0.9094;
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
const dunNames = [
  'Bay Dun',
  'Grulla',
  'Red Dun',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Perlino Dun',
  'Cremello Dun',
  'Smoky Cream Dun',
];

// Documented fit, as percent of the whole breed: plain bay coats 21.84 of the 24.01 bay-like
// horses (seal brown 2.18), plain buckskin 9.61 (Seal Buckskin the other 0.96), plain black
// 1.29, chestnut 1.50.
const bayFit = 1.0005;
const plainBayTotal = 24 * bayKept * bayFit;
const sealTotal = 24 * (1 - bayKept) * bayFit;
const chestnutFit = 0.7504;
const plainBlackFit = 0.6426;
const plainBuckskinTotal = 9.609;
// Fitted family shares of the whole breed (percent), the numbers the cost check below compares with the bead.
const fitted = { bay: 24.01, buckskin: 10.57, black: 1.86, chestnut: 1.5, palomino: 0.67 };

// Each shade check: the names counted, the percent of the whole breed (the bead's share, scaled by
// the documented fit), the tolerance, the forced stream, and the family and key that carry its
// weight with the family's total in the whole breed.
const shadeChecks = [
  { stream: 'bay', names: ['Standard Bay'], percent: 11.76 * bayKept * bayFit, family: 'Bay', key: 'standard' },
  { stream: 'bay', names: ['Golden Bay'], percent: 2.16 * bayKept * bayFit, family: 'Bay', key: 'light' },
  { stream: 'bay', names: ['Blood Bay'], percent: 2.88 * bayKept * bayFit, family: 'Bay', key: 'blood' },
  { stream: 'bay', names: ['Copper Bay'], percent: 2.16 * bayKept * bayFit, family: 'Bay', key: 'copper' },
  { stream: 'bay', names: ['Mahogany Bay'], percent: 3.84 * bayKept * bayFit, family: 'Bay', key: 'dark' },
  { stream: 'bay', names: ['Honey Bay'], percent: 1.2 * bayKept * bayFit, family: 'Bay', key: 'honey' },
  ...sealBrownNames.map((name, index) => ({
    stream: 'seal',
    names: [name],
    percent: sealTotal / 6,
    family: 'Seal Brown',
    key: sealKeys[index],
    tolerance: 0.05,
  })),
  {
    stream: 'chestnut',
    names: ['Standard Chestnut'],
    percent: 0.58 * chestnutFit,
    family: 'Chestnut',
    key: 'standard',
    tolerance: 0.04,
  },
  {
    stream: 'chestnut',
    names: ['Red Chestnut'],
    percent: 0.64 * chestnutFit,
    family: 'Chestnut',
    key: 'medium',
    tolerance: 0.04,
  },
  {
    stream: 'chestnut',
    names: ['Light Chestnut'],
    percent: 0.22 * chestnutFit,
    family: 'Chestnut',
    key: 'light',
    tolerance: 0.04,
  },
  {
    stream: 'chestnut',
    names: ['Golden Chestnut'],
    percent: 0.14 * chestnutFit,
    family: 'Chestnut',
    key: 'golden',
    tolerance: 0.04,
  },
  {
    stream: 'chestnut',
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 0.42 * chestnutFit,
    family: 'Chestnut',
    key: 'dark',
    tolerance: 0.04,
  },
  {
    stream: 'black',
    names: ['Nonfading Black'],
    percent: 1.54 * plainBlackFit,
    family: 'Black',
    key: 'standard',
    tolerance: 0.01,
  },
  {
    stream: 'black',
    names: ['Fading Black'],
    percent: 0.46 * plainBlackFit,
    family: 'Black',
    key: 'faded',
    tolerance: 0.01,
  },
  {
    stream: 'buckskin',
    names: ['Classic Buckskin'],
    percent: 0.45 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'standard',
  },
  {
    stream: 'buckskin',
    names: ['Golden Buckskin'],
    percent: 0.28 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'golden',
  },
  {
    stream: 'buckskin',
    names: ['Buttermilk Buckskin'],
    percent: 0.17 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'cream',
  },
  {
    stream: 'buckskin',
    names: ['Copper Buckskin'],
    percent: 0.1 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'copper',
  },
];
const streamTotals = {
  bay: plainBayTotal,
  seal: sealTotal,
  chestnut: 2 * chestnutFit,
  black: 2 * plainBlackFit,
  buckskin: plainBuckskinTotal,
};
const shadeTolerance = 0.15;
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('Canadian Rustic Pony coat colors (Equoria-soebo)', () => {
  let profile;
  const families = new Map(); // every horse by colour name, family stream
  let grayCount = 0;
  const forcedStreams = {}; // stream name -> Map of colour name -> count
  const forcedPalomino = new Map();
  const unexpected = new Set();
  let offList = 0;

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  // A forced profile: every locus the seed rolls stays on its real weights except the ones named.
  const forcedProfile = overrides => {
    const base = {
      E_Extension: 'E/E',
      A_Agouti: 'A/A',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      G_Gray: 'g/g',
      Rn_Roan: 'rn/rn',
      ...overrides,
    };
    const allowedAlleles = { ...profile.allowedAlleles };
    const alleleWeights = { ...profile.alleleWeights };
    for (const [locus, pair] of Object.entries(base)) {
      allowedAlleles[locus] = [pair];
      alleleWeights[locus] = { [pair]: 1 };
    }
    return { ...profile, allowedAlleles, alleleWeights };
  };

  const rollForced = (forced, seed, rolls) => {
    const rng = seededRng(seed);
    const counts = new Map();
    for (let i = 0; i < rolls; i++) {
      bump(counts, namedBreedPhenotype(generateGenotype(forced, rng), forced, rng).colorName);
    }
    return counts;
  };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Canadian Rustic Pony.txt'));

    const familyRng = seededRng(20261214);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      const phenotype = namedBreedPhenotype(genotype, profile, familyRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.hasSplash ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.isAppaloosa
      ) {
        unexpected.add(phenotype.colorName);
      }
      if (phenotype.isGrey) {
        grayCount++;
      } else {
        bump(families, phenotype.colorName);
      }
    }

    forcedStreams.bay = rollForced(forcedProfile({}), 20261215, forcedRolls);
    forcedStreams.seal = rollForced(forcedProfile({ A_Agouti: 'At/a' }), 20261216, forcedRolls);
    forcedStreams.chestnut = rollForced(forcedProfile({ E_Extension: 'e/e' }), 20261217, forcedRolls);
    forcedStreams.black = rollForced(forcedProfile({ A_Agouti: 'a/a' }), 20261218, forcedRolls);
    forcedStreams.buckskin = rollForced(forcedProfile({ Cr_Cream: 'n/Cr' }), 20261219, forcedRolls);
    for (const [name, count] of rollForced(
      forcedProfile({ E_Extension: 'e/e', Cr_Cream: 'n/Cr' }),
      20261220,
      smallForcedRolls,
    )) {
      forcedPalomino.set(name, count);
    }
  }, 120000);

  const isRoan = name => name.endsWith('Roan');
  const share = names => names.reduce((sum, name) => sum + (families.get(name) ?? 0), 0) / familyRolls;
  const roanShare = () =>
    [...families.entries()].filter(([name]) => isRoan(name)).reduce((sum, [, count]) => sum + count, 0) / familyRolls;
  const dunShare = () => share(dunNames);
  const near = (value, percent, tolerance) =>
    expect([value * 100, Math.abs(value * 100 - percent) < tolerance]).toEqual([value * 100, true]);

  it('rolls gray, roan and dun at their bead targets', () => {
    // 200,000 seeded rolls: one standard deviation of a 48% share is about 0.11 points.
    near(grayCount / familyRolls, 11, 0.2);
    near(roanShare(), 1, 0.1);
    // A seal brown with two Creams is Seal Perlino, with or without Dun: 0.13 of the 48.
    near(dunShare(), 47.87, 0.3);
  });

  it('rolls bay, buckskin, black, chestnut and palomino at the documented fit', () => {
    near(share([...bayNames, ...sealBrownNames]), fitted.bay, 0.2);
    near(share(sealBrownNames), sealTotal, 0.1);
    near(share([...buckskinNames, 'Seal Buckskin']), fitted.buckskin, 0.2);
    near(share([...blackNames, 'Smoky Black']), fitted.black, 0.1);
    near(share(chestnutNames), fitted.chestnut, 0.1);
    near(share(palominoNames), fitted.palomino, 0.08);
  });

  // The documented cost (owner question Q-DESK-722, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 24, fitted.bay, 0.01],
    ['buckskin with Seal Buckskin', 12, fitted.buckskin, -1.43],
    ['black with Smoky Black', 2, fitted.black, -0.14],
    ['chestnut', 2, fitted.chestnut, -0.5],
    ['unlisted palomino', 0, fitted.palomino, 0.67],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-722): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('names the seal brown modifiers on their own and counts them in their modifier family', () => {
    for (const name of ['Seal Dun', 'Seal Brown Dunskin', 'Seal Buckskin', 'Seal Brown Roan']) {
      expect([name, families.has(name)]).toEqual([name, true]);
    }
    expect(profile.shadeBias['Seal Brown']).toEqual({
      standard: 0.167,
      dark: 0.167,
      light: 0.167,
      black: 0.167,
      mahogany: 0.167,
      chocolate: 0.167,
    });
  });

  it('rolls each bay, seal brown, chestnut, black and buckskin shade at its share of the whole breed', () => {
    for (const { stream, names, percent, tolerance } of shadeChecks) {
      const counts = forcedStreams[stream];
      const part = names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
      const measured = (part / forcedRolls) * streamTotals[stream];
      expect([names, Math.abs(measured - percent) < (tolerance ?? shadeTolerance)]).toEqual([names, true]);
    }
  });

  it('puts every forced horse of a shade stream in that stream family', () => {
    const only = (stream, names) =>
      expect([...forcedStreams[stream].keys()].filter(name => !names.includes(name))).toEqual([]);
    only('bay', bayNames);
    only('seal', sealBrownNames);
    only('chestnut', chestnutNames);
    only('black', blackNames);
    only('buckskin', buckskinNames);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    expect(forcedStreams.bay.has('Wild Bay')).toBe(false); // this stream forces the plain bay pairs
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    expect(shadeTolerance).toBeLessThanOrEqual(0.15);
    for (const { stream, names, family, key, tolerance = shadeTolerance } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const weightTotal = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const total = streamTotals[stream];
      const base = (weights[key] / weightTotal) * total;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = weightTotal - weights[key] + changed;
        return Math.abs((changed / changedTotal) * total - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('splits palomino into its shades by the documented default shares', () => {
    const familyTotal = [...forcedPalomino.values()].reduce((sum, value) => sum + value, 0);
    const within = (name, target) =>
      expect([name, Math.abs((forcedPalomino.get(name) ?? 0) / familyTotal - target) < 0.02]).toEqual([name, true]);
    expect([...forcedPalomino.keys()].sort()).toEqual([...palominoNames].sort());
    within('Classic Palomino', 0.35);
    within('Golden Palomino', 0.25);
    within('Light Palomino', 0.15);
    within('Dark Palomino', 0.1222);
    within('Chocolate Palomino', 0.0778);
    within('Isabella Palomino', 0.05);
  });

  it('rolls only the named coats, never white, pinto, leopard, splash or brindle, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      'Smoky Black',
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      ...dunNames,
    ]);
    const roans = new Set([
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Seal Brown Roan',
      'Bay Dun Roan',
      'Red Dun Roan',
      'Grulla Roan',
      'Buckskin Roan',
      'Palomino Roan',
    ]);
    expect([...families.keys()].filter(name => !known.has(name) && !roans.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest about its starting pairs', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.67, 'n/Cr': 0.2971, 'Cr/Cr': 0.0329 });
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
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
    expect(profile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(0);
    expect(profile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(0);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(share(twoCreamNames), 2.9281, 0.16);
  });
});
