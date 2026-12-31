/**
 * Canadian Sport Horse coat colors (Equoria-zg36a). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed, in seven
 * exclusive categories that sum to 100:
 *   Bay 47%        Standard 23.03, Golden 4.23, Blood 5.64, Copper 4.23, Mahogany 7.52, Honey 2.35, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Black 12%      Nonfading 9.24, Fading 2.76
 *   Grey 12%       every gray coat
 *   Palomino 2%    Classic 0.7, Golden 0.5, Light 0.3, Dark 0.24, Chocolate 0.16, Isabella 0.1
 *   Dun 1%         every coat named for dun (Bay Dun, Grulla, Red Dun and the cream and seal brown duns; a seal
 *                  brown dun with two Creams is named Seal Perlino: about 6 in 10 million, so 1% stays)
 *   Roan 2%        every coat named for roan (a roan with dun, cream or seal brown is counted as roan; a roan with two
 *                  Creams that is not bay, or has dun, has a name without Roan: 0.000992, so 1.999008 are named for it)
 * Categories are classified in the order gray, roan, dun, then the base coat; the seed file solves
 * its loci in the same order (gray 0.12, roan 0.0227 of the non-gray, dun 0.0116 of the rest).
 * No pinto, leopard, silver, champagne, splash or white among starting horses.
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.019, Cr/Cr 0.001) rolls independently of base
 * colour, and bays outnumber chestnuts about 2 to 1, so a palomino of 2 cannot be had without about 4 of an
 * unlisted Buckskin. The shipped fit keeps cream rare: Palomino 0.47 (bead 2) and an unlisted
 * Buckskin 0.91 (bead 0: the four rolled shades 0.816, Wild Buckskin 0.006 and Seal Buckskin 0.091);
 * cream on black names it Smoky Black (0.23), counted in the black family, so plain Nonfading and
 * Fading Black together are 11.86 of the bead's 12 (their shade shares keep the bead's 77 : 23 split). Bay (47.14 including seal brown)
 * and Chestnut (24.30) land within 0.3 of the bead. Dark and Liver Chestnut share one shade weight and split it
 * evenly, so the two are tested together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. The
 * Buckskin shade shares are documented defaults, not a bead target.
 *
 * SEAL BROWN (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 10% of the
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Canadian Sport Horse.txt');
// Measured: about 4 s per 100,000 rolls on this laptop; the whole file ran in about 60 s (setup about 50 s).
const familyRolls = 200000;
const forcedRolls = 100000;
// Bay holds 42 of the whole breed, so its shade shares need more rolls to stay inside 0.15 points.
const bayForcedRolls = 250000;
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
// Owner ruling 2026-12-11: 10% of the bay-like horses roll as seal brown.
const bayKept = 0.9;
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
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Cream Dun',
];

// Documented fit, as percent of the whole breed: bay-like horses 47.14 (plain bay coats 42.43, seal
// brown 4.71), buckskin 0.91, plain black 11.86 (Smoky Black the other 0.23), chestnut 24.30, palomino 0.47.
// Buckskin: 100 x 0.7082 (E_) x 0.019 (one Cream) x 0.85005 (no gray, roan or dun) = 1.143807, of which 0.7135 (A/A, A/a,
// A/At) = 0.8161 are the four rolled shades, 0.0056 (the A+ pairs) = 0.0064 Wild Buckskin and 0.0799 (At/At, At/a) = 0.0914
// Seal Buckskin; together 0.799 = 0.9139.
const bayFit = 1.003;
const plainBayTotal = 47 * bayKept * bayFit;
const sealTotal = 47 * (1 - bayKept) * bayFit;
const chestnutFit = 1.0125;
const plainBlackFit = 0.9882;
const plainBuckskinTotal = 0.8161;
// Fitted family shares of the whole breed (percent), the numbers the cost check below compares with the bead.
const fitted = { bay: 47.14, chestnut: 24.3, black: 12.09, palomino: 0.4713, buckskin: 0.9139 };

// Roan by name: the bead's 2 less the roans with two Creams that have a name without Roan. Roans with two Creams are 100 x 0.88
// (no gray) x 0.0227 (roan) x 0.001 (two Creams) = 0.0019976. Without Roan are the chestnuts (0.2918), blacks (0.7082 x 0.201)
// and seal browns (0.7082 x 0.0799), 0.49073338 together, and of the bays (the other 0.50926662) the 0.0116 with dun:
// 0.0019976 x (0.49073338 + 0.50926662 x 0.0116) = 0.000992.
const namedRoan = 1.999008;

// Each shade check: the names counted, the percent of the whole breed (the bead's share, scaled by
// the documented fit), the tolerance, the forced stream, and the family and key that carry its
// weight with the family's total in the whole breed.
const shadeChecks = [
  { stream: 'bay', names: ['Standard Bay'], percent: 23.03 * bayKept * bayFit, family: 'Bay', key: 'standard' },
  { stream: 'bay', names: ['Golden Bay'], percent: 4.23 * bayKept * bayFit, family: 'Bay', key: 'light' },
  { stream: 'bay', names: ['Blood Bay'], percent: 5.64 * bayKept * bayFit, family: 'Bay', key: 'blood' },
  { stream: 'bay', names: ['Copper Bay'], percent: 4.23 * bayKept * bayFit, family: 'Bay', key: 'copper' },
  { stream: 'bay', names: ['Mahogany Bay'], percent: 7.52 * bayKept * bayFit, family: 'Bay', key: 'dark' },
  { stream: 'bay', names: ['Honey Bay'], percent: 2.35 * bayKept * bayFit, family: 'Bay', key: 'honey' },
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
    percent: 6.96 * chestnutFit,
    family: 'Chestnut',
    key: 'standard',
    tolerance: 0.15,
  },
  {
    stream: 'chestnut',
    names: ['Red Chestnut'],
    percent: 7.68 * chestnutFit,
    family: 'Chestnut',
    key: 'medium',
    tolerance: 0.15,
  },
  {
    stream: 'chestnut',
    names: ['Light Chestnut'],
    percent: 2.64 * chestnutFit,
    family: 'Chestnut',
    key: 'light',
    tolerance: 0.15,
  },
  {
    stream: 'chestnut',
    names: ['Golden Chestnut'],
    percent: 1.68 * chestnutFit,
    family: 'Chestnut',
    key: 'golden',
    tolerance: 0.15,
  },
  {
    stream: 'chestnut',
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 5.04 * chestnutFit,
    family: 'Chestnut',
    key: 'dark',
    tolerance: 0.15,
  },
  {
    stream: 'black',
    names: ['Nonfading Black'],
    percent: 9.24 * plainBlackFit,
    family: 'Black',
    key: 'standard',
    tolerance: 0.1,
  },
  {
    stream: 'black',
    names: ['Fading Black'],
    percent: 2.76 * plainBlackFit,
    family: 'Black',
    key: 'faded',
    tolerance: 0.1,
  },
  {
    stream: 'buckskin',
    names: ['Classic Buckskin'],
    percent: 0.45 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'standard',
    tolerance: 0.01,
  },
  {
    stream: 'buckskin',
    names: ['Golden Buckskin'],
    percent: 0.28 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'golden',
    tolerance: 0.01,
  },
  {
    stream: 'buckskin',
    names: ['Buttermilk Buckskin'],
    percent: 0.17 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'cream',
    tolerance: 0.01,
  },
  {
    stream: 'buckskin',
    names: ['Copper Buckskin'],
    percent: 0.1 * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'copper',
    tolerance: 0.01,
  },
];
const streamRolls = {
  bay: bayForcedRolls,
  seal: forcedRolls,
  chestnut: forcedRolls,
  black: forcedRolls,
  buckskin: forcedRolls,
};
const streamTotals = {
  bay: plainBayTotal,
  seal: sealTotal,
  chestnut: 24 * chestnutFit,
  black: 12 * plainBlackFit,
  buckskin: plainBuckskinTotal,
};
const shadeTolerance = 0.15;

describe('Canadian Sport Horse coat colors (Equoria-zg36a)', () => {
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
      bump(counts, calculateBreedPhenotype(generateGenotype(forced, rng), forced, rng).colorName);
    }
    return counts;
  };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Canadian Sport Horse.txt'));

    const familyRng = seededRng(20261214);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, familyRng);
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

    forcedStreams.bay = rollForced(forcedProfile({}), 20261215, bayForcedRolls);
    forcedStreams.seal = rollForced(forcedProfile({ A_Agouti: 'At/a' }), 20261216, forcedRolls);
    forcedStreams.chestnut = rollForced(forcedProfile({ E_Extension: 'e/e' }), 20261217, forcedRolls);
    forcedStreams.black = rollForced(forcedProfile({ A_Agouti: 'a/a' }), 20261218, forcedRolls);
    forcedStreams.buckskin = rollForced(forcedProfile({ Cr_Cream: 'n/Cr' }), 20261219, forcedRolls);
    // Seal brown with dun and cream together is too rare for the family stream; force it.
    forcedStreams.sealDunskin = rollForced(
      forcedProfile({ A_Agouti: 'At/a', D_Dun: 'D/nd2', Cr_Cream: 'n/Cr' }),
      20261221,
      smallForcedRolls,
    );
    for (const [name, count] of rollForced(
      forcedProfile({ E_Extension: 'e/e', Cr_Cream: 'n/Cr' }),
      20261220,
      smallForcedRolls,
    )) {
      forcedPalomino.set(name, count);
    }
  }, 100000);

  const isRoan = name => name.endsWith('Roan');
  const share = names => names.reduce((sum, name) => sum + (families.get(name) ?? 0), 0) / familyRolls;
  const roanShare = () =>
    [...families.entries()].filter(([name]) => isRoan(name)).reduce((sum, [, count]) => sum + count, 0) / familyRolls;
  const dunShare = () => share(dunNames);
  const near = (value, percent, tolerance) =>
    expect([value * 100, Math.abs(value * 100 - percent) < tolerance]).toEqual([value * 100, true]);

  it('rolls gray, roan and dun at their bead targets', () => {
    // 200,000 seeded rolls: one standard deviation of a 12% share is about 0.07 points.
    near(grayCount / familyRolls, 12, 0.2);
    near(roanShare(), namedRoan, 0.15);
    near(dunShare(), 1, 0.15);
  });

  it('rolls bay, chestnut, black, palomino and the unlisted buckskin at the documented fit', () => {
    near(share([...bayNames, ...sealBrownNames]), fitted.bay, 0.3);
    near(share(sealBrownNames), sealTotal, 0.1);
    near(share(chestnutNames), fitted.chestnut, 0.3);
    near(share([...blackNames, 'Smoky Black']), fitted.black, 0.3);
    near(share(palominoNames), fitted.palomino, 0.08);
    near(share([...buckskinNames, 'Wild Buckskin', 'Seal Buckskin']), fitted.buckskin, 0.1);
  });

  // The documented cost (owner question Q-DESK-733, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 47, fitted.bay, 0.14],
    ['chestnut', 24, fitted.chestnut, 0.3],
    ['black with Smoky Black', 12, fitted.black, 0.09],
    ['palomino', 2, fitted.palomino, -1.53],
    ['unlisted buckskin', 0, fitted.buckskin, 0.91],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-733): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('names the seal brown modifiers on their own and counts them in their modifier family', () => {
    for (const name of ['Seal Dun', 'Seal Buckskin', 'Seal Brown Roan']) {
      expect([name, families.has(name)]).toEqual([name, true]);
    }
    expect(forcedStreams.sealDunskin.has('Seal Brown Dunskin')).toBe(true);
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
      const measured = (part / streamRolls[stream]) * streamTotals[stream];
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
    within('Dark Palomino', 0.12);
    within('Chocolate Palomino', 0.08);
    within('Isabella Palomino', 0.05);
  });

  const doubleCreamNames = [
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

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('rolls only the named coats, never white, pinto, leopard, splash or brindle, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      // Rare, so they may appear in the stream; the test above proves them from the genes.
      ...doubleCreamNames,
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
});
