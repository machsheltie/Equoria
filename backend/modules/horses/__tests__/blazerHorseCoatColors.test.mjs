/**
 * Blazer horse founder colors (Equoria-3hsla, owner ruling Q-DESK-687). Targets are game estimates, never shown to players.
 *
 * Old contract (master before this round): Roan Rn/rn 0.03 (3 percent of starting horses) and Silver Z/n 0.04, shown on
 * non-chestnut bases only (about 2.7 percent of horses). New ruling (Q-DESK-687, 2026-12-14): about 1 percent roan and about
 * 1 percent visible silver, provisional founder targets; gray stays out; hidden silver on a chestnut horse is allowed.
 * New contract: Rn/rn 0.01 (1.0 percent of horses carry Roan). Z/n 0.015, so Silver is carried by 1.5 percent of horses; the
 * engine hides it on genetically chestnut horses (32 percent of horses, e/e), so visible Silver is 1.5 * 0.68 = 1.02 percent
 * before cream, dun and roan rename a few (enumerated: 1.0118 percent) and 0.48 percent of horses carry Silver hidden under
 * a chestnut coat, with no Silver in their name. Rn/rn and Z/n are independent of every other locus, so no other share
 * moves except by the small renaming of the roans and silvers.
 *
 * Every share below is a hard-coded percent of the whole breed, enumerated over all 720 E, A, Cr, D, Z and Rn genotypes
 * through the real generator weights and the real namer, with the engine's own shade slots swept at 770 even steps (every
 * slot count the breed's shade maps use divides 770); never read from the seed. Shade checks and name checks are capped at
 * 0.15 points, family and genotype checks at 0.3, each at 4.2 sampling deviations of its own share (the cap only binds on
 * the big shares, where 4.2 deviations are wider than the cap and the check is still at least 4 deviations).
 *
 * Coverage table (every family with a shadeBias entry in the seed; whole-breed stream 1,000,000 rolls, seed 20261401):
 *   family (shadeBias)  founder share  check                                     tolerance (points)  sd multiple
 *   Chestnut            26.8140%       4 shade names, family sum                 0.0957-0.1390 / 0.3  4.2 (all checks)
 *   Bay                 32.8667%       3 shade names, family sum                 0.1308-0.1390 / 0.3  4.2
 *   Seal Brown           5.2983%       7 shade names, family sum                 0.0348 / 0.3         4.2
 *   Black               17.9600%       2 shade names, family sum                 0.1287 / 0.3         4.2
 *   Palomino             2.3316%       3 shade names                             0.0605-0.0690        4.2
 *   Buckskin             2.8580%       3 shade names                             0.0690               4.2
 *   Smoky Black          1.5617%       name, 2 shades                            0.0427-0.0523        4.2
 *   Grulla               1.5617%       name, 3 shades                            0.0457-0.0524        4.2
 *   Red Dun              2.3316%       name, 3 shades                            0.0605-0.0690        4.2
 *   Bay Dun              2.8580%       name, 3 shades                            0.0690-0.0750        4.2
 *   Silver Grulla        0.0240%       name, 3 shades                            0.0066-0.0080        4.2
 *   Silver Buckskin      0.0435%       name, 3 shades                            0.0086-0.0108        4.2
 *   Silver Bay           0.5005%       name, 3 shades                            0.0312-0.0408        4.2
 *   Silver Black         0.2735%       name, 2 shades                            0.0286-0.0334        4.2
 *   Blue Roan            0.1986%       name, 3 shades                            0.0114-0.0239        4.2
 *   Red Roan             0.2729%       name, 6 shades                            0.0066-0.0285        4.2
 *   Visible Silver (all names with Silver) 1.0118%, named Roan (without Silver) 0.9899%: family checks, cap 0.3.
 *   Genotype shares on the whole stream: Roan carriers 1%, Silver carriers 1.5%, Silver on a chestnut horse (hidden) 0.48%,
 *   Chestnut carriers (e/e) 32%, E/e 42%, E/E 26%.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Dun, Seal Buckskin, Seal Brown Roan, Seal Brown Dunskin, Silver Seal and Silver Seal Brown Dun roll
 * at their shares; the other 27 never roll (no gene for them).
 * Runtime: see the report (beforeAll limit 300 s).
 * Seed: 20261401 (arbitrary, fixed before any run; not chosen to pass).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Blazer horse.txt');
const wholeRolls = 1000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const wholeSeed = 20261401;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of the whole breed, hard-coded. A key 'name|shade' is the engine's own shade for that named coat; a plain
// name is the coat name (plain Chestnut, Bay, Black and Seal Brown carry their shade in the name).
const shareTargets = [
  { key: 'Standard Bay', percent: 13.1467 },
  { key: 'Red Chestnut', percent: 10.7256 },
  { key: 'Golden Bay', percent: 9.86 },
  { key: 'Mahogany Bay', percent: 9.86 },
  { key: 'Nonfading Black', percent: 8.98 },
  { key: 'Fading Black', percent: 8.98 },
  { key: 'Light Chestnut', percent: 8.0442 },
  { key: 'Dark Chestnut', percent: 6.2097 },
  { key: 'Bay Dun', percent: 2.858 },
  { key: 'Bay Dun|dark', percent: 0.8574 },
  { key: 'Bay Dun|light', percent: 0.8574 },
  { key: 'Bay Dun|standard', percent: 1.1432 },
  { key: 'Red Dun', percent: 2.3316 },
  { key: 'Red Dun|dark red', percent: 0.6995 },
  { key: 'Red Dun|medium', percent: 0.6995 },
  { key: 'Red Dun|strawberry', percent: 0.9327 },
  { key: 'Liver Chestnut', percent: 1.8345 },
  { key: 'Smoky Black', percent: 1.5617 },
  { key: 'Smoky Black|faded', percent: 0.7809 },
  { key: 'Smoky Black|rich chocolate', percent: 0.7809 },
  { key: 'Grulla', percent: 1.5617 },
  { key: 'Grulla|burnished', percent: 0.4685 },
  { key: 'Grulla|silver grey', percent: 0.4685 },
  { key: 'Grulla|standard', percent: 0.6247 },
  { key: 'Golden Buckskin', percent: 1.1432 },
  { key: 'Golden Palomino', percent: 0.9327 },
  { key: 'Buttermilk Buckskin', percent: 0.8574 },
  { key: 'Classic Buckskin', percent: 0.8574 },
  { key: 'Standard Seal Brown', percent: 0.7569 },
  { key: 'Dark Seal Brown', percent: 0.7569 },
  { key: 'Light Seal Brown', percent: 0.7569 },
  { key: 'Sealskin', percent: 0.7569 },
  { key: 'Black Seal Brown', percent: 0.7569 },
  { key: 'Mahogany Seal Brown', percent: 0.7569 },
  { key: 'Chocolate Seal Brown', percent: 0.7569 },
  { key: 'Light Palomino', percent: 0.6995 },
  { key: 'Dark Palomino', percent: 0.6995 },
  { key: 'Silver Bay', percent: 0.5005 },
  { key: 'Silver Bay|brushed bronze', percent: 0.2002 },
  { key: 'Silver Bay|burnished', percent: 0.1502 },
  { key: 'Silver Bay|light', percent: 0.1502 },
  { key: 'Seal Buckskin', percent: 0.4677 },
  { key: 'Seal Dun', percent: 0.4607 },
  { key: 'Bay Roan', percent: 0.335 },
  { key: 'Silver Black', percent: 0.2735 },
  { key: 'Silver Black|rich black', percent: 0.1368 },
  { key: 'Silver Black|steel', percent: 0.1368 },
  { key: 'Red Roan', percent: 0.2729 },
  { key: 'Red Roan|amber', percent: 0.0496 },
  { key: 'Red Roan|cherry', percent: 0.0496 },
  { key: 'Red Roan|pinkish', percent: 0.0496 },
  { key: 'Red Roan|rose', percent: 0.0744 },
  { key: 'Red Roan|rust', percent: 0.0248 },
  { key: 'Red Roan|wine', percent: 0.0248 },
  { key: 'Dunskin', percent: 0.2485 },
  { key: 'Dunalino', percent: 0.2028 },
  { key: 'Blue Roan', percent: 0.1986 },
  { key: 'Blue Roan|charcoal', percent: 0.0397 },
  { key: 'Blue Roan|cool grey', percent: 0.0794 },
  { key: 'Blue Roan|steel', percent: 0.0794 },
  { key: 'Smoky Grulla', percent: 0.1358 },
  { key: 'Silver Seal', percent: 0.0815 },
  { key: 'Seal Brown Roan', percent: 0.0629 },
  { key: 'Silver Bay Dun', percent: 0.044 },
  { key: 'Silver Buckskin', percent: 0.0435 },
  { key: 'Silver Buckskin|burnished', percent: 0.0131 },
  { key: 'Silver Buckskin|frosted', percent: 0.0131 },
  { key: 'Silver Buckskin|golden', percent: 0.0174 },
  { key: 'Seal Brown Dunskin', percent: 0.0411 },
  { key: 'Bay Dun Roan', percent: 0.0289 },
  { key: 'Buckskin Roan', percent: 0.0289 },
  { key: 'Silver Grulla', percent: 0.024 },
  { key: 'Silver Grulla|gunmetal', percent: 0.0096 },
  { key: 'Silver Grulla|icy', percent: 0.0072 },
  { key: 'Silver Grulla|shadow', percent: 0.0072 },
  { key: 'Silver Smoky Black', percent: 0.0238 },
  { key: 'Red Dun Roan', percent: 0.0236 },
  { key: 'Palomino Roan', percent: 0.0236 },
  { key: 'Grulla Roan', percent: 0.0158 },
  { key: 'Silver Seal Brown Dun', percent: 0.0071 },
  { key: 'Silver Bay Roan', percent: 0.0051 },
  { key: 'Silver Dunskin', percent: 0.0038 },
  { key: 'Silver Blue Roan', percent: 0.003 },
  { key: 'Silver Dapple Grulla', percent: 0.0021 },
];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: ['Red Chestnut', 'Light Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
    percent: 26.814,
  },
  { label: 'Bay (plain)', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 32.8667 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.2983 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 17.96 },
  {
    label: 'Visible Silver (every name with Silver)',
    names: [
      'Silver Bay',
      'Silver Black',
      'Silver Seal',
      'Silver Bay Dun',
      'Silver Buckskin',
      'Silver Grulla',
      'Silver Smoky Black',
      'Silver Seal Brown Dun',
      'Silver Bay Roan',
      'Silver Dunskin',
      'Silver Blue Roan',
      'Silver Dapple Grulla',
    ],
    percent: 1.0118,
  },
  {
    label: 'Named Roan (without Silver)',
    names: [
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Seal Brown Roan',
      'Bay Dun Roan',
      'Buckskin Roan',
      'Palomino Roan',
      'Red Dun Roan',
      'Grulla Roan',
    ],
    percent: 0.9899,
  },
];
const genotypeShareTargets = [
  { label: 'Roan carriers', percent: 1 },
  { label: 'Silver carriers', percent: 1.5 },
  { label: 'Silver on a chestnut horse (hidden)', percent: 0.48 },
  { label: 'Chestnut carriers (e/e)', percent: 32 },
  { label: 'Chestnut carrier E/e', percent: 42 },
  { label: 'No Chestnut gene E/E', percent: 26 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the six the
// breed's Cream, Dun, Roan and Silver genes roll, and all the rest, which it has no gene for. The namer lockstep test
// keeps this complete.
const rollingSealModifierNames = [
  'Seal Buckskin',
  'Seal Dun',
  'Seal Brown Roan',
  'Seal Brown Dunskin',
  'Silver Seal',
  'Silver Seal Brown Dun',
];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Pearl Cream',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set(shareTargets.map(({ key }) => key.split('|')[0]));

describe('Blazer horse coat colors (Equoria-3hsla, Q-DESK-687)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let hiddenSilverNamedSilver = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, roan: 0, silver: 0, hiddenSilver: 0 };
  const nameCounts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Blazer horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      const silverCarrier = genotype.Z_Silver.includes('Z');
      if (silverCarrier) {
        genotypeCounts.silver++;
        if (genotype.E_Extension === 'e/e') {
          genotypeCounts.hiddenSilver++;
        }
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (silverCarrier && genotype.E_Extension === 'e/e' && phenotype.colorName.includes('Silver')) {
        hiddenSilverNamedSilver++;
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(shadeKey, (shadeCounts.get(shadeKey) ?? 0) + 1);
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Blazer horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Blazer horse');
    expect(offList).toBe(0);
  });

  it('sets Roan Rn/rn at 0.01 and Silver Z/n at 0.015 (Q-DESK-687), each pair of weights summing to 1', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.99, 'Rn/rn': 0.01 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.985, 'Z/n': 0.015 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    for (const locus of ['Rn_Roan', 'Z_Silver']) {
      expect(Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
    // Visible Silver is the carrier share on the 68 percent of horses that are not genetically chestnut.
    expect(0.015 * (1 - 0.32) * 100).toBeCloseTo(1.02, 10);
  });

  const genotypeShare = label =>
    ({
      'Roan carriers': genotypeCounts.roan,
      'Silver carriers': genotypeCounts.silver,
      'Silver on a chestnut horse (hidden)': genotypeCounts.hiddenSilver,
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
    })[label] / wholeRolls;

  it('rolls the genotypes at the hard-coded shares (Roan 1, Silver 1.5, hidden Silver 0.48, Extension 32 / 42 / 26)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  it('never names a genetically chestnut horse Silver, even when it carries Silver (silver stays hidden)', () => {
    expect(genotypeCounts.hiddenSilver).toBeGreaterThan(0);
    expect(hiddenSilverNamedSilver).toBe(0);
    expect([...nameCounts.keys()].filter(name => /Silver/.test(name) && /(Chestnut|Palomino|Red)/.test(name))).toEqual(
      [],
    );
  });

  const countOf = key => (key.includes('|') ? shadeCounts : nameCounts).get(key) ?? 0;
  const shareOf = keys => keys.reduce((sum, key) => sum + countOf(key), 0) / wholeRolls;
  const near = (keys, percent, cap) =>
    expect([keys, Math.abs(shareOf(keys) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      keys,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...nameCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, nameCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and engine shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { key, percent } of shareTargets) {
      near([key], percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, visible Silver, named Roan; cap 0.3)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('keeps gray, pinto, leopard, champagne, white and other patterns out', () => {
    expect([...nameCounts.keys()].filter(name => greyNames.includes(name) || name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    for (const locus of [
      'G_Gray',
      'TO_Tobiano',
      'O_FrameOvero',
      'SB1_Sabino1',
      'SW_SplashWhite',
      'LP_LeopardComplex',
      'Ch_Champagne',
      'W_DominantWhite',
    ]) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family, genotype) point cap', () => {
    const multiples = [
      ...shareTargets.map(({ key, percent }) => [key, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s by its own name', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, true]);
    near([name], shareTargets.find(({ key }) => key === name).percent, shadeCap);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
  });

  it('leaves Extension, Agouti, Cream, Dun, modifiers, markings and the derived mean unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.92, 'n/Cr': 0.08 });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.04,
      'D/nd2': 0.04,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.14,
      'nd2/nd2': 0.68,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.32,
      'A/a': 0.336,
      'A/A': 0.1664,
      'A/At': 0.0832,
      'At/At': 0.0104,
      'At/a': 0.084,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.12, pangare: 0.1, rabicano: 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 545, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.26, strip: 0.16, blaze: 0.14, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });
});
