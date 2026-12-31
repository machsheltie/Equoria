/**
 * Dosanko founder colors and white markings (Equoria-xk48m, Dot's color audit, Q-DESK-682 B and Q-DESK-783 A). Targets are
 * game estimates, never shown to players.
 *
 * Old contract (Equoria-0wgq1): classic roan Rn/rn 0.22 (looks only); Cream n/n only; Grey g/g only; bay 41 : chestnut 25 :
 * black 12 of the non-roan horses; face none 0.55, star 0.20, strip 0.12, blaze 0.05, snip 0.08; legsGeneralProbability 0.25.
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number), Q-DESK-681 A (a color seen in a few registered horses is about 1 in 200 founders) and Q-DESK-783 A (white markings
 * smaller in the research: lower one small step). The Japan Equine Affairs Association registrations 2009-13 (n=770) show Roan
 * 47.5%, Palomino 16.1%, Buckskin 12.3%, double dilute 6.4% and Grey 2.7%, and exclude discrete face and leg white from
 * purebred registration. So: Roan 0.22 -> 0.27 (rn/rn 0.73); one-copy Cream (n/Cr) 0 -> 0.05, which makes Palomino, Buckskin and
 * Smoky Black (no double Cream, no Cr/Cr); Grey (G/g) 0 -> 0.005 (about 1 in 200); face white none 0.55 -> 0.60 and star
 * 0.20 -> 0.15 (one move); per-leg chance 0.25 -> 0.20 (one move; leg type mix, shade weights, E and A weights unchanged). The
 * breed has no Dun (only nd2), Silver, Champagne or pattern gene. The registry's high Palomino, Buckskin and double-dilute
 * counts are left for further steps and for Dot's research; one step is the most the evidence supports.
 *
 * Roan is rolled apart from the coat: roan horses (shown 26.865%, since a Grey horse hides Roan) count as roan only and the
 * other families are read on the other horses. Every share is a hard-coded percent of the whole breed, enumerated by script
 * from the seed's loci (non-roan share 0.73 x non-grey 0.995 = 0.72635; Cream 0.95 / 0.05; E positive 0.6795 x a/a 0.2264 =
 * Black 15.385%, Chestnut 32.05%, Bay family 52.565% of those, of which seal brown 15.37%) and the engine's own shade slots
 * (shade weights of the seed: Bay .49 / .09 / .12 / .09 / .16 / .05, Chestnut .29 / .32 / .11 / .07 / .21, Black .77 / .23,
 * Seal Brown 7 equal); never read from the seed. Every shade check is capped at 0.15 points, every family check at 0.3, each
 * at 4.2 sampling deviations or more of its own share (a small family gets only its own, much tighter, tolerance, so halving or
 * doubling it fails).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                      tolerance
 *   Bay                 30.6974%       whole-breed shade, 6 shades (1.3M)   0.15
 *   Seal Brown          5.5749%        whole-breed shade, 7 names (1.3M)    0.15
 *   Chestnut            22.1155%       whole-breed shade, 5 names (1.3M)    0.15
 *   Black               10.6154%       whole-breed shade, 2 shades (1.3M)   0.15
 *   (no shadeBias entry) Buckskin 1.6157 and Seal Buckskin 0.2934, Palomino 1.1640, Smoky Black 0.5587, Grey 0.5, Roan 26.865:
 *   all on the whole-breed stream at their own 4.2-deviation tolerance (far under 0.15 points).
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), at 4.2 deviations of each share.
 * Seeds: whole-breed 20264121, markings 20264122 (arbitrary, fixed before any run).
 *
 * Documented cost: the real breed's frequencies are one registry sample; one 5-point step per color is the most the evidence
 * supports (Q-DESK-682 B), so Roan is 27 percent (registry about 47.5), Cream carriers 5 percent (Palomino and Buckskin are
 * about 28 percent of the registry) and Grey 0.5 percent (registry 2.7); later steps await Stacey.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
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
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dosanko.txt');
const wholeRolls = 1300000;
const markingRolls = 500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan', 'Buckskin Roan', 'Palomino Roan'];
// The names of roan horses with two Creams: roan shows on a bay only, the others have the plain name of their color.
const roanTwoCreamNames = ['Perlino Roan', 'Cremello', 'Seal Perlino', 'Smoky Cream'];
const wholeSeed = 20264121;
const markingSeed = 20264122;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 14.9078 },
  { names: ['Golden Bay'], percent: 2.7382 },
  { names: ['Blood Bay'], percent: 3.6509 },
  { names: ['Copper Bay'], percent: 2.7382 },
  { names: ['Mahogany Bay'], percent: 4.8678 },
  { names: ['Honey Bay'], percent: 1.5212 },
  { names: ['Wild Bay'], percent: 0.2734 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9292 })),
  { names: ['Standard Chestnut'], percent: 6.4135 },
  { names: ['Red Chestnut'], percent: 7.077 },
  { names: ['Light Chestnut'], percent: 2.4327 },
  { names: ['Golden Chestnut'], percent: 1.5481 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.6443 },
  { names: ['Nonfading Black'], percent: 8.17384 },
  { names: ['Fading Black'], percent: 2.441537 },
  { names: ['Classic Buckskin'], percent: 0.70619 },
  { names: ['Golden Buckskin'], percent: 0.439407 },
  { names: ['Buttermilk Buckskin'], percent: 0.266783 },
  { names: ['Copper Buckskin'], percent: 0.156931 },
  { names: ['Wild Buckskin'], percent: 0.014027 },
  { names: ['Seal Buckskin'], percent: 0.28755 },
  { names: ['Classic Palomino'], percent: 0.399244 },
  { names: ['Golden Palomino'], percent: 0.285174 },
  { names: ['Light Palomino'], percent: 0.171104 },
  { names: ['Dark Palomino'], percent: 0.136884 },
  { names: ['Chocolate Palomino'], percent: 0.091256 },
  { names: ['Isabella Palomino'], percent: 0.057035 },
  { names: ['Smoky Black'], percent: 0.54753 },
];
const familyShareTargets = [
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'],
    percent: 30.708,
  },
  { label: 'Seal Brown', names: sealNames, percent: 5.574949 },
  {
    label: 'Chestnut',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 22.115542,
  },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 10.615377 },
  {
    label: 'Buckskin (both)',
    names: [
      'Classic Buckskin',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Copper Buckskin',
      'Wild Buckskin',
      'Seal Buckskin',
    ],
    percent: 1.870889,
  },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 32.05 },
  { label: 'Chestnut carrier E/e', percent: 45 },
  { label: 'No Chestnut gene E/E', percent: 22.95 },
  { label: 'Cream carriers (n/Cr, Cr/Cr)', percent: 5 },
  { label: 'Two Creams (Cr/Cr)', percent: 0.1 },
  { label: 'Grey carriers', percent: 0.5 },
  { label: 'Roan carriers (Rn/rn)', percent: 27 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks).
const faceTargets = [
  { key: 'none', percent: 60 },
  { key: 'star', percent: 15 },
  { key: 'strip', percent: 12 },
  { key: 'blaze', percent: 5 },
  { key: 'snip', percent: 8 },
];
// Per leg: 0.8 unmarked, plus 0.2 x the leg-specific weights (coronet .40, pastern .30, sock .18, stocking .12).
const legTargets = [
  { key: 'none', percent: 80 },
  { key: 'coronet', percent: 8 },
  { key: 'pastern', percent: 6 },
  { key: 'sock', percent: 3.6 },
  { key: 'stocking', percent: 2.4 },
];
// Every seal brown name the real namer can produce besides the plain family, Seal Buckskin, Seal Perlino and Seal Brown
// Roan, which the breed rolls. The breed has no gene for any of these (its Dun allele is nd2 only), so none rolls. The namer test
// keeps this list complete.
const absentSealModifierNames = [
  'Seal Dun',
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
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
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
const knownNames = new Set(shadeTargets.flatMap(target => target.names));
// Two Creams: some are too rare for a stream, so they may appear there and are proven from the genes.
const doubleCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Dosanko coat colors (Equoria-xk48m)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, cream: 0, twoCreams: 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const roanCounts = new Map();
  const greyCounts = new Map();
  let roanShown = 0;
  let greyShown = 0;
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dosanko.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.Cr_Cream.includes('Cr')) {
        genotypeCounts.cream++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        genotypeCounts.twoCreams++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      if (genotype.D_Dun.includes('D')) {
        genotypeCounts.dun++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isRoan) {
        roanShown++;
        roanCounts.set(phenotype.colorName, (roanCounts.get(phenotype.colorName) ?? 0) + 1);
        continue;
      }
      if (phenotype.isGrey) {
        greyShown++;
        greyCounts.set(phenotype.colorName, (greyCounts.get(phenotype.colorName) ?? 0) + 1);
        continue;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // The real face and leg generators on the breed's real marking weights (no white-enhancement gene).
    const markRng = seededRng(markingSeed);
    for (let i = 0; i < markingRolls; i++) {
      const face = generateFaceMarking(profile.markingBias, markRng, 0);
      faceCounts.set(face, (faceCounts.get(face) ?? 0) + 1);
      for (const leg of Object.values(generateLegMarkings(profile.markingBias, markRng, 0))) {
        legCounts.set(leg, (legCounts.get(leg) ?? 0) + 1);
      }
    }
  }, 300000);

  const within = (label, measured, percent, count, cap) =>
    expect([label, Math.abs(measured - percent) < shareTolerance(percent, count, cap)]).toEqual([label, true]);

  it('reads its own seed file: the parsed breed name is exactly Dosanko, and only listed genotypes roll', () => {
    expect(breedName).toBe('Dosanko');
    expect(offList).toBe(0);
  });

  it('rolls no Dun and no pattern flag (nd2 is not Dun); Cream with one copy or two', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Dun'))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
  });

  it('takes Roan, Cream and Grey one step each (Q-DESK-682 B, Q-DESK-681 A) and leaves the E and A weights alone', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(profile.alleleWeights.Rn_Roan['Rn/rn'] - 0.22).toBeCloseTo(0.05, 12);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.95, 'n/Cr': 0.049, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3205, 'E/e': 0.45, 'E/E': 0.2295 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2264,
      'A/a': 0.4356,
      'A/A': 0.1417,
      'A/At': 0.0716,
      'At/At': 0.0089,
      'At/a': 0.11,
      'A+/A': 0.0014,
      'A+/a': 0.0044,
    });
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Cream carriers (n/Cr, Cr/Cr)': genotypeCounts.cream,
      'Two Creams (Cr/Cr)': genotypeCounts.twoCreams,
      'Grey carriers': genotypeCounts.grey,
      'Roan carriers (Rn/rn)': genotypeCounts.roan,
    })[label] / wholeRolls;

  it('rolls the Extension, Cream, Grey and Roan genotypes at their seeded shares', () => {
    for (const { label, percent } of genotypeShareTargets) {
      within(label, genotypeShare(label) * 100, percent, wholeRolls, familyCap);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) => within(names, shareOf(names) * 100, percent, wholeRolls, cap);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name) && !doubleCreamNames.includes(name))).toEqual(
      [],
    );
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Seal Brown, Chestnut, Black, Buckskin)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Roan at 26.865% (27% less the Roan a Grey horse hides) and Grey at 0.5%, with only listed names', () => {
    within('roan', (roanShown / wholeRolls) * 100, 26.865, wholeRolls, familyCap);
    within('grey', (greyShown / wholeRolls) * 100, 0.5, wholeRolls, familyCap);
    expect([...roanCounts.keys()].filter(name => ![...roanNames, ...roanTwoCreamNames].includes(name))).toEqual([]);
    expect([...greyCounts.keys()].filter(name => !greyNames.includes(name))).toEqual([]);
    for (const name of ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan', 'Buckskin Roan', 'Palomino Roan']) {
      expect([name, roanCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('steps the white markings one move each: face white (none, star) and the per-leg chance (Q-DESK-783 A)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.15, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.face.none - 0.55).toBeCloseTo(0.05, 12);
    expect(0.2 - profile.markingBias.face.star).toBeCloseTo(0.05, 12);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(0.25 - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 12);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    for (const { key, percent } of faceTargets) {
      within(`face ${key}`, ((faceCounts.get(key) ?? 0) / markingRolls) * 100, percent, markingRolls, familyCap);
    }
    for (const { key, percent } of legTargets) {
      within(
        `leg ${key}`,
        ((legCounts.get(key) ?? 0) / (markingRolls * 4)) * 100,
        percent,
        markingRolls * 4,
        familyCap,
      );
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ['roan', deviationsInTolerance(26.865, wholeRolls, familyCap)],
      ['grey', deviationsInTolerance(0.5, wholeRolls, familyCap)],
      ...faceTargets.map(({ key, percent }) => [
        `face ${key}`,
        deviationsInTolerance(percent, markingRolls, familyCap),
      ]),
      ...legTargets.map(({ key, percent }) => [
        `leg ${key}`,
        deviationsInTolerance(percent, markingRolls * 4, familyCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name) || roanCounts.has(name) || greyCounts.has(name)]).toEqual([name, false]);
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
    const checked = new Set([
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Seal Brown Roan',
      ...absentSealModifierNames,
    ]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
