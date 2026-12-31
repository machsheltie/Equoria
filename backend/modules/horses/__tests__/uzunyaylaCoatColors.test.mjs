/**
 * Uzunyayla coat colors (Equoria-z7dz1, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.05, E/e 0.35, E/E 0.6; A_Agouti a/a 0.5, A/a 0.336, A/A 0.0512,
 * A/At 0.0256, At/At 0.0032, At/a 0.084; Grey G/g 0.05. Shares of the whole breed, by script over every E, A, D and G genotype
 * through the real namer: Chestnut 4.75, Black 45.125, Bay 37.2552, Seal Brown 7.8698 (Bay with Seal Brown 45.125), Grey 5.
 * New ruling: Q-DESK-682 B (one 5-point step, in the direction the research shows, never to a quoted number). The Yilmaz breed
 * paper reports Bay as the usual color, then Black and Grey, with Chestnut rare, and the old seed made Black exactly as common as
 * Bay, so Black falls one step (47.5 -> 42.5 before Grey) and Bay with Seal Brown rises one step (47.5 -> 52.5 before Grey).
 * New contract: a/a 0.4474, A/a 0.3714, A/A 0.0566, A/At 0.0283, At/At 0.0035, At/a 0.0928 (the old ratios among the A-positive
 * pairs kept, sum 1); E_Extension and Grey unchanged. Shares of the whole breed by the same script: Chestnut 4.75, Black
 * 40.37785, Bay 41.18107, Seal Brown 8.69107 (Bay with Seal Brown 49.87214), Grey 5. The shade weights, modifiers and every other
 * locus are unchanged. No roan, cream, pinto or true dun: the breed has no gene for them (nd1 and nd2 are not Dun).
 * The white markings step is checked in uzunyayla.integration.test.mjs.
 *
 * Documented cost (constants only, checked below): the step leaves Black at 40.38 of the whole breed against a Bay with Seal
 * Brown of 49.87; Q-DESK-682 B caps one correction at 5 points per family and forbids moving to a quoted number, so any
 * remaining gap is left for a later step.
 *
 * Colors by name (the engine names them): Bay (three shades), Seal Brown (six shades, equal), Black (two), Chestnut (three
 * shade slots; Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together)
 * and six Grey stages that a new horse rolls. Every share below is a hard-coded percent of the whole breed, enumerated by
 * script (family x shade weight; Grey stages by the real namer), never read from the seed. Every shade check is capped at 0.15
 * points, every family check at 0.3, each at 4 sampling deviations or more of its own share (tolerance = min(cap, 4.2
 * deviations)).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; tolerances in points; deviations =
 * tolerance / sampling deviation of that share at the stated rolls, by script):
 *   family (shadeBias)  founder share  stream (rolls)                          shade tolerance (points)     deviations
 *   Black               40.37785%      whole-breed, 2 shades (1.3M)            Nonfading .1479, Fading .1479           4.20 each
 *   Bay                 41.18107%      whole-breed, 3 shades (1.3M)            Standard .1366, Golden/Mahogany .1212   4.20 each
 *   Seal Brown          8.69107%       whole-breed, 7 shades (1.3M)            .0408 each                              4.20 each
 *   Chestnut            4.75%          forced-loci within-family, 3 (1.8M)     Light/Dark+Liver .1435, Red .1500 (cap) 4.20, 4.20, 4.11
 *   (no shadeBias entry) Grey 5% is checked as a family (0.0803, 4.20) and by its six stage names on the whole-breed stream
 *   (Dapple .0318, Steel .0137, Rose .0378, White .0608, Fleabitten .0090, Light Dapple .0159; 4.20 each).
 *   Chestnut shades on the whole-breed stream: Light/Dark+Liver .0437, Red .0503 (4.20 each); family checks on that stream: Bay
 *   .1813, Seal Brown .1038, Black .1807, Chestnut .0784, Bay with Seal Brown .1842 (all 4.20).
 *   Chestnut is under 5% of founders, so it gets its own forced-loci stream (E_Extension e/e only, g/g, A and D as seeded) checked
 *   within the family; its family share on the whole stream is checked too. Seal Brown is 8.69% of founders and its six
 *   shades 1.2416% each, so they sit on the whole-breed stream at 4.2 deviations.
 *   Every seal brown modifier the namer can name is checked by its own name, and none rolls (no true Dun, Cream, Pearl,
 *   Champagne, Silver or Roan gene).
 *   Genotype shares on the whole stream, fixed 0.3 points: e/e 5, E/e 35, E/E 60, a/a 44.74, Grey carriers 5.
 * Seeds: whole-breed 20264401, forced Chestnut 20264402 (arbitrary, fixed before any run). Five other seed pairs (11/12, 222/223,
 * 3333/3334, 44444/44445, 555555/555556) were tried by scratch script on the same streams: the worst whole-breed shade deviation was
 * 0.70 of its tolerance (seeds 11 and 3333) and the worst Chestnut within-family 0.35 (seed 44444); the chosen pair measured 0.60 and 0.32.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Uzunyayla.txt');
const genotypeTolerance = 0.003;
const wholeRolls = 1300000;
const chestnutRolls = 1800000;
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
const wholeSeed = 20264401;
const chestnutSeed = 20264402;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 19.9886 },
  { names: ['Golden Bay'], percent: 3.6714 },
  { names: ['Mahogany Bay'], percent: 6.5269 },
  { names: ['Blood Bay'], percent: 4.8952 },
  { names: ['Copper Bay'], percent: 3.6714 },
  { names: ['Honey Bay'], percent: 2.0396 },
  { names: ['Wild Bay'], percent: 0.3881 },
  { names: ['Nonfading Black'], percent: 20.1889 },
  { names: ['Fading Black'], percent: 20.1889 },
  { names: ['Standard Chestnut'], percent: 1.3775 },
  { names: ['Red Chestnut'], percent: 1.52 },
  { names: ['Light Chestnut'], percent: 0.5225 },
  { names: ['Golden Chestnut'], percent: 0.3325 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.9975 },
  ...sealNames.map(name => ({ names: [name], percent: 1.4485 })),
  { names: ['Dapple Grey'], percent: 1.1111 },
  { names: ['Steel Grey'], percent: 0.5556 },
  { names: ['Rose Grey'], percent: 1.6667 },
  { names: ['White Grey'], percent: 0.5556 },
  { names: ['Fleabitten Grey'], percent: 0.5556 },
  { names: ['Light Dapple Grey'], percent: 0.5556 },
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const familyShareTargets = [
  { label: 'Bay', names: bayNames, percent: 41.1811 },
  { label: 'Seal Brown', names: sealNames, percent: 8.6911 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 40.3778 },
  { label: 'Chestnut', names: chestnutNames, percent: 4.75 },
  { label: 'Grey (all stages)', names: greyNames, percent: 5 },
];
// Forced Chestnut stream: percent of the family (its shade weights).
const chestnutWithin = [
  { names: ['Standard Chestnut'], percent: 29 },
  { names: ['Red Chestnut'], percent: 32 },
  { names: ['Light Chestnut'], percent: 11 },
  { names: ['Golden Chestnut'], percent: 7 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 21 },
];
// Hard-coded genotype shares of the whole breed (percent) read from the new seed weights.
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 5 },
  { label: 'Chestnut carrier E/e', percent: 35 },
  { label: 'No Chestnut gene E/E', percent: 60 },
  { label: 'Black agouti a/a', percent: 44.74 },
  { label: 'Grey carriers', percent: 5 },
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

describe('Uzunyayla coat colors (Equoria-z7dz1, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let wholeTotal = 0;
  let chestnutTotal = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const chestnutCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Uzunyayla.txt'));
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
    // Forced loci: only the Chestnut horses (e/e), no Grey, A and D at the seed's own weights; checked within the family because
    // Chestnut is under 5% of founders.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'e/e': 1 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const chestnutRng = seededRng(chestnutSeed);
    for (let i = 0; i < chestnutRolls; i++) {
      const genotype = generateGenotype(forced, chestnutRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, chestnutRng);
      chestnutTotal++;
      chestnutCounts.set(phenotype.colorName, (chestnutCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Uzunyayla, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Uzunyayla');
    expect(offList).toBe(0);
    expect(wholeTotal).toBe(1300000);
    expect(chestnutTotal).toBe(1800000);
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

  it('takes one 5-point step from Black to Bay (Q-DESK-682 B): a/a 0.4474, Extension and Grey unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4474,
      'A/a': 0.3677,
      'A/A': 0.056,
      'A/At': 0.0283,
      'At/At': 0.0035,
      'At/a': 0.0928,
      'A+/A': 0.0006,
      'A+/a': 0.0037,
    });
    expect(Object.values(profile.alleleWeights.A_Agouti).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
  });

  it('moves Black and Bay with Seal Brown by 5 points of the starting horses before Grey, no more (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-4;
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const nonChestnut = 1 - e['e/e'];
    expect(Math.abs(nonChestnut * a['a/a'] - 0.95 * 0.5)).toBeLessThanOrEqual(cap);
    expect(Math.abs(nonChestnut * (1 - a['a/a']) - 0.95 * 0.5)).toBeLessThanOrEqual(cap);
    // Black falls, Bay with Seal Brown rises, Chestnut stays.
    expect(nonChestnut * a['a/a']).toBeLessThan(0.475);
    expect(nonChestnut * (1 - a['a/a'])).toBeGreaterThan(0.475);
    // The old ratios among the A-positive pairs and the 0.8/0.2 seal brown split are kept (rounded to 4 places).
    const oldPositive = { 'A/a': 0.336, 'A/A': 0.0512, 'A/At': 0.0256, 'At/At': 0.0032, 'At/a': 0.084 };
    const scale = (1 - a['a/a']) / 0.5;
    // A Wild Bay pair (A+) counts with the plain pair it came from.
    const positive = { ...a, 'A/a': a['A/a'] + a['A+/a'], 'A/A': a['A/A'] + a['A+/A'] };
    for (const [key, weight] of Object.entries(oldPositive)) {
      expect([key, Math.abs(positive[key] - weight * scale) < 0.0001]).toEqual([key, true]);
    }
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
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.04, pangare: 0.06, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 548, status: 'derived' });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
  });

  it('documents the cost of the one-step limit: Black stays well under Bay with Seal Brown (Q-DESK-682 B)', () => {
    // Constants only. Whole-breed shares by enumeration, Grey included (Grey is 5 either way).
    const black = 40.37785;
    const bayWithSeal = 49.87214;
    expect(Math.round((bayWithSeal - 45.125) * 100) / 100).toBe(4.75);
    expect(Math.round((45.125 - black) * 100) / 100).toBe(4.75);
    expect(bayWithSeal).toBeGreaterThan(black);
  });

  it('rolls each Chestnut shade within the family on a forced-loci stream (family 4.75% of founders)', () => {
    expect([...chestnutCounts.keys()].filter(name => !chestnutNames.includes(name))).toEqual([]);
    const familyTotal = chestnutNames.reduce((sum, name) => sum + (chestnutCounts.get(name) ?? 0), 0);
    expect(familyTotal).toBe(chestnutRolls);
    for (const { names, percent } of chestnutWithin) {
      const share = (names.reduce((sum, name) => sum + (chestnutCounts.get(name) ?? 0), 0) / chestnutRolls) * 100;
      expect([names, Math.abs(share - percent) < shareTolerance(percent, chestnutRolls, shadeCap)]).toEqual([
        names,
        true,
      ]);
      expect(deviationsInTolerance(percent, chestnutRolls, shadeCap)).toBeGreaterThanOrEqual(4);
    }
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Black agouti a/a': genotypeCounts['a/a'],
      'Grey carriers': genotypeCounts.grey,
    })[label] / wholeRolls;

  it('rolls the Extension, Agouti and Grey genotypes at their seeded shares (e/e 5, a/a 44.74, Grey 5)', () => {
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
    // Bay with Seal Brown is the bead's 52.5 percent before Grey (49.87214 of the whole breed by enumeration).
    near([...familyShareTargets[0].names, ...sealNames], 49.87214, familyCap);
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
      ['Bay with Seal Brown', deviationsInTolerance(49.87214, wholeRolls, familyCap)],
      ...chestnutWithin.map(({ names, percent }) => [
        `${names.join('/')} within Chestnut`,
        deviationsInTolerance(percent, chestnutRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    // No shade check is looser than the cap.
    for (const { names, percent } of shadeTargets) {
      expect([names, shareTolerance(percent, wholeRolls, shadeCap) <= 0.15]).toEqual([names, true]);
    }
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    // family share of the whole breed x weight / total, before and after +/-0.05 on that weight alone (hard-coded family shares)
    const familyPercents = { Bay: 41.18107, Black: 40.37785, Chestnut: 4.75, 'Seal Brown': 8.69107 };
    const rows = [
      ['Standard Bay', 16.472428, 'Bay', 'standard'],
      ['Golden Bay', 12.354321, 'Bay', 'light'],
      ['Mahogany Bay', 12.354321, 'Bay', 'dark'],
      ['Nonfading Black', 20.188925, 'Black', 'standard'],
      ['Fading Black', 20.188925, 'Black', 'faded'],
      ['Light Chestnut', 1.425, 'Chestnut', 'light'],
      ['Red Chestnut', 1.9, 'Chestnut', 'medium'],
      ['Dark and Liver Chestnut', 1.425, 'Chestnut', 'dark'],
      ['Standard Seal Brown', 1.241581, 'Seal Brown', 'standard'],
    ];
    for (const [label, percent, family, key] of rows) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      const own = weights[key];
      const at = delta => (familyPercents[family] * (own + delta)) / (total + delta);
      const shift = Math.min(Math.abs(at(0.05) - at(0)), Math.abs(at(-0.05) - at(0)));
      expect([label, shareTolerance(percent, wholeRolls, shadeCap) < shift]).toEqual([label, true]);
    }
    // Chestnut within the family: +/-0.05 on one shade weight moves its own share by 3 points or more.
    for (const key of ['light', 'medium', 'dark']) {
      const weights = profile.shadeBias.Chestnut;
      const own = weights[key];
      const at = delta => (100 * (own + delta)) / (1 + delta);
      const shift = Math.min(Math.abs(at(0.05) - at(0)), Math.abs(at(-0.05) - at(0)));
      expect(shareTolerance(30, chestnutRolls, shadeCap)).toBeLessThan(shift);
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
