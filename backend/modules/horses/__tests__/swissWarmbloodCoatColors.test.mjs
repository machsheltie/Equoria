/**
 * Swiss Warmblood founder colors (Equoria-wupyn; Q-DESK-680 A, Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Targets are game
 * estimates, never shown to players.
 *
 * Evidence (home studbook ZVCH/FECH): Elite Suisse mare list 2026 has 12 Rappe among 670 CH mares, the Swiss Breed Classic
 * 3-year-old catalogues 2019 and 2021-2025 (n=280) none, so Black takes one 5-point step into the Bay family. Unique von Gurbrue
 * CH is registered as bay tobiano from a tobiano sire line (no lab certificate seen), so Tobiano is added at 1 in 200.
 *
 * Old contract (seed on master): A_Agouti a/a 0.20, A/a 0.384, A/A 0.2048, A/At 0.1024, At/At 0.0128, At/a 0.096; TO_Tobiano
 * locked at to/to. New contract: a/a 0.15 and the other five x 1.0625 (A/a : At/a = 0.8 : 0.2, A/A : A/At : At/At =
 * 0.64 : 0.32 : 0.04, Q-DESK-672); TO/to 0.005, to/to 0.995, no TO/TO. Cream, Grey, Extension, Dun, shades, markings and
 * modifiers do not move. Existing horses keep their genes.
 *
 * Visible families before and after, percent of founders (exact enumeration through the real namer): Black 12.277 -> 9.208,
 * Bay 42.431 -> 45.083, Seal Brown 6.679 -> 7.096, Buckskin 0.866 -> 0.920, Smoky Black 0.251 -> 0.188, Seal Buckskin
 * 0.136 -> 0.145; Chestnut 23.873, Palomino 0.487 and Grey 13 unchanged.
 *
 * Expected shares are hard-coded percents of the whole breed, never read from the seed under test (arithmetic: not grey 0.87;
 * chestnut e/e 0.28; black, bay and seal brown = 0.87 x 0.72 x Agouti, times 0.98 for n/n or 0.02 for n/Cr; each family split by
 * its seed shade weights; Grey 13 split by the genotype hash over the listed genotypes). Tolerances are 4.2 sampling deviations
 * capped at 0.15 points for a name or shade and 0.3 for a family or an Agouti genotype share. Dark Chestnut and Liver Chestnut
 * are one shade split by the genotype hash. Tobiano changes no coat name; it is its own flag.
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the committed
 * seeds plus offsets 11, 22, 33, 44, 55 and 66, against a limit of 4.2):
 *   family / check             share %    stream                 tolerance      sd mult   worst
 *   Chestnut family            23.8728    whole (1.5M)           0.1462         4.20      2.24
 *     Chestnut names                      whole (1.5M)           0.0443-0.1008  4.20      0.75-3.40
 *   Bay family                 45.0828    whole (1.5M)           0.1706         4.20      2.06
 *     Bay names                           whole (1.5M)           0.1173-0.1318  4.20      1.34-2.28
 *   Seal Brown family          7.0964     whole (1.5M)           0.0881         4.20      2.54
 *     Seal Brown names                    whole (1.5M)           0.0344         4.20      1.32-3.61
 *   Black family               9.2081     whole (1.5M)           0.0992         4.20      3.19
 *     Black names                         whole (1.5M)           0.0719         4.20      2.05-2.35
 *   Palomino family            0.4872     whole (1.5M)           0.0239         4.20      1.06
 *     Palomino names                      whole (1.5M)           0.0131-0.0151  4.20      1.59-2.40
 *     Palomino within family              forced (2.0M)          0.1361-0.1455  4.20      1.02-2.95
 *   Buckskin family            0.9201     whole (1.5M)           0.0327         4.20      2.08
 *     Buckskin names                      whole (1.5M)           0.0180-0.0208  4.20      1.22-1.90
 *     Buckskin within family              forced (2.0M)          0.1361-0.1455  4.20      1.54-2.83
 *   Smoky Black (one shade)    0.1879     whole (1.5M)           0.0149         4.20      0.98
 *   Seal Buckskin (modifier)   0.1448     whole (1.5M)           0.0130         4.20      1.21
 *   Grey family                13         whole (1.5M)           0.1153         4.20      1.57
 *     Grey names                          whole (1.5M)           0.0303-0.0694  4.20      1.34-2.99
 *   Agouti genotypes (six)                whole (1.5M)           0.0397-0.1685  4.20      0.96-3.69
 *   Cream n/Cr                 2          whole (1.5M)           0.0480         4.20      1.99
 *   Tobiano TO/to              0.5        whole (1.5M)           0.0242         4.20      1.82
 * Largest deviation over all seven seeds and every check: 3.69 sampling deviations. Seeds: whole-breed 20261222, forced
 * 20261223 (Palomino), 20261224 (Buckskin), 20261225 (Smoky Black); fixed before any run, none chosen to pass.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Swiss Warmblood.txt');
const wholeSeed = 20261222;
const wholeRolls = 1500000;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Percent of the whole breed, hard-coded (see the header).
const nameTargets = {
  'Standard Bay': 21.90105,
  'Red Chestnut': 7.6393,
  'Mahogany Bay': 7.15136,
  'Standard Chestnut': 6.92311,
  'Blood Bay': 5.36352,
  'Fading Black': 4.60404,
  'Nonfading Black': 4.60404,
  'Rose Grey': 4.33333,
  'Copper Bay': 4.02264,
  'Golden Bay': 4.02264,
  'Dapple Grey': 2.88889,
  'Light Chestnut': 2.62601,
  'Dark Chestnut': 2.50664,
  'Liver Chestnut': 2.50664,
  'Honey Bay': 2.2348,
  'Golden Chestnut': 1.6711,
  'Fleabitten Grey': 1.44444,
  'Light Dapple Grey': 1.44444,
  'Steel Grey': 1.44444,
  'White Grey': 1.44444,
  'Black Seal Brown': 1.18273,
  'Chocolate Seal Brown': 1.18273,
  'Dark Seal Brown': 1.18273,
  'Light Seal Brown': 1.18273,
  'Mahogany Seal Brown': 1.18273,
  'Standard Seal Brown': 1.18273,
  'Classic Buckskin': 0.38995,
  'Wild Bay': 0.38674,
  'Golden Buckskin': 0.24264,
  'Smoky Black': 0.17852,
  'Classic Palomino': 0.16199,
  'Buttermilk Buckskin': 0.14732,
  'Golden Palomino': 0.11571,
  'Seal Buckskin': 0.13759,
  'Copper Buckskin': 0.08666,
  'Light Palomino': 0.06943,
  'Dark Palomino': 0.05554,
  'Chocolate Palomino': 0.03703,
  'Isabella Palomino': 0.02314,
  'Wild Buckskin': 0.0075,
  // Two Creams.
  Cremello: 0.02436,
  Perlino: 0.04561,
  'Seal Perlino': 0.00724,
  'Smoky Cream': 0.0094,
};
const familyTargets = [
  {
    label: 'Chestnut',
    names: [
      'Light Chestnut',
      'Red Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 23.8728,
  },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 45.08276,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.09636 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 9.20808 },
  {
    label: 'Palomino',
    names: [
      'Light Palomino',
      'Golden Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 0.46284,
  },
  {
    label: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Golden Buckskin', 'Classic Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 0.87406,
  },
  { label: 'Smoky Black', names: ['Smoky Black'], percent: 0.17852 },
  { label: 'Seal Buckskin', names: ['Seal Buckskin'], percent: 0.13758 },
  {
    label: 'two Creams',
    names: ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'],
    percent: 0.087,
  },
  { label: 'Grey', names: greyNames, percent: 13 },
];
// Every family under 5% of founders that has a shade map: its own forced-loci stream, shares in percent of the family.
const forcedStreams = [
  {
    family: 'Palomino',
    seed: 20261223,
    loci: { E_Extension: 'e/e', Cr_Cream: 'n/Cr', G_Gray: 'g/g' },
    names: {
      standard: 'Classic Palomino',
      golden: 'Golden Palomino',
      light: 'Light Palomino',
      dark: 'Dark Palomino',
      chocolate: 'Chocolate Palomino',
      isabella: 'Isabella Palomino',
    },
    shares: {
      'Classic Palomino': 35,
      'Golden Palomino': 25,
      'Light Palomino': 15,
      'Dark Palomino': 12,
      'Chocolate Palomino': 8,
      'Isabella Palomino': 5,
    },
  },
  {
    family: 'Buckskin',
    seed: 20261224,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', G_Gray: 'g/g' },
    names: {
      standard: 'Classic Buckskin',
      golden: 'Golden Buckskin',
      cream: 'Buttermilk Buckskin',
      copper: 'Copper Buckskin',
    },
    shares: { 'Classic Buckskin': 45, 'Golden Buckskin': 28, 'Buttermilk Buckskin': 17, 'Copper Buckskin': 10 },
  },
  {
    family: 'Smoky Black',
    seed: 20261225,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', G_Gray: 'g/g' },
    names: { standard: 'Smoky Black' },
    shares: { 'Smoky Black': 100 },
  },
];
// Names the namer gives that this profile cannot roll: no Roan, Dun, Silver, Champagne, Mushroom or Pearl.
const neverRollNames = [
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Bay Dun',
  'Grulla',
];

describe('Swiss Warmblood coat colors (Equoria-wupyn)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const colorCounts = new Map();
  const genotypeCounts = new Map();
  let tobianoHorses = 0;
  let tobianoMismatch = 0;
  let otherWhite = 0;
  const tobianoCoats = new Set();
  const wrongCreamNames = new Set();
  const forced = new Map();

  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Swiss Warmblood.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotypeCounts, genotype.TO_Tobiano);
      bump(genotypeCounts, genotype.A_Agouti);
      bump(genotypeCounts, genotype.Cr_Cream);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      bump(colorCounts, phenotype.colorName);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      if (phenotype.hasTobiano) {
        tobianoHorses++;
        tobianoCoats.add(phenotype.colorName);
      }
      if (phenotype.hasTobiano !== (genotype.TO_Tobiano === 'TO/to')) {
        tobianoMismatch++;
      }
      if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash || phenotype.isWhite) {
        otherWhite++;
      }
    }
    // Forced streams: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    for (const { family, seed, loci, names } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        bump(tallies, names[selectShade(family, profile.shadeBias, 0, rollRng)]);
      }
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
        colorNames.add(phenotype.colorName);
        if (phenotype.colorName !== names[selectShade(family, profile.shadeBias, 0, twinRng)]) {
          mismatches++;
        }
      }
      forced.set(family, { tallies, colorNames: [...colorNames].sort(), mismatches });
    }
  }, 600000);

  const shareOf = names => (names.reduce((sum, name) => sum + (colorCounts.get(name) ?? 0), 0) / wholeRolls) * 100;
  const genotypeShare = pair => ((genotypeCounts.get(pair) ?? 0) / wholeRolls) * 100;
  const near = (label, share, percent, count, cap) =>
    expect([label, Math.abs(share - percent) < shareTolerance(percent, count, cap)]).toEqual([label, true]);

  it('reads its own seed file: the parsed breed name is exactly Swiss Warmblood, and only listed genotypes roll', () => {
    expect(breedName).toBe('Swiss Warmblood');
    expect(offList).toBe(0);
  });

  it('steps Agouti a/a 0.20 -> 0.15, scales the other five by 1.0625 and keeps the two ruled splits', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.15,
      'A/a': 0.4039,
      'A/A': 0.2154,
      'A/At': 0.1088,
      'At/At': 0.0136,
      'At/a': 0.102,
      'A+/A': 0.0022,
      'A+/a': 0.0041,
    });
  });

  it('adds single Tobiano at 1 in 200 and no TO/TO', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
  });

  it('leaves Extension, Cream, Grey, Dun, Roan, the shades, markings and modifiers as before', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.98, 'n/Cr': 0.019, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.13 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias.Palomino).toEqual({
      standard: 0.35,
      golden: 0.25,
      light: 0.15,
      dark: 0.12,
      chocolate: 0.08,
      isabella: 0.05,
    });
    expect(profile.shadeBias.Buckskin).toEqual({ standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 });
    expect(profile.shadeBias['Smoky Black']).toEqual({ standard: 1 });
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.05, rabicano: 0.04 });
  });

  it('rolls exactly the named coats', () => {
    // Two Creams on a wild bay: too rare to ask the stream for it, so it may appear there.
    const rolled = [...colorCounts.keys()].filter(name => name !== 'Wild Perlino');
    expect(rolled.sort()).toEqual(Object.keys(nameTargets).sort());
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino']);
  });

  it.each(Object.entries(nameTargets))('rolls %s at its share (within 0.15 points)', (name, percent) => {
    near(name, shareOf([name]), percent, wholeRolls, shadeCap);
  });

  it.each(familyTargets)('rolls the $label family at its share (within 0.3 points)', ({ label, names, percent }) => {
    near(label, shareOf(names), percent, wholeRolls, familyCap);
  });

  it('rolls the new Agouti genotype shares, one Cream and two on the generator', () => {
    const agouti = {
      'a/a': 15,
      'A/a': 40.39,
      'A/A': 21.54,
      'A/At': 10.88,
      'At/At': 1.36,
      'At/a': 10.2,
      'A+/A': 0.22,
      'A+/a': 0.41,
    };
    for (const [pair, percent] of Object.entries(agouti)) {
      near(pair, genotypeShare(pair), percent, wholeRolls, familyCap);
    }
    near('n/Cr', genotypeShare('n/Cr'), 1.9, wholeRolls, shadeCap);
    near('Cr/Cr', genotypeShare('Cr/Cr'), 0.1, wholeRolls, shadeCap);
  });

  it('rolls Tobiano on 1 in 200 horses, shown exactly on the TO/to carriers, on many coats', () => {
    expect(genotypeCounts.get('TO/TO') ?? 0).toBe(0);
    near('TO/to', genotypeShare('TO/to'), 0.5, wholeRolls, shadeCap);
    near('tobiano horses', (tobianoHorses / wholeRolls) * 100, 0.5, wholeRolls, shadeCap);
    expect(tobianoMismatch).toBe(0);
    expect(tobianoCoats.has('Standard Bay')).toBe(true);
    expect(tobianoCoats.has('Red Chestnut')).toBe(true);
  });

  it('adds no Frame, Sabino, Splash or dominant white', () => {
    expect(otherWhite).toBe(0);
  });

  it.each(neverRollNames)('never rolls %s', name => {
    expect([name, colorCounts.has(name)]).toEqual([name, false]);
  });

  it.each(forcedStreams)(
    'rolls the $family shades within 0.15 points of the family on its own forced-loci stream',
    ({ family, shares }) => {
      const { tallies, colorNames, mismatches } = forced.get(family);
      expect(colorNames).toEqual(Object.keys(shares).sort());
      expect(mismatches).toBe(0);
      expect([...tallies.keys()].sort()).toEqual(Object.keys(shares).sort());
      for (const [name, percent] of Object.entries(shares)) {
        const share = ((tallies.get(name) ?? 0) / forcedRolls) * 100;
        if (percent === 100) {
          expect(share).toBe(100);
        } else {
          near(name, share, percent, forcedRolls, shadeCap);
        }
      }
    },
  );

  it('sizes every sampled check at 4 sampling deviations or more, inside its cap', () => {
    const multiple = (percent, count, cap) => shareTolerance(percent, count, cap) / sampleDeviation(percent, count);
    const multiples = [
      ...Object.entries(nameTargets).map(([name, percent]) => [name, multiple(percent, wholeRolls, shadeCap)]),
      ...familyTargets.map(({ label, percent }) => [label, multiple(percent, wholeRolls, familyCap)]),
      ...[0.22, 0.41, 1.36, 10.2, 10.88, 15, 21.54, 40.39].map(percent => [
        `Agouti ${percent}`,
        multiple(percent, wholeRolls, familyCap),
      ]),
      ...[0.1, 0.5, 1.9].map(percent => [`genotype ${percent}`, multiple(percent, wholeRolls, shadeCap)]),
      ...[5, 8, 10, 12, 15, 17, 25, 28, 35, 45].map(percent => [
        `forced ${percent}`,
        multiple(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, value]) => value < 4)).toEqual([]);
  });
});
