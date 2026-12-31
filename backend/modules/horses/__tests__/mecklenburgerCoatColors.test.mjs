/**
 * Mecklenburger founder colors (Equoria-fa8nm, Q-DESK-681 A, Q-DESK-760). Targets are game estimates, never shown to players.
 *
 * Old contract: Cr_Cream n/n only, so a Palomino could never be born. The 2025 Mecklenburger licensing catalogue (p. 49)
 * names Quentino SE (DE 427270080823) as a Mecklenburger Palomino, which is one registered horse in the breed's own
 * studbook. Q-DESK-681 A: a color known from one or a few registered horses (gene known) is about 1 in 200 founders, so
 * Cr_Cream gains n/Cr at 0.005 (n/n 0.995). No double-Cream horse is named, so there is no Cr/Cr founder. One Cream copy
 * also makes a bay founder Buckskin (Seal Buckskin on the At base) and a black founder Smoky Black. Palomino, Buckskin
 * and Smoky Black take the shade sets the other one-copy Cream breeds use. No other locus, marking, modifier or
 * existing shade moves.
 *
 * Every expected share below is hard-coded (percent of all horses). Plain founders are 0.88 not Grey x 0.995 not
 * Cream = 0.8756 of all horses; the base shares are Chestnut e/e 0.28, Bay E_ with A/A, A/a or A/At 0.72 x 0.60,
 * Seal Brown E_ with At/At or At/a 0.72 x 0.10, Black E_ with a/a 0.72 x 0.30. The Dun weights (nd1/nd2 only) never
 * make a true Dun, and the profile has no Roan.
 *
 * Coverage table (family, founder share before Grey and Cream, stream, rolls, tolerance, sd multiple):
 *   Chestnut      24.5168 % whole breed (1,050,000) 0.15 >= 4.0 (Red 9.8067, Light 7.3550, Dark/Liver 7.3550)
 *   Bay           37.8259 % whole breed (1,050,000) 0.15 >= 4.0 (Standard 15.1304, Golden and Mahogany 11.3478)
 *   Black         18.9130 % whole breed (1,050,000) 0.15 >= 4.0 (each of 2 shades 9.4565)
 *   Seal Brown     6.3043 % forced family (1,000,000) 0.15 >= 4.0 (each of 6 shades 16.6667 of the family)
 *   Palomino       0.0986 % forced family (1,000,000, ShadeFamilies file) 0.15 >= 4.0 (each of 6 shades)
 *   Buckskin       0.1521 % forced family (1,340,000, ShadeFamilies file) 0.15 >= 4.0 (each of 4 shades)
 *   Smoky Black    0.0760 % forced family (1,780,000, ShadeFamilies file) 0.15 >= 4.0 (its one shade, Q-DESK-808 A)
 *   Grey 12 %, n/Cr 0.4 % and Cr/Cr 0.1 % are read on the whole-breed stream at 0.05 points (capped at 4.2 sd).
 *   Seal Buckskin  0.0253 % of all horses, read on the whole-breed stream at 4.2 sd.
 * The tolerance is the smaller of the stated cap and 4.2 sampling deviations of the share. The meta-test reads the same
 * constants as the asserts. Seeds are fixed arbitrary numbers; other seeds were checked by a scratch script.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { isDoubleCreamName, namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mecklenburger.txt');
const wholeRolls = 1094000;
const sealRolls = 1000000;
const lockstepRolls = 20000;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const rareCap = 0.05;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const creamNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Seal Buckskin',
  'Smoky Black',
];
const shadeTargets = [
  { names: ['Standard Bay'], percent: 18.3741 },
  { names: ['Golden Bay'], percent: 3.3748 },
  { names: ['Mahogany Bay'], percent: 5.9997 },
  { names: ['Blood Bay'], percent: 4.4998 },
  { names: ['Copper Bay'], percent: 3.3748 },
  { names: ['Honey Bay'], percent: 1.8749 },
  { names: ['Wild Bay'], percent: 0.3278 },
  { names: ['Fading Black'], percent: 9.4565 },
  { names: ['Nonfading Black'], percent: 9.4565 },
  { names: ['Red Chestnut'], percent: 7.8453 },
  { names: ['Light Chestnut'], percent: 2.6968 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.1485 },
  { names: ['Standard Chestnut'], percent: 7.1098 },
  { names: ['Golden Chestnut'], percent: 1.7162 },
  ...sealNames.map(name => ({ names: [name], percent: 1.0507 })),
  { names: ['Seal Buckskin'], percent: 0.0253, cap: 0.0073 },
];
const familyTargets = [
  {
    label: 'Chestnut',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 24.5168,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 37.8259,
  },
  { label: 'Seal Brown', names: sealNames, percent: 6.3043 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 18.913 },
  { label: 'Grey', names: greyNames, percent: 12 },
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
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Seal Brown Roan',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
// Two Creams: too rare to ask the stream for each name, so they may appear there and are proven from the genes.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const knownNames = new Set([
  'Wild Buckskin',
  ...twoCreamNames,
  ...shadeTargets.flatMap(target => target.names),
  ...greyNames,
  ...creamNames,
]);

describe('Mecklenburger coat colors (Equoria-fa8nm)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let creamCarriers = 0;
  let doubleCream = 0;
  let creamNamedWithoutCream = 0;
  let sealMismatches = 0;
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealColorNames = new Set();
  const wrongCreamNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mecklenburger.txt'));
    const wholeRng = seededRng(20261941);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, wholeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Cr_Cream === 'n/Cr') {
        creamCarriers++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        doubleCream++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      if (
        /Palomino|Buckskin|Smoky|Cremello|Perlino/.test(phenotype.colorName) &&
        genotype.Cr_Cream !== (isDoubleCreamName(phenotype.colorName) ? 'Cr/Cr' : 'n/Cr')
      ) {
        creamNamedWithoutCream++;
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const sealRng = seededRng(20261942);
    for (let i = 0; i < sealRolls; i++) {
      const name = sealNameOfShade[selectShade('Seal Brown', profile.shadeBias, 0, sealRng)];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20261943);
    const twinRng = seededRng(20261943);
    const genotypeRng = seededRng(20261944);
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, genotypeRng),
        E_Extension: 'E/e',
        A_Agouti: 'At/a',
        G_Gray: 'g/g',
        Cr_Cream: 'n/n',
      };
      const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
      const expectedShade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      sealColorNames.add(phenotype.colorName);
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[expectedShade]) {
        sealMismatches++;
      }
    }
  }, 240000);

  const shareOf = (counts, rolls, names) =>
    (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Mecklenburger seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Mecklenburger');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });

  it('rolls one Cream copy in about 4 of 1,000 founders and two in about 1 of 1,000', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    near((creamCarriers / wholeRolls) * 100, 0.4, wholeRolls, rareCap);
    near((doubleCream / wholeRolls) * 100, 0.1, wholeRolls, rareCap);
  });

  it('shows Palomino, Buckskin or Smoky Black only on one Cream copy, a name of two Creams only on two, and can be born Palomino', () => {
    expect(creamNamedWithoutCream).toBe(0);
    const palomino = [...shadeCounts].filter(([name]) => /Palomino/.test(name)).reduce((sum, [, n]) => sum + n, 0);
    expect(palomino).toBeGreaterThan(0);
    // 0.28 chestnut x 0.004 one Cream x 0.88 not Grey = 0.0986 per cent of all horses.
    near((palomino / wholeRolls) * 100, 0.0986, wholeRolls, rareCap);
    // 0.72 not chestnut x 0.3 black x 0.004 x 0.88 = 0.076.
    near(shareOf(shadeCounts, wholeRolls, ['Smoky Black']), 0.076, wholeRolls, rareCap);
  });

  it('rolls every coat name within its own tolerance of the hard-coded whole-breed share', () => {
    for (const { names, percent, cap } of shadeTargets) {
      near(shareOf(shadeCounts, wholeRolls, names), percent, wholeRolls, cap ?? shadeCap);
    }
  });

  it('rolls every family within 0.3 points of its hard-coded whole-breed share', () => {
    for (const { names, percent } of familyTargets) {
      near(shareOf(shadeCounts, wholeRolls, names), percent, wholeRolls, familyCap);
    }
  });

  it('locks all six Seal Brown shade names to the real namer and keeps each within 0.15 points of the family', () => {
    expect([...sealColorNames].sort()).toEqual([...sealNames].sort());
    expect(sealMismatches).toBe(0);
    for (const name of sealNames) {
      near(shareOf(sealCounts, sealRolls, [name]), 16.6667, sealRolls, shadeCap);
    }
  });

  it.each(absentSealModifierNames)('never rolls the unsupported Seal Brown modifier %s', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every Seal Brown modifier name the real namer can produce', () => {
    const named = new Set();
    const wrongSealNames = new Set();
    const choices = {
      A_Agouti: ['At/a', 'At/At'],
      Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
      Prl_Pearl: ['n/n', 'n/prl', 'prl/prl'],
      Sdp_Snowdrop: ['n/n', 'n/sdp', 'sdp/sdp'],
      Sun_Sunshine: ['n/n', 'n/sun', 'sun/sun'],
      D_Dun: ['nd2/nd2', 'D/nd2'],
      Z_Silver: ['n/n', 'Z/n'],
      Ch_Champagne: ['n/n', 'Ch/n'],
      MFSD12_Mushroom: ['N/N', 'M/N', 'M/M'],
    };
    let genotypes = [{ E_Extension: 'E/e' }];
    for (const [locus, pairs] of Object.entries(choices)) {
      genotypes = genotypes.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));
    }
    for (const genotype of genotypes) {
      expect(getBaseColor(genotype)).toBe('sealBrown');
      for (const roanShows of [false, true]) {
        const name = dilutedColorName(genotype, roanShows);
        noteWrongCreamName(wrongSealNames, genotype, name);
        named.add(name);
      }
    }
    expect([...wrongSealNames]).toEqual([]);
    const checked = new Set(['Seal Brown', 'Seal Buckskin', 'Seal Perlino', ...absentSealModifierNames]);
    expect(absentSealModifierNames).toHaveLength(31);
    expect(checked.size).toBe(34);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('sizes every statistical assertion at four sampling deviations or more from the same constants the asserts use', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, cap ?? shadeCap),
      ]),
      ...familyTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ['one Cream', deviationsInTolerance(0.4, wholeRolls, rareCap)],
      ['two Creams', deviationsInTolerance(0.1, wholeRolls, rareCap)],
      ['Palomino', deviationsInTolerance(0.0986, wholeRolls, rareCap)],
      ['Smoky Black', deviationsInTolerance(0.076, wholeRolls, rareCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('leaves Grey, Dun, Roan, other color loci, markings, modifiers and old shade maps unchanged', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3564,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
      'A+/A': 0.0016,
      'A+/a': 0.0036,
    });
    expect(profile.markingBias.face).toEqual({ none: 0.25, star: 0.26, strip: 0.16, blaze: 0.18, snip: 0.15 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.1, pangare: 0.05, rabicano: 0.04 });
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
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Black',
        'Buckskin',
        'Chestnut',
        'Cremello',
        'Palomino',
        'Perlino',
        'Seal Brown',
        'Seal Buckskin',
        'Seal Perlino',
        'Smoky Black',
        'Smoky Cream',
        'Wild Buckskin',
        'Wild Perlino',
      ].sort(),
    );
  });
});
// throwaway: run by name for Equoria-lvdh1
