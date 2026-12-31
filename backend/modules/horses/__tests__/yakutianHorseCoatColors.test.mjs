/**
 * Yakutian horse founder colors (Equoria-3h6v5, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): G_Gray g/g 0.72, G/g 0.28; rabicano 0.08.
 * New contract: Grey takes ONE 5-point step up (g/g 0.67, G/g 0.33) and rabicano ONE 5-point step down (0.03). Nothing else moves.
 * Evidence: a 2025 Yana-type study reports the STX17 grey mutation in 56.36% of n=55 (selection method not stated) and breed
 * descriptions call the indigenous type mainly grey (direction only, never the quoted number). Rabicano has no pure-breed
 * evidence. Sooty, pangare and flaxen are ordinary shading with no direction (Q-DESK-650) and keep their values. No Cream and
 * no stand-in spotting pattern (Q-DESK-684).
 *
 * Expected shares are hard-coded percents, worked by exact enumeration over E x Agouti x Dun x Grey x Roan from the weights
 * above and the engine's own shade splits (the same for every breed), never read from the seed under test. The engine gives a
 * weight set holding 0.45/0.35/0.2 eleven slots (round(4.5)=5, round(3.5)=4, 2), so Red Roan shades are 5/11, 4/11, 2/11.
 * Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points (shade or name) or 0.3 (family).
 *
 * Coverage table (every family with a shadeBias entry, founder share of the breed; every number measured by script):
 *   family      founder share  stream (rolls, seed)                 tolerance (points)               sd multiple
 *   Bay         19.1030%       whole breed (1.5M, 20269301)         names 0.0797 to 0.0911           4.20
 *   Bay Dun      9.8410%       whole breed                          shades 0.0580 to 0.0667          4.20
 *   Black        9.5515%       whole breed                          each name 0.0731                 4.20
 *   Chestnut     7.9596%       whole breed                          names 0.0281 to 0.0602           4.20
 *   Seal Brown   3.1838%       forced At/a E/E (1.0M, 20269302)     0.1470 each of 7 shades          4.20
 *   Grulla       4.9205%       forced a/a E/E D/nd1 (1.3M, 20269303) 0.1473 each of 5 shades         4.20
 *   Red Dun      4.1004%       forced e/e D/nd1 (1.9M, 20269304)    0.1493, 0.1396, 0.1396           4.20
 *   Blue Roan    1.0613%       forced a/a E/E Rn/rn (1.9M, 20269305) 0.1493, 0.1493, 0.1219          4.20
 *   Red Roan     0.8844%       forced e/e Rn/rn (2.0M, 20269306)    0.1479, 0.1429, 0.1145           4.20
 *   rabicano     3% of horses  generateMarkings (500k, 20269307)    0.1013                           4.20
 * Grey (33%, six names, no shadeBias) is checked by name on the whole-breed stream; Seal Dun (1.64%) and Seal Brown Roan
 * (0.536%) are the seal brown modifiers this profile can produce and each has its own named share check.
 * Worst deviation of any share check over five other seed offsets (11, 22, 33, 44, 55 added to each seed, all passing), in sampling
 * deviations against the limit of 4.2: 2.71 (Grulla/standard), 3.03 (A_Agouti At/a), 3.40 (Mahogany Seal Brown), 2.42 (Grulla/standard),
 * 2.42 (Blue Roan/standard). Seeds are fixed and were not picked until a test passed. Runtime about 150 s the whole file.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yakutian horse.txt');

const wholeRolls = 1500000;
const markingRolls = 500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

// Shade checks use name/shade keys for the Dun and Roan families; other families carry the shade in the name.
const shadeKeyed = ['Bay Dun', 'Grulla', 'Red Dun', 'Blue Roan', 'Red Roan'];
const keyOf = ({ colorName, shade }) => (shadeKeyed.includes(colorName) ? `${colorName}/${shade}` : colorName);

const greyNames = ['Rose Grey', 'White Grey', 'Dapple Grey', 'Steel Grey', 'Light Dapple Grey', 'Fleabitten Grey'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Percent of the whole breed, hard-coded (Equoria-3h6v5).
const nameTargets = [
  ['Rose Grey', 11],
  ['Standard Bay', 9.27937],
  ['Dapple Grey', 7.33333],
  ['Nonfading Black', 4.77576],
  ['Fading Black', 4.77576],
  ['Bay Dun/standard', 3.93638],
  ['Steel Grey', 3.66667],
  ['White Grey', 3.66667],
  ['Fleabitten Grey', 3.66667],
  ['Light Dapple Grey', 3.66667],
  ['Mahogany Bay', 3.03],
  ['Bay Dun/light', 2.95229],
  ['Bay Dun/dark', 2.95229],
  ['Red Chestnut', 2.54707],
  ['Standard Chestnut', 2.30828],
  ['Blood Bay', 2.2725],
  ['Bay Roan', 2.12256],
  ['Golden Bay', 1.70437],
  ['Copper Bay', 1.70437],
  ['Red Dun/light', 1.64016],
  ['Seal Dun', 1.64016],
  ['Red Dun/standard', 1.23012],
  ['Red Dun/dark', 1.23012],
  ['Bay Dun Roan', 1.09344],
  ['Grulla/light', 0.9841],
  ['Grulla/standard', 0.9841],
  ['Grulla/mouse', 0.9841],
  ['Grulla/slate', 0.9841],
  ['Grulla/dark', 0.9841],
  ['Honey Bay', 0.94687],
  ['Light Chestnut', 0.87556],
  ['Dark Chestnut', 0.83576],
  ['Liver Chestnut', 0.83576],
  ['Golden Chestnut', 0.55717],
  ['Grulla Roan', 0.54672],
  ['Seal Brown Roan', 0.536],
  ['Standard Seal Brown', 0.53064],
  ['Dark Seal Brown', 0.53064],
  ['Light Seal Brown', 0.53064],
  ['Black Seal Brown', 0.53064],
  ['Mahogany Seal Brown', 0.53064],
  ['Chocolate Seal Brown', 0.53064],
  ['Red Dun Roan', 0.4556],
  ['Blue Roan/light', 0.42451],
  ['Blue Roan/standard', 0.42451],
  ['Red Roan/light', 0.402],
  ['Red Roan/standard', 0.3216],
  ['Blue Roan/dark', 0.21226],
  ['Wild Bay', 0.16556],
  ['Red Roan/dark', 0.1608],
];
const familyTargets = [
  { label: 'Grey (any name)', names: greyNames, percent: 33 },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 19.10304,
  },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 9.55152 },
  {
    label: 'Chestnut (visible)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 7.9596,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 3.18384 },
];
const genotypeTargets = [
  ['E_Extension', 'e/e', 20],
  ['E_Extension', 'E/e', 45],
  ['E_Extension', 'E/E', 35],
  ['G_Gray', 'g/g', 67],
  ['G_Gray', 'G/g', 33],
  ['Rn_Roan', 'rn/rn', 90],
  ['Rn_Roan', 'Rn/rn', 10],
  ['D_Dun', 'D/nd1', 22],
  ['D_Dun', 'D/nd2', 12],
  ['D_Dun', 'nd1/nd1', 10],
  ['D_Dun', 'nd1/nd2', 13],
  ['D_Dun', 'nd2/nd2', 43],
  ['A_Agouti', 'a/a', 30],
  ['A_Agouti', 'A/a', 35.64],
  ['A_Agouti', 'A/A', 15.84],
  ['A_Agouti', 'A+/A', 0.16],
  ['A_Agouti', 'A+/a', 0.36],
  ['A_Agouti', 'A/At', 8],
  ['A_Agouti', 'At/At', 1],
  ['A_Agouti', 'At/a', 9],
];
// Forced-loci streams for the shade families under 5% of founders: percent within the family.
const dun = { g: 'g/g', r: 'rn/rn' };
const forcedStreams = [
  {
    family: 'Seal Brown',
    loci: { E_Extension: 'E/E', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    rolls: 1000000,
    seed: 20269302,
    targets: sealNames.map(name => [name, 100 / 6]),
  },
  {
    family: 'Grulla',
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: dun.g, Rn_Roan: dun.r },
    rolls: 1300000,
    seed: 20269303,
    targets: ['light', 'standard', 'mouse', 'slate', 'dark'].map(shade => [`Grulla/${shade}`, 20]),
  },
  {
    family: 'Red Dun',
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', G_Gray: dun.g, Rn_Roan: dun.r },
    rolls: 1900000,
    seed: 20269304,
    targets: [
      ['Red Dun/light', 40],
      ['Red Dun/standard', 30],
      ['Red Dun/dark', 30],
    ],
  },
  {
    family: 'Blue Roan',
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    rolls: 1900000,
    seed: 20269305,
    targets: [
      ['Blue Roan/light', 40],
      ['Blue Roan/standard', 40],
      ['Blue Roan/dark', 20],
    ],
  },
  {
    family: 'Red Roan',
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    rolls: 2000000,
    seed: 20269306,
    targets: [
      ['Red Roan/light', 500 / 11],
      ['Red Roan/standard', 400 / 11],
      ['Red Roan/dark', 200 / 11],
    ],
  },
];
// Names this profile has no gene for (no Cream, Silver, Champagne, Pearl, Mushroom, white or pattern gene; nd1/nd2 are not Dun).
const neverRollNames = [
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Dun Roan',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Ivory Champagne',
  'Silver Bay',
  'Silver Buckskin',
  'Champagne',
  'Brindle',
];
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Yakutian horse coat colors (Equoria-3h6v5)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let rabicano = 0;
  const genotypeCounts = {};
  const flags = new Set();
  const counts = new Map();
  const forced = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yakutian horse.txt'));
    const rng = seededRng(20269301);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of ['E_Extension', 'G_Gray', 'Rn_Roan', 'D_Dun', 'A_Agouti']) {
        const key = `${locus} ${genotype[locus]}`;
        genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const key = keyOf(phenotype);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const base = generateGenotype(profile, seededRng(20269308));
    for (const stream of forcedStreams) {
      const genotype = { ...base, ...stream.loci };
      const streamRng = seededRng(stream.seed);
      const found = new Map();
      for (let i = 0; i < stream.rolls; i++) {
        const key = keyOf(calculateBreedPhenotype(genotype, profile, streamRng));
        found.set(key, (found.get(key) ?? 0) + 1);
      }
      forced.set(stream.family, found);
    }
    const markingRng = seededRng(20269307);
    for (let i = 0; i < markingRolls; i++) {
      if (generateMarkings(profile, 'Standard Bay', markingRng).modifiers.isRabicano) {
        rabicano++;
      }
    }
  }, 900000);

  const shareOf = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / wholeRolls) * 100;
  const near = (label, share, percent, count, cap) =>
    expect([label, Math.abs(share - percent) < shareTolerance(percent, count, cap)]).toEqual([label, true]);

  it('reads its own seed file: the parsed breed name is exactly Yakutian horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Yakutian horse');
    expect(offList).toBe(0);
  });

  it('pins the changed weights (Grey one 5-point step up, rabicano one step down) and leaves the rest as they were', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.67, 'G/g': 0.33 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.08, pangare: 0.1, rabicano: 0.03 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3564,
      'A/A': 0.1584,
      'A+/A': 0.0016,
      'A+/a': 0.0036,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.22,
      'D/nd2': 0.12,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.43,
    });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9, 'Rn/rn': 0.1 });
    for (const [locus, only] of [
      ['Cr_Cream', 'n/n'],
      ['Z_Silver', 'n/n'],
      ['Ch_Champagne', 'n/n'],
      ['W_DominantWhite', 'w/w'],
      ['TO_Tobiano', 'to/to'],
      ['O_FrameOvero', 'n/n'],
      ['SB1_Sabino1', 'n/n'],
      ['SW_SplashWhite', 'n/n'],
      ['LP_LeopardComplex', 'lp/lp'],
      ['PATN1_Pattern1', 'patn1/patn1'],
      ['EDXW', 'n/n'],
      ['MFSD12_Mushroom', 'N/N'],
      ['Prl_Pearl', 'n/n'],
      ['BR1_Brindle1', 'n/n'],
    ]) {
      expect([locus, profile.alleleWeights[locus]]).toEqual([locus, { [only]: 1 }]);
    }
    expect(profile.appearanceTendencyMeans).toEqual({
      modelVersion: 1,
      bayBlackDistribution: { value: 543, status: 'derived' },
      sooty: { value: 408, status: 'derived' },
      pangare: { value: 372, status: 'derived' },
      flaxen: { value: 359, status: 'derived' },
    });
  });

  it('rolls every founder genotype within tolerance of the hard-coded share', () => {
    for (const [locus, pair, percent] of genotypeTargets) {
      const share = ((genotypeCounts[`${locus} ${pair}`] ?? 0) / wholeRolls) * 100;
      near(`${locus} ${pair}`, share, percent, wholeRolls, familyCap);
    }
  });

  it('rolls exactly the listed coats, never a Cream, Silver, pearl, pattern or white name', () => {
    expect([...counts.keys()].sort()).toEqual(nameTargets.map(([name]) => name).sort());
    expect([...flags]).toEqual([]);
    for (const name of neverRollNames) {
      expect([name, counts.has(name)]).toEqual([name, false]);
    }
  });

  it.each(nameTargets)('rolls %s within 0.15 points of its share of the breed', (name, percent) => {
    near(name, shareOf([name]), percent, wholeRolls, shadeCap);
  });

  it('rolls each color family within 0.3 points', () => {
    for (const { label, names, percent } of familyTargets) {
      near(label, shareOf(names), percent, wholeRolls, familyCap);
    }
  });

  it.each(forcedStreams)('splits the $family shades within 0.15 points on a forced-loci stream', stream => {
    const found = forced.get(stream.family);
    expect([...found.keys()].sort()).toEqual(stream.targets.map(([name]) => name).sort());
    for (const [name, percent] of stream.targets) {
      near(name, ((found.get(name) ?? 0) / stream.rolls) * 100, percent, stream.rolls, shadeCap);
    }
  });

  it('marks 3% of horses rabicano (was 8%) through the real marking generator', () => {
    near('rabicano', (rabicano / markingRolls) * 100, 3, markingRolls, shadeCap);
  });

  it('sizes every check at 4 sampling deviations or more', () => {
    const multiples = [
      ...nameTargets.map(([name, p]) => [
        name,
        shareTolerance(p, wholeRolls, shadeCap) / sampleDeviation(p, wholeRolls),
      ]),
      ...genotypeTargets.map(([locus, pair, p]) => [
        `${locus} ${pair}`,
        shareTolerance(p, wholeRolls, familyCap) / sampleDeviation(p, wholeRolls),
      ]),
      ...familyTargets.map(({ label, percent }) => [
        label,
        shareTolerance(percent, wholeRolls, familyCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...forcedStreams.flatMap(({ targets, rolls }) =>
        targets.map(([name, p]) => [name, shareTolerance(p, rolls, shadeCap) / sampleDeviation(p, rolls)]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
