/**
 * Venezuelan Criollo horse coat colors (Equoria-89nld; corrected by Equoria-5exib, Q-DESK-681, Q-DESK-760). Targets are
 * game estimates, never observations, and are never shown to players.
 *
 * Old contract (Equoria-89nld): Cr_Cream n/n only, so no Palomino, Buckskin, Smoky or other cream coat; rabicano 0.05.
 * New contract (Equoria-5exib): Cr_Cream n/n 0.995, n/Cr 0.005 (about 1 in 200 starting horses carry one Cream copy; no
 * Cr/Cr founders, but two carriers can foal one); rabicano 0. Cream takes from every coat in proportion, so gray stays 60
 * and every other share is 99.5% of what it was. Gray, Dun, Agouti, Extension, markings, sooty, flaxen and pangare do not
 * move.
 *
 * Visible families before -> after, percent of founders: Gray 60 -> 60; Dun (Bayo, owner question Q-DESK-736) 14 ->
 * 13.93; Bay with Seal Brown 15 -> 14.9242; Chestnut 8 -> 7.9602; Black 3 -> 2.9856; Cream 0 -> 0.13; Dun with Cream
 * 0 -> 0.07; rabicano 5 -> 0.
 *
 * Expected shares are hard-coded (percent), never read from the seed under test. Each tolerance is 4.2 sampling
 * deviations, capped at 0.15 points for a name or shade (within the family on a forced stream) and 0.3 for a family.
 * Nonfading Black on the whole-breed stream was 0.03 at 500,000 rolls (1.4 deviations, so a correct generator failed about
 * 1 time in 6); it is now 0.0514 at 1.5M (4.2). The forced Black stream is what catches a 0.05 weight change: keep it.
 *
 * Coverage table (measured by script; "sd mult" is tolerance over one sampling deviation; "worst" is the largest
 * deviation in sampling deviations over seven seeds, the committed ones plus offsets 11, 22, 33, 44, 55 and 66):
 *   family / check                    founder share %     stream            rolls  tolerance (pts) sd mult  worst
 *   Gray family                       60                  whole             1.5M   0.1680          4.20     1.44
 *   Bay with Seal Brown family        14.9242             whole             1.5M   0.1222          4.20     2.41
 *     Bay shades                      0.620843-6.08426    whole             1.5M   0.0269-0.0820   4.20     2.31
 *   Seal Brown family                 2.50737             whole             1.5M   0.0536          4.20     1.86
 *     Seal Brown shades               0.358196            whole             1.5M   0.0205          4.20     2.56
 *   Chestnut family                   7.9602              whole             1.5M   0.0928          4.20     1.86
 *     Chestnut shades                 0.557214-2.54726    whole             1.5M   0.0255-0.0540   4.20     2.09
 *   Black family                      2.98556             whole             1.5M   0.0584          4.20     1.91
 *     Black shades                    0.68668-2.29888     whole             1.5M   0.0283-0.0514   4.20     1.94
 *   Dun family                        13.93               whole             1.5M   0.1187          4.20     1.95
 *     Bay Dun                         6.686               whole             1.5M   0.0857          4.20     2.01
 *     Red Dun                         4.28626             whole             1.5M   0.0695          4.20     1.91
 *     Grulla                          1.60761             whole             1.5M   0.0431          4.20     2.15
 *     Seal Dun                        1.35012             whole             1.5M   0.0396          4.20     1.04
 *   Cream family                      0.13                whole             1.5M   0.0124          4.20     1.27
 *     Palomino shades                 0.006667            whole             1.5M   0.0028          4.20     2.10
 *     Buckskin shades                 0.015599            whole             1.5M   0.0043          4.20     1.64
 *     Smoky Black                     0.015003            whole             1.5M   0.0042          4.20     2.66
 *     Seal Buckskin                   0.0126              whole             1.5M   0.0038          4.20     0.80
 *   Dun with Cream family             0.07                whole             1.5M   0.0091          4.20     1.57
 *     Dunalino                        0.021539            whole             1.5M   0.0050          4.20     2.05
 *     Dunskin                         0.033598            whole             1.5M   0.0063          4.20     2.01
 *     Smoky Grulla                    0.008078            whole             1.5M   0.0031          4.20     1.80
 *     Seal Brown Dunskin              0.006785            whole             1.5M   0.0028          4.20     1.31
 *   Cream carriers (n/Cr)             0.5                 whole             1.5M   0.0242          4.20     2.27
 *   Seal base Seal Dun                34.825 of At/At     forced At/At      2M     0.1415          4.20     1.58
 *   Seal base Seal Buckskin           0.325 of At/At      forced At/At      2M     0.0169          4.20     1.37
 *   Seal base Seal Brown Dunskin      0.175 of At/At      forced At/At      2M     0.0124          4.20     0.93
 *   Seal base plain (no Dun/Cream)    64.675 of At/At     forced At/At      2M     0.1420          4.20     1.51
 *     Seal shades (within plain)      16.6667 of family   forced At/At      2M     0.1292          4.20     2.79
 *   Black shades (within family)      23-77 of family     forced Black      1.5M   0.1443          4.20     0.69
 *   Palomino shades (within family)   16.67 of family     forced Palomino   1.5M   0.1278          4.20     2.25
 *   Buckskin shades (within family)   25 of family        forced Buckskin   1.5M   0.1485          4.20     2.50
 *   Smoky Black, Seal Buckskin, Bay Dun, Red Dun, Grulla, Seal Dun, Dunalino, Dunskin, Smoky Grulla and Seal Brown
 *   Dunskin have one shade each: their forced genotypes must give exactly that name.
 * Largest deviation over all seven seeds and every sampled check: 2.79 sampling deviations.
 * Fixed seeds, chosen before any run, none chosen to pass: whole-breed 20261222, seal base 20261223, shade streams
 * 20261231 onwards.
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
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Venezuelan Criollo horse.txt');
const breedName = 'Venezuelan Criollo horse';
const wholeSeed = 20261222;
const sealSeed = 20261223;
const shadeSeed = 20261231;
const wholeRolls = 1500000;
const sealRolls = 2000000;
const shadeRolls = 1500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => Math.sqrt((percent / 100) * (1 - percent / 100) * (1 / count)) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const each = (names, percent) => Object.fromEntries(names.map(name => [name, percent]));

// Percent of the whole breed, hard-coded (Equoria-5exib): every non-gray name a founder can have.
const nameTargets = {
  'Bay Dun': 6.686004,
  'Standard Bay': 6.028099,
  'Red Dun': 4.286261,
  'Red Chestnut': 2.547264,
  'Standard Chestnut': 2.308458,
  'Nonfading Black': 2.298884,
  'Mahogany Bay': 1.968359,
  Grulla: 1.607611,
  'Blood Bay': 1.476269,
  'Seal Dun': 1.350123,
  'Copper Bay': 1.107202,
  'Golden Bay': 1.107202,
  'Light Chestnut': 0.875622,
  'Dark Chestnut': 0.835821,
  'Liver Chestnut': 0.835821,
  'Fading Black': 0.68668,
  'Honey Bay': 0.615112,
  'Golden Chestnut': 0.557214,
  'Black Seal Brown': 0.417895,
  'Chocolate Seal Brown': 0.417895,
  'Dark Seal Brown': 0.417895,
  'Light Seal Brown': 0.417895,
  'Mahogany Seal Brown': 0.417895,
  'Standard Seal Brown': 0.417895,
  'Wild Bay': 0.114623,
  Dunskin: 0.026878,
  Dunalino: 0.017231,
  'Buttermilk Buckskin': 0.012364,
  'Classic Buckskin': 0.012364,
  'Copper Buckskin': 0.012364,
  'Golden Buckskin': 0.012364,
  'Smoky Black': 0.012002,
  'Seal Buckskin': 0.01008,
  'Smoky Grulla': 0.006462,
  'Seal Brown Dunskin': 0.005428,
  'Chocolate Palomino': 0.005334,
  'Classic Palomino': 0.005334,
  'Dark Palomino': 0.005334,
  'Golden Palomino': 0.005334,
  'Isabella Palomino': 0.005334,
  'Light Palomino': 0.005334,
  'Wild Buckskin': 0.000461,
};
// Two Creams: too rare to ask the stream for each name, so they may appear there and are checked together below.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];
// Dark Chestnut and Liver Chestnut split one shade weight, so they are checked together.
const darkChestnut = { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.671642 };
const familyTargets = [
  { label: 'Gray', names: greyNames, percent: 60 },
  { label: 'Dun', names: ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun'], percent: 13.93 },
  {
    label: 'Bay with Seal Brown',
    names: [
      'Standard Bay',
      'Golden Bay',
      'Blood Bay',
      'Copper Bay',
      'Mahogany Bay',
      'Honey Bay',
      'Wild Bay',
      ...sealNames,
    ],
    percent: 14.924237,
  },
  { label: 'Seal Brown', names: sealNames, percent: 2.507372 },
  {
    label: 'Chestnut',
    names: ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', ...darkChestnut.names],
    percent: 7.960199,
  },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 2.985564 },
  {
    label: 'Cream',
    names: [...palominoNames, ...buckskinNames, 'Wild Buckskin', 'Smoky Black', 'Seal Buckskin'],
    percent: 0.104,
  },
  { label: 'Dun with Cream', names: ['Dunalino', 'Dunskin', 'Smoky Grulla', 'Seal Brown Dunskin'], percent: 0.056 },
  { label: 'two Creams', names: twoCreamNames, percent: 0.04 },
];
// Names on the seal brown base, as percent of not-gray At/At horses (every modifier the profile can give it).
const sealModifierTargets = {
  'Seal Dun': 34.825,
  'Seal Buckskin': 0.26,
  'Seal Brown Dunskin': 0.14,
  // With or without Dun.
  'Seal Perlino': 0.1,
};
const plainSealPercent = 64.675;

// Forced-loci streams: one coat each, so the roll only picks the shade. Shares are percent of the family.
const fixed = { Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', G_Gray: 'g/g' };
const bayBase = { E_Extension: 'E/e', A_Agouti: 'A/a' };
const blackBase = { E_Extension: 'E/e', A_Agouti: 'a/a' };
const sealBase = { E_Extension: 'E/e', A_Agouti: 'At/a' };
const chestnutBase = { E_Extension: 'e/e', A_Agouti: 'A/a' };
const shadeStreams = [
  {
    family: 'Black',
    loci: { ...fixed, ...blackBase },
    shares: { 'Nonfading Black': 77, 'Fading Black': 23 },
  },
  {
    family: 'Palomino',
    loci: { ...fixed, ...chestnutBase, Cr_Cream: 'n/Cr' },
    shares: each(palominoNames, 100 / 6),
  },
  { family: 'Buckskin', loci: { ...fixed, ...bayBase, Cr_Cream: 'n/Cr' }, shares: each(buckskinNames, 25) },
].map((stream, index) => ({ ...stream, seed: shadeSeed + index }));
// Coats with a single name: the forced genotype must give exactly this name.
const singleShadeCoats = [
  ['Smoky Black', { ...blackBase, Cr_Cream: 'n/Cr' }],
  ['Bay Dun', { ...bayBase, D_Dun: 'D/nd2' }],
  ['Red Dun', { ...chestnutBase, D_Dun: 'D/nd2' }],
  ['Grulla', { ...blackBase, D_Dun: 'D/nd2' }],
  ['Seal Dun', { ...sealBase, D_Dun: 'D/nd2' }],
  ['Dunalino', { ...chestnutBase, Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' }],
  ['Dunskin', { ...bayBase, Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' }],
  ['Smoky Grulla', { ...blackBase, Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' }],
  ['Seal Brown Dunskin', { ...sealBase, Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' }],
  ['Cremello', { ...chestnutBase, Cr_Cream: 'Cr/Cr' }],
  ['Perlino', { ...bayBase, Cr_Cream: 'Cr/Cr' }],
  ['Seal Perlino', { ...sealBase, Cr_Cream: 'Cr/Cr' }],
  ['Smoky Cream', { ...blackBase, Cr_Cream: 'Cr/Cr' }],
];

// The check that guards each shade table: shade count, the family's percent of that check's stream, and the stream's
// size (Bay and Chestnut on the whole-breed stream, the others within the family).
const shadeGuards = [
  ['Bay', 6, 12.302244, wholeRolls],
  ['Chestnut', 5, 7.960199, wholeRolls],
  ['Black', 2, 100, shadeRolls],
  ['Seal Brown', 6, 100, sealRolls * (plainSealPercent / 100)],
  ['Palomino', 6, 100, shadeRolls],
  ['Buckskin', 4, 100, shadeRolls],
];

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isRoan',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
];

describe('Venezuelan Criollo horse coat colors (Equoria-89nld, Equoria-5exib)', () => {
  let profile;
  let parsedName;
  let offList = 0;
  const flags = new Set();
  const wrongCreamNames = new Set();
  const colorCounts = new Map();
  const creamPairs = new Map();
  const sealCounts = new Map();
  const shadeCounts = new Map();

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const total = (map, keys) => keys.reduce((sum, key) => sum + (map.get(key) ?? 0), 0);
  const forced = loci => ({ ...generateGenotype(profile, seededRng(1)), ...loci });

  beforeAll(() => {
    ({ name: parsedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), `${breedName}.txt`));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(creamPairs, genotype.Cr_Cream);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of flagNames) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      bump(colorCounts, phenotype.colorName);
    }
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, sealRng),
        E_Extension: 'E/E',
        A_Agouti: 'At/At',
        G_Gray: 'g/g',
      };
      const { colorName } = calculateBreedPhenotype(genotype, profile, sealRng);
      noteWrongCreamName(wrongCreamNames, genotype, colorName);
      bump(sealCounts, colorName);
    }
    for (const { family, loci, seed } of shadeStreams) {
      const genotype = forced(loci);
      const shadeRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < shadeRolls; i++) {
        bump(tallies, namedBreedPhenotype(genotype, profile, shadeRng).colorName);
      }
      shadeCounts.set(family, tallies);
    }
  }, 600000);

  const near = (label, count, outOf, percent, cap) => {
    const share = (count / outOf) * 100;
    expect([label, share, Math.abs(share - percent) < shareTolerance(percent, outOf, cap)]).toEqual([
      label,
      share,
      true,
    ]);
  };

  it('reads its own seed file, and only listed genotypes roll', () => {
    expect(parsedName).toBe(breedName);
    expect(offList).toBe(0);
  });

  it('has the corrected Cream weights and no rabicano', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0 });
    // An rng of 0 is the lowest possible roll: any rabicano chance above zero would show.
    expect(generateBooleanModifiers(profile.booleanModifiersPrevalence, 'Standard Bay', () => 0)).toEqual({
      isSooty: true,
      isFlaxen: false,
      hasPangare: true,
      isRabicano: false,
    });
  });

  it('leaves Extension, Agouti, Dun, Gray and the old shade tables as before', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3077, 'E/e': 0.4, 'E/E': 0.2923 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1667,
      'A/a': 0.528,
      'A/A': 0.1056,
      'A/At': 0.0533,
      'At/At': 0.0067,
      'At/a': 0.1333,
      'A+/A': 0.0011,
      'A+/a': 0.0053,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.35, 'nd2/nd2': 0.65 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.4, 'G/g': 0.55, 'G/G': 0.05 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({
      standard: 0.29,
      medium: 0.32,
      light: 0.11,
      golden: 0.07,
      dark: 0.21,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Cremello Dun',
      'Dunalino',
      'Dunskin',
      'Grulla',
      'Palomino',
      'Perlino',
      'Perlino Dun',
      'Red Dun',
      'Seal Brown',
      'Seal Brown Dunskin',
      'Seal Buckskin',
      'Seal Dun',
      'Seal Perlino',
      'Smoky Black',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Smoky Grulla',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('rolls every listed name and no other, with no white, roan or pinto', () => {
    const listed = [...Object.keys(nameTargets), ...darkChestnut.names, ...greyNames, ...twoCreamNames];
    expect([...colorCounts.keys()].filter(name => !listed.includes(name))).toEqual([]);
    const required = [...Object.keys(nameTargets), ...darkChestnut.names];
    expect(required.filter(name => !colorCounts.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });

  it.each(familyTargets)('rolls the $label family at its share of founders', ({ label, names, percent }) => {
    near(label, total(colorCounts, names), wholeRolls, percent, familyCap);
  });

  it.each(Object.entries(nameTargets))('rolls %s at its share of founders', (name, percent) => {
    near(name, total(colorCounts, [name]), wholeRolls, percent, shadeCap);
  });

  it('rolls Dark and Liver Chestnut together at their share of founders', () => {
    near('Dark + Liver Chestnut', total(colorCounts, darkChestnut.names), wholeRolls, darkChestnut.percent, shadeCap);
  });

  it('rolls one Cream copy on 4 in 1,000 founders and two on 1 in 1,000', () => {
    near('n/Cr', creamPairs.get('n/Cr') ?? 0, wholeRolls, 0.4, shadeCap);
    near('Cr/Cr', creamPairs.get('Cr/Cr') ?? 0, wholeRolls, 0.1, shadeCap);
    expect([...creamPairs.keys()].sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
  });

  it.each(Object.entries(sealModifierTargets))('gives the seal brown base %s at its share of it', (name, percent) => {
    expect([...sealCounts.keys()].sort()).toEqual([...sealNames, ...Object.keys(sealModifierTargets)].sort());
    near(name, total(sealCounts, [name]), sealRolls, percent, shadeCap);
  });

  it('splits the plain seal brown base evenly into its six shades', () => {
    const plain = total(sealCounts, sealNames);
    near('plain Seal Brown', plain, sealRolls, plainSealPercent, familyCap);
    for (const name of sealNames) {
      near(name, total(sealCounts, [name]), plain, 100 / 6, shadeCap);
    }
  });

  it.each(shadeStreams)('rolls the $family shades within the family on their own stream', ({ family, shares }) => {
    const tallies = shadeCounts.get(family);
    expect([...tallies.keys()].sort()).toEqual(Object.keys(shares).sort());
    for (const [name, percent] of Object.entries(shares)) {
      near(name, total(tallies, [name]), shadeRolls, percent, shadeCap);
    }
  });

  it.each(singleShadeCoats)('names the forced %s genotype', (name, loci) => {
    const rng = seededRng(shadeSeed);
    const genotype = forced({ ...fixed, ...loci });
    for (let i = 0; i < 20; i++) {
      expect(namedBreedPhenotype(genotype, profile, rng).colorName).toBe(name);
    }
  });

  it('names the forced Seal Buckskin genotype Seal Buckskin in every shade', () => {
    const rng = seededRng(shadeSeed);
    const genotype = forced({ ...fixed, ...sealBase, Cr_Cream: 'n/Cr' });
    const names = new Set();
    for (let i = 0; i < 200; i++) {
      names.add(namedBreedPhenotype(genotype, profile, rng).colorName);
    }
    expect([...names].sort()).toEqual(['Seal Buckskin']);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    let checked = 0;
    for (const [family, count, familyPercent, rolls] of shadeGuards) {
      const weights = profile.shadeBias[family];
      const sum = Object.values(weights).reduce((all, value) => all + value, 0);
      expect([family, Object.keys(weights).length]).toEqual([family, count]);
      for (const [shade, weight] of Object.entries(weights)) {
        const base = (weight / sum) * familyPercent;
        const tolerance = shareTolerance(base, rolls, shadeCap);
        for (const delta of [0.05, -0.05]) {
          const changed = Math.max(0, weight + delta);
          const shift = Math.abs((changed / (sum - weight + changed)) * familyPercent - base);
          expect([family, shade, tolerance < shift]).toEqual([family, shade, true]);
        }
        checked++;
      }
    }
    expect(checked).toBe(29);
  });

  it('lets two Cream carriers foal a horse with two Cream copies', () => {
    const parent = forced({ ...bayBase, Cr_Cream: 'n/Cr' });
    const rng = seededRng(20261224);
    const copies = new Set();
    for (let i = 0; i < 500; i++) {
      copies.add(inheritColorGenotype(parent, parent, profile, rng).Cr_Cream.split('Cr').length - 1);
    }
    expect([...copies].sort()).toEqual([0, 1, 2]);
  });
});
