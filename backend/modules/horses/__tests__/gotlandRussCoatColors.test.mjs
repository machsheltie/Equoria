/**
 * Gotland Russ coat colors (Equoria-vow01). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed, in six
 * exclusive categories that sum to 100:
 *   Bay 52%             Standard 25.48, Golden 4.68, Blood 6.24, Copper 4.68, Mahogany 8.32, Honey 2.6, Wild 0
 *   Black 18%           Nonfading 13.86, Fading 4.14
 *   Chestnut 17%        Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55 + Liver 1.02
 *   Buckskin 8%         Classic 3.6, Golden 2.24, Buttermilk 1.36, Copper 0.8
 *   Palomino 4%         Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Leopard Complex 1%  every pattern coat together (the bead gives no pattern names)
 * Classified in the order leopard, then the base coat. Leopard (LP/lp 0.0098 + LP/LP 0.0002, one
 * percent of horses) hides the base colour, so the base mix is solved on the other 99 percent. No
 * gray, dun, roan, pinto, silver, champagne, splash or white among starting horses (the Swedish
 * standard excludes greying, true dun and dorsal piebald patterns). Breeding keeps any non-lethal
 * genotype whose alleles both belong to the breed, so two cream carriers can foal a Cr/Cr and two
 * leopard parents an LP/LP; this test covers starting horses only. Wild Bay has no shade weight: it comes from the
 * A+ pairs, rarely. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together.
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.141) rolls independently of base colour,
 * so palomino : buckskin follows chestnut : bay (about 1 : 3) and the bead's palomino 4 / buckskin 8
 * cannot both be hit. The shipped least-squares fit (e/e 0.204, a/a 0.2305, n/Cr 0.141 on the 99
 * percent) gives palomino 2.85 (bead 4), chestnut 17.35 (17), buckskin 8.55 (8, with Seal Buckskin
 * inside it), bay 52.09 (52, seal brown inside it) and black 18.16 (18). Cream on black names it
 * Smoky Black (2.56), counted in the black family, so plain Nonfading and Fading Black together are
 * 15.60 of the bead's 18 (their shade shares keep the bead's 77 : 23 split).
 *
 * SEAL BROWN (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 14.67% of the
 * bay-like horses (At/At and At/a) roll as seal brown, counted inside Bay, and the plain bay coats
 * keep 85.33 percent of the bay-like horses (plainBayTotal below). The same genotypes with cream are Seal Buckskin (1.25 of the whole breed), counted
 * with buckskin, not in Bay. No roan, dun or other modifier is allowed on At, so there is no Seal
 * Brown Roan or Seal Dun in this breed.
 *
 * Streams: one for the families (one million rolls) and one forced-genotype stream per shade family
 * (bay, seal brown, chestnut, black, buckskin, palomino): every rolled horse of a forced stream is a
 * member of that family, so its shade shares scale by the family's total in the whole breed
 * (hard-coded below from the documented fit). Each expected share is a hard-coded constant from the
 * bead's targets or the fit above, never computed from the seed file. Every tolerance is at most
 * 0.15 points of the breed, and every shade tolerance is below the shift a 0.05 change in its own
 * weight causes.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Gotland Russ.txt');
// Measured: about 4 s per 100,000 rolls on this laptop; the family stream (1,000,000 rolls) plus six
// forced streams of 100,000 took 65 s in one script run, so the 120 s timeout is about twice the run.
const familyRolls = 1000000;
const forcedRolls = 100000;
const tolerance = 0.15;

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
// 14.67% of the bay-like horses are seal brown (At/At 0.0103 + At/a 0.1026 over the non-a/a 0.7695).
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Documented fit, as percent of the whole breed (99 percent non-leopard x the locus weights):
// bay-like 52.09 (plain bay 44.45, seal brown 7.64), buckskin 8.22 (plain 7.02, Seal Buckskin
// 1.21), chestnut 17.35, palomino 2.74, black 18.07 (plain 15.60, Smoky Black 2.46), two Creams 0.53.
const plainBayTotal = 44.446;
const sealTotal = 7.643;
const chestnutFit = 17.348;
const plainBlackFit = 15.603;
const plainBuckskinTotal = 7.016;
const palominoFit = 2.739;
// Fitted family shares of the whole breed (percent), the numbers the cost check below compares with the bead.
const fitted = { bay: 52.09, buckskin: 8.22, black: 18.07, chestnut: 17.35, palomino: 2.74 };

// Each shade check: the names counted, the percent of the whole breed (the bead's share within its
// family, scaled by the documented fit), the forced stream, and the family and key that carry its
// weight; tolerance defaults to 0.15.
const shadeChecks = [
  { stream: 'bay', names: ['Standard Bay'], percent: (25.48 / 52) * plainBayTotal, family: 'Bay', key: 'standard' },
  { stream: 'bay', names: ['Golden Bay'], percent: (4.68 / 52) * plainBayTotal, family: 'Bay', key: 'light' },
  { stream: 'bay', names: ['Blood Bay'], percent: (6.24 / 52) * plainBayTotal, family: 'Bay', key: 'blood' },
  { stream: 'bay', names: ['Copper Bay'], percent: (4.68 / 52) * plainBayTotal, family: 'Bay', key: 'copper' },
  { stream: 'bay', names: ['Mahogany Bay'], percent: (8.32 / 52) * plainBayTotal, family: 'Bay', key: 'dark' },
  { stream: 'bay', names: ['Honey Bay'], percent: (2.6 / 52) * plainBayTotal, family: 'Bay', key: 'honey' },
  ...sealBrownNames.map((name, index) => ({
    stream: 'seal',
    names: [name],
    percent: sealTotal / 6,
    family: 'Seal Brown',
    key: sealKeys[index],
  })),
  {
    stream: 'chestnut',
    names: ['Standard Chestnut'],
    percent: (4.93 / 17) * chestnutFit,
    family: 'Chestnut',
    key: 'standard',
  },
  {
    stream: 'chestnut',
    names: ['Red Chestnut'],
    percent: (5.44 / 17) * chestnutFit,
    family: 'Chestnut',
    key: 'medium',
  },
  {
    stream: 'chestnut',
    names: ['Light Chestnut'],
    percent: (1.87 / 17) * chestnutFit,
    family: 'Chestnut',
    key: 'light',
  },
  {
    stream: 'chestnut',
    names: ['Golden Chestnut'],
    percent: (1.19 / 17) * chestnutFit,
    family: 'Chestnut',
    key: 'golden',
  },
  {
    stream: 'chestnut',
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: (3.57 / 17) * chestnutFit,
    family: 'Chestnut',
    key: 'dark',
  },
  {
    stream: 'black',
    names: ['Nonfading Black'],
    percent: (13.86 / 18) * plainBlackFit,
    family: 'Black',
    key: 'standard',
    tolerance: 0.1,
  },
  {
    stream: 'black',
    names: ['Fading Black'],
    percent: (4.14 / 18) * plainBlackFit,
    family: 'Black',
    key: 'faded',
    tolerance: 0.1,
  },
  {
    stream: 'buckskin',
    names: ['Classic Buckskin'],
    percent: (3.6 / 8) * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'standard',
  },
  {
    stream: 'buckskin',
    names: ['Golden Buckskin'],
    percent: (2.24 / 8) * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'golden',
  },
  {
    stream: 'buckskin',
    names: ['Buttermilk Buckskin'],
    percent: (1.36 / 8) * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'cream',
  },
  {
    stream: 'buckskin',
    names: ['Copper Buckskin'],
    percent: (0.8 / 8) * plainBuckskinTotal,
    family: 'Buckskin',
    key: 'copper',
  },
  ...[
    ['Classic Palomino', 1.4, 'standard'],
    ['Golden Palomino', 1.0, 'golden'],
    ['Light Palomino', 0.6, 'light'],
    ['Dark Palomino', 0.48, 'dark'],
    ['Chocolate Palomino', 0.32, 'chocolate'],
    ['Isabella Palomino', 0.2, 'isabella'],
  ].map(([name, beadShare, key]) => ({
    stream: 'palomino',
    names: [name],
    percent: (beadShare / 4) * palominoFit,
    family: 'Palomino',
    key,
    tolerance: 0.05,
  })),
];
const streamTotals = {
  bay: plainBayTotal,
  seal: sealTotal,
  chestnut: chestnutFit,
  black: plainBlackFit,
  buckskin: plainBuckskinTotal,
  palomino: palominoFit,
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Gotland Russ coat colors (Equoria-vow01)', () => {
  let profile;
  const families = new Map(); // every non-leopard horse by colour name
  let leopardCount = 0;
  const forcedStreams = {}; // stream name -> Map of colour name -> count
  const unexpected = new Set();
  let offList = 0;

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  // A forced profile: every locus the seed rolls stays on its real weights except the ones named.
  const forcedProfile = overrides => {
    const base = {
      E_Extension: 'E/E',
      A_Agouti: 'A/A',
      Cr_Cream: 'n/n',
      LP_LeopardComplex: 'lp/lp',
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

  const rollForced = (forced, seed) => {
    const rng = seededRng(seed);
    const counts = new Map();
    for (let i = 0; i < forcedRolls; i++) {
      bump(counts, namedBreedPhenotype(generateGenotype(forced, rng), forced, rng).colorName);
    }
    return counts;
  };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Gotland Russ.txt'));

    const familyRng = seededRng(20261214910);
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      const phenotype = namedBreedPhenotype(genotype, profile, familyRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (
        phenotype.isGrey ||
        phenotype.isWhite ||
        phenotype.isBrindle ||
        phenotype.isRoan ||
        phenotype.hasTobiano ||
        phenotype.hasFrameOvero ||
        phenotype.hasSabino ||
        phenotype.hasSplash
      ) {
        unexpected.add(phenotype.colorName);
      }
      if (phenotype.isAppaloosa) {
        leopardCount++;
      } else {
        bump(families, phenotype.colorName);
      }
    }

    forcedStreams.bay = rollForced(forcedProfile({}), 20261214911);
    forcedStreams.seal = rollForced(forcedProfile({ A_Agouti: 'At/a' }), 20261214912);
    forcedStreams.chestnut = rollForced(forcedProfile({ E_Extension: 'e/e' }), 20261214913);
    forcedStreams.black = rollForced(forcedProfile({ A_Agouti: 'a/a' }), 20261214914);
    forcedStreams.buckskin = rollForced(forcedProfile({ Cr_Cream: 'n/Cr' }), 20261214915);
    forcedStreams.palomino = rollForced(forcedProfile({ E_Extension: 'e/e', Cr_Cream: 'n/Cr' }), 20261214916);
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (families.get(name) ?? 0), 0) / familyRolls;
  const near = (value, percent, limit = tolerance) =>
    expect([value * 100, Math.abs(value * 100 - percent) < limit]).toEqual([value * 100, true]);

  it('rolls leopard complex at the bead target of 1 percent', () => {
    near(leopardCount / familyRolls, 1);
  });

  it('rolls bay, buckskin, black, chestnut and palomino at the documented fit', () => {
    near(share([...bayNames, ...sealBrownNames]), fitted.bay);
    near(share(sealBrownNames), sealTotal);
    near(share([...buckskinNames, 'Seal Buckskin']), fitted.buckskin);
    near(share(['Seal Buckskin']), 1.2064);
    near(share([...blackNames, 'Smoky Black']), fitted.black);
    near(share(['Smoky Black']), 2.463);
    near(share(chestnutNames), fitted.chestnut);
    near(share(palominoNames), fitted.palomino);
  });

  // The documented cost (owner question Q-DESK-727, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 52, fitted.bay, 0.09],
    ['black with Smoky Black', 18, fitted.black, 0.07],
    ['buckskin with Seal Buckskin', 8, fitted.buckskin, 0.22],
    ['chestnut', 17, fitted.chestnut, 0.35],
    ['palomino', 4, fitted.palomino, -1.26],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-727): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('names the seal brown with cream on its own and counts it with buckskin', () => {
    expect(families.has('Seal Buckskin')).toBe(true);
    expect(profile.shadeBias['Seal Brown']).toEqual({
      standard: 0.167,
      dark: 0.167,
      light: 0.167,
      black: 0.167,
      mahogany: 0.167,
      chocolate: 0.167,
    });
  });

  it('rolls each bay, seal brown, chestnut, black, buckskin and palomino shade at its share of the whole breed', () => {
    for (const { stream, names, percent, tolerance: limit } of shadeChecks) {
      const counts = forcedStreams[stream];
      const part = names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0);
      const measured = (part / forcedRolls) * streamTotals[stream];
      expect([names, Math.abs(measured - percent) < (limit ?? tolerance)]).toEqual([names, true]);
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
    only('palomino', palominoNames);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.has('Wild Bay')).toBe(true);
    expect(forcedStreams.bay.has('Wild Bay')).toBe(false); // this stream forces the plain bay pairs
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    expect(tolerance).toBeLessThanOrEqual(0.15);
    for (const { stream, names, family, key, tolerance: limit = tolerance } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const weightTotal = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const total = streamTotals[stream];
      const base = (weights[key] / weightTotal) * total;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = weightTotal - weights[key] + changed;
        return Math.abs((changed / changedTotal) * total - base);
      });
      expect([names, limit < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('rolls only the named coats, never gray, dun, roan, white, pinto or splash, and no genotype outside the starting list', () => {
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
    ]);
    expect([...families.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest about its starting pairs', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.859, 'n/Cr': 0.1356, 'Cr/Cr': 0.0054 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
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
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(share(twoCreamNames), 0.5346, 0.06);
  });
});
