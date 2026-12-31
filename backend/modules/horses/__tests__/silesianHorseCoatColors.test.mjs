/**
 * Silesian horse coat colors (Equoria-dvm7f, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.2, E/e 0.42, E/E 0.38; A_Agouti a/a 0.2, A/a 0.4, A/A 0.192, A/At 0.096,
 * At/At 0.012, At/a 0.1; Grey G/g 0.12. Shares of the whole breed, by script over every E, A, D and G genotype through the real
 * namer: Chestnut 17.6000, Bay 48.4352, Seal Brown 7.8848 (Bay with Seal Brown 56.3200), Black 14.0800, Grey 12.
 * New ruling: Q-DESK-682 B (one 5-point step, in the direction the research shows, never to a quoted number). The PZHK 2026 rules
 * make Bay shades, Black and Grey the normal breeding colors, and the stud-book analysis (roughly Bay 70-80, Black 17-23, Chestnut
 * occasional and carried as a recessive) says Bay is more common and Chestnut less, so Chestnut falls one step (20 -> 15 before
 * Grey) and Bay with Seal Brown rises one step (64 -> 69 before Grey). New contract: e/e 0.15, E/e 0.42, E/E 0.43; a/a 0.1882,
 * A/a 0.4059, A/A 0.1948, A/At 0.0974, At/At 0.0122, At/a 0.1015 (the 0.8/0.2 seal brown split kept, Black held at 16 before
 * Grey); Grey G/g 0.12. Shares of the whole breed by the same script: Chestnut 13.2000, Bay 52.2179, Seal Brown 8.5048 (Bay with
 * Seal Brown 60.7226), Black 14.0774 (it moves 0.003 points from rounding only), Grey 12.0000. The shade weights, the white
 * markings and the modifiers are unchanged: Dot's section has no marking evidence smaller or rarer than ours. No roan, cream,
 * pinto or true dun: the breed has no gene for them (nd1 and nd2 are not Dun).
 *
 * Documented cost (constants only, checked below): the step leaves Bay with Seal Brown at 60.72 against the roughly 70-80 the
 * stud-book analysis reports, and Black at 14.08 against 17-23. Q-DESK-682 B caps one correction at 5 points per family and
 * forbids moving to a quoted number, so the rest of the gap is left for a later step.
 *
 * Colors by name (the engine names them): Bay (three shades), Seal Brown (six shades, equal), Black (two), Chestnut (three shade
 * slots; Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together) and six
 * Grey stages that a new horse rolls. Every share below is a hard-coded percent of the whole breed, enumerated by script
 * (family x shade weight; Grey stages by the real namer), never read from the seed. Every shade check is capped at 0.15 points,
 * every family check at 0.3, each at 4 sampling deviations or more of its own share (tolerance = min(cap, 4.2 deviations)).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; tolerances in points, measured by script;
 * deviations = tolerance / sampling deviation of that share at the stated rolls):
 *   family (shadeBias)  founder share  stream (rolls)                          shade tolerance (points)     deviations
 *   Bay                 52.2179%       whole-breed, 3 shades (1.3M)            Standard 0.1497, Golden .1339, Mahogany .1339   4.20 each
 *   Black               14.0774%       whole-breed, 2 shades (1.3M)            Nonfading .0942, Fading .0942                   4.20 each
 *   Chestnut            13.2000%       whole-breed, 3 shades (1.3M)            Light .0718, Red .0824, Dark+Liver .0718        4.20 each
 *   Seal Brown          8.5048%        forced-loci within-family, 7 (1M)       0.1470 of the family's own share, each          4.20
 *   (no shadeBias entry) Grey 12% is checked as a family (0.1197, 4.20) and by its six stage names on the whole-breed
 *   stream (Dapple .0463, Steel .0386, Rose .0624, White .0804, Fleabitten .0268, Light Dapple .0323; 4.20 each).
 *   Family checks on the whole-breed stream: Bay .1840, Seal Brown .1028, Black .1281, Chestnut .1247, Bay with Seal Brown
 *   .1799 (all 4.20). No tolerance is above 0.15 for a shade; no family check is above 0.3. No family is under 5% of founders;
 *   Seal Brown is the smallest at 8.5% and still gets its own forced-loci stream (E/e and E/E at 0.42:0.43, At/a and At/At at
 *   0.1015:0.0122, g/g) checked within the family, its six shades about 1.41% of founders each.
 *   Every seal brown modifier the namer can name is checked by its own name, and none rolls (no true Dun, Cream, Pearl,
 *   Champagne, Silver or Roan gene).
 *   Genotype shares on the whole stream, fixed 0.3 points: e/e 15, E/e 42, E/E 43, a/a 18.82, Grey carriers 12.
 * Seeds: whole-breed 20264201, forced seal brown 20264202 (arbitrary, fixed before any run). Five other seeds (11, 222, 3333,
 * 44444, 555555) were tried by scratch script on the whole-breed and forced streams (same rolls): the worst shade deviation was
 * 0.54 of its tolerance (seed 3333, about 2.3 sampling deviations), the worst family 0.29 (seed 44444) and the worst Seal Brown
 * within-family shade 0.35 (seed 555555); the chosen seed 20264201 measured 0.44, 0.20 and 0.37.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Silesian horse.txt');
const genotypeTolerance = 0.003;
const wholeRolls = 1381000;
const sealRolls = 1000000;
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
const wholeSeed = 20264201;
const sealSeed = 20264202;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 25.3666 },
  { names: ['Golden Bay'], percent: 4.6592 },
  { names: ['Mahogany Bay'], percent: 8.283 },
  { names: ['Blood Bay'], percent: 6.2122 },
  { names: ['Copper Bay'], percent: 4.6592 },
  { names: ['Honey Bay'], percent: 2.5884 },
  { names: ['Wild Bay'], percent: 0.4493 },
  { names: ['Nonfading Black'], percent: 7.03868 },
  { names: ['Fading Black'], percent: 7.03868 },
  { names: ['Light Chestnut'], percent: 1.452 },
  { names: ['Red Chestnut'], percent: 4.224 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 2.772 },
  { names: ['Standard Chestnut'], percent: 3.828 },
  { names: ['Golden Chestnut'], percent: 0.924 },
  ...sealNames.map(name => ({ names: [name], percent: 1.4175 })),
  { names: ['Dapple Grey'], percent: 2.6667 },
  { names: ['Steel Grey'], percent: 1.3333 },
  { names: ['Rose Grey'], percent: 4 },
  { names: ['White Grey'], percent: 1.3333 },
  { names: ['Fleabitten Grey'], percent: 1.3333 },
  { names: ['Light Dapple Grey'], percent: 1.3333 },
];
const familyShareTargets = [
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 52.21788,
  },
  { label: 'Seal Brown', names: sealNames, percent: 8.50476 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 14.07736 },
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
    percent: 13.2,
  },
  { label: 'Grey (all stages)', names: greyNames, percent: 12 },
];
// Hard-coded genotype shares of the whole breed (percent) read from the new seed weights.
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 15 },
  { label: 'Chestnut carrier E/e', percent: 42 },
  { label: 'No Chestnut gene E/E', percent: 43 },
  { label: 'Black agouti a/a', percent: 18.82 },
  { label: 'Grey carriers', percent: 12 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no gene
// for any of them (its Dun alleles are nd1 and nd2, neither true Dun), so none rolls. The namer test keeps this list complete.
const absentSealModifierNames = [
  'Seal Dun',
  'Seal Brown Roan',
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
  'Seal Buckskin',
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
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Silesian horse coat colors (Equoria-dvm7f, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let wholeTotal = 0;
  let sealTotal = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Silesian horse.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.A_Agouti === 'a/a') {
        genotypeCounts['a/a']++;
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
      wholeTotal++;
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: only the horses that are Seal Brown (At/a or At/At with an E-positive pair), at the seed's own relative
    // weights, no Grey; checked within the family so its six shades get a tight check.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/e': 0.42, 'E/E': 0.43 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.1015, 'At/At': 0.0122 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const genotype = generateGenotype(forced, sealRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, sealRng);
      sealTotal++;
      sealCounts.set(phenotype.colorName, (sealCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Silesian horse, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Silesian horse');
    expect(offList).toBe(0);
    expect(wholeTotal).toBe(1381000);
    expect(sealTotal).toBe(1000000);
  });

  it('rolls no true Dun, no Roan and no pattern (the breed has no gene for them; nd1 and nd2 are not Dun)', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Dun') || name.includes('Roan'))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect(genotypeCounts.roan).toBe(0);
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });

  it('takes one 5-point step from Chestnut to Bay (Q-DESK-682 B): e/e 0.15, a/a 0.1882, the 0.8/0.2 seal brown split kept', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.15, 'E/e': 0.42, 'E/E': 0.43 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1882,
      'A/a': 0.4018,
      'A/A': 0.1929,
      'A/At': 0.0974,
      'At/At': 0.0122,
      'At/a': 0.1015,
      'A+/A': 0.0019,
      'A+/a': 0.0041,
    });
    expect(Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.alleleWeights.A_Agouti).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Seal brown split of Q-DESK-672: A/A 0.64p, A/At 0.32p, At/At 0.04p; A/a 0.8q, At/a 0.2q.
    const weights = profile.alleleWeights.A_Agouti;
    // Wild bay (A+, owner 2026-12-22) came out of A/A and A/a one for one, so it is put back before the split.
    const p = weights['A/A'] + weights['A+/A'] + weights['A/At'] + weights['At/At'];
    const q = weights['A/a'] + weights['A+/a'] + weights['At/a'];
    expect(weights['A/A'] + weights['A+/A']).toBeCloseTo(0.64 * p, 3);
    expect(weights['A/At']).toBeCloseTo(0.32 * p, 3);
    expect(weights['At/At']).toBeCloseTo(0.04 * p, 3);
    expect(weights['A/a'] + weights['A+/a']).toBeCloseTo(0.8 * q, 3);
    expect(weights['At/a']).toBeCloseTo(0.2 * q, 3);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
  });

  it('keeps every other locus, the shade weight maps, the modifiers and the derived means as the seed states them', () => {
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias['Seal Brown']).toEqual({
      standard: 0.167,
      dark: 0.167,
      light: 0.167,
      black: 0.167,
      mahogany: 0.167,
      chocolate: 0.167,
    });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.05, rabicano: 0.04 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 539, status: 'derived' });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
  });

  it('documents the cost of the one-step limit: Bay with Seal Brown and Black stay below the stud-book ranges (Q-DESK-682 B)', () => {
    // Constants only. Stud-book analysis: Bay roughly 70-80, Black 17-23 (Grey and Chestnut occasional). Shares are of the whole
    // breed, Grey included, so they are not directly comparable with a Grey-free book; the gap is still named.
    const bayWithSeal = 60.72264;
    const black = 14.07736;
    expect(bayWithSeal).toBeLessThan(70);
    expect(black).toBeLessThan(17);
    // One step moved Bay with Seal Brown up by 4.40 points of the whole breed (56.32 -> 60.72) and Chestnut down by 4.40.
    expect(Math.round((bayWithSeal - 56.32) * 100) / 100).toBe(4.4);
    expect(Math.round((17.6 - 13.2) * 100) / 100).toBe(4.4);
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family 8.5% of founders)', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      const within = 100 / 6;
      expect([name, Math.abs(share - within) < shareTolerance(within, sealRolls, shadeCap)]).toEqual([name, true]);
    }
    expect(deviationsInTolerance(100 / 6, sealRolls, shadeCap)).toBeGreaterThanOrEqual(4);
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Black agouti a/a': genotypeCounts['a/a'],
      'Grey carriers': genotypeCounts.grey,
    })[label] / wholeRolls;

  it('rolls the Extension, Agouti and Grey genotypes at their seeded shares (e/e 15, a/a 18.82, Grey 12)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < genotypeTolerance]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shadeCounts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Seal Brown, Black, Chestnut, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
    // Bay with Seal Brown is the bead's 69 percent before Grey (60.72264 of the whole breed by enumeration).
    near([...familyShareTargets[0].names, ...sealNames], 60.72264, familyCap);
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        (genotypeTolerance * 100) / sampleDeviation(percent, wholeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ['Bay with Seal Brown', deviationsInTolerance(60.72264, wholeRolls, familyCap)],
      ['Seal Brown within the family', deviationsInTolerance(100 / 6, sealRolls, shadeCap)],
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    // No shade check is looser than the cap, and no check is below 4.
    for (const { names, percent } of shadeTargets) {
      expect([names, shareTolerance(percent, wholeRolls, shadeCap) <= 0.15]).toEqual([names, true]);
    }
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed x weight / total, before and after +/-0.05 on that weight alone (hard-coded family shares)
    const familyPercents = { Bay: 52.21788, Black: 14.07736, Chestnut: 13.2 };
    const rows = [
      ['Standard Bay', 20.887152, 'Bay', 'standard'],
      ['Golden Bay', 15.665364, 'Bay', 'light'],
      ['Mahogany Bay', 15.665364, 'Bay', 'dark'],
      ['Nonfading Black', 7.03868, 'Black', 'standard'],
      ['Fading Black', 7.03868, 'Black', 'faded'],
      ['Light Chestnut', 3.96, 'Chestnut', 'light'],
      ['Red Chestnut', 5.28, 'Chestnut', 'medium'],
      ['Dark and Liver Chestnut', 3.96, 'Chestnut', 'dark'],
    ];
    for (const [label, percent, family, key] of rows) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      const own = weights[key];
      const at = delta => (familyPercents[family] * (own + delta)) / (total + delta);
      const shift = Math.min(Math.abs(at(0.05) - at(0)), Math.abs(at(-0.05) - at(0)));
      expect([label, shareTolerance(percent, wholeRolls, shadeCap) < shift]).toEqual([label, true]);
    }
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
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
              for (const D_Dun of ['nd1/nd1', 'nd1/nd2', 'nd2/nd2', 'D/nd2']) {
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
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
