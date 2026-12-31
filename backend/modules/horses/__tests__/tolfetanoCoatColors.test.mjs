/**
 * Tolfetano founder colors (Equoria-3rpss, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (master 596f73114): E_Extension e/e 0.30, E/e 0.42, E/E 0.28; A_Agouti a/a 0.30, A/a 0.36, A/A 0.16, A/At 0.08,
 * At/At 0.01, At/a 0.09; Grey G/g 0.15 (15 percent Grey). Before Grey that was Chestnut 30, Bay-family 49 and Black 21 percent
 * (after Grey, enumerated by script through the real namer: Chestnut 25.5, Bay 35.7, Seal Brown 5.95, Black 17.85).
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number). ANAREAI (https://www.anareai.it/le-razze-a-limitata-diffusione/cavallo-tolfetano) reports 71.8 percent Black among 42
 * characterized horses, not across the 2,048 registered, so it is a direction only: Black is too rare in the game. Black rises
 * one step 21 -> 26 percent before Grey (E positive 0.75 x a/a 0.346667 = 0.26) and Chestnut gives it up 30 -> 25 (e/e 0.25, E/e
 * 0.45, E/E 0.30, which keeps the old 0.42:0.28 ratio). The Bay family stays 49 percent before Grey (0.75 x 0.653333) and
 * the other agouti alleles keep the old seal brown split of Q-DESK-672 by scaling with 0.653333/0.70: A/a 0.336, A/A 0.149333,
 * A/At 0.074667, At/At 0.009333, At/a 0.084, so Seal Brown stays 5.95 percent of founders. Grey stays 15 percent, markings and
 * shade weights are unchanged (Dot gave no ordinary-white count, so no white step under Q-DESK-783 A). New enumerated founder
 * shares after Grey: Chestnut 21.25, Bay 35.7, Seal Brown 5.94997875, Black 22.100021, Grey 15.
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black, six Seal Brown shades and six Grey stages. The breed has no
 * Dun (only nd1 and nd2), Cream, Roan or pattern gene, so none of those rolls. Every share is a hard-coded percent of the whole
 * breed, enumerated by script over all E, A, G and D genotypes through the real namer, with the engine's own shade slots
 * (Chestnut 3-4-3, Bay 3-4-3, Black 5-5, Seal Brown 7 equal) and its genotype-hash Grey stages; never read from the seed. Every
 * shade check is capped at 0.15 points, every family check at 0.3, each at 4 sampling deviations or more of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance
 *   Chestnut            21.25%         whole-breed shade, 3 shades (1.3M)      0.15 (shades), 0.3 (family)
 *   Bay                 35.7%          whole-breed shade, 3 shades (1.3M)      0.15
 *   Black               22.100021%     whole-breed shade, 2 shades (1.3M)      0.15
 *   Seal Brown          5.94997875%    forced-loci within-family, 7 names (1M) 0.15 of the family's own share
 *   (no shadeBias entry) Grey 15% is checked as a family and by its six stage names on the whole-breed stream.
 *   Seal Brown gets a forced-loci stream anyway (E/e and E/E at 0.45:0.30, At/a and At/At at 0.084:0.009333, g/g) checked within
 *   the family; every seal brown modifier the namer can name is checked by its own name, and none rolls (no Dun, Cream, Pearl,
 *   Champagne, Silver or Roan gene).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 25%, E/e 45%, E/E 30%, Grey carriers 15%.
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), unchanged by this bead.
 * Seeds: whole-breed 20264301, markings 20264302, forced seal brown 20264303 (arbitrary, fixed before any run).
 *
 * Documented cost: a cohort of 42 sets a direction only; one 5-point step is the most it supports (Q-DESK-682 B), so visible
 * Black is 22.1 percent after Grey; later steps await Stacey.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Tolfetano.txt');
const tolerance = 0.003;
const wholeRolls = 1300000;
const sealRolls = 1000000;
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
const wholeSeed = 20264301;
const markingSeed = 20264302;
const sealSeed = 20264303;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 17.3414 },
  { names: ['Golden Bay'], percent: 3.1852 },
  { names: ['Mahogany Bay'], percent: 5.6625 },
  { names: ['Blood Bay'], percent: 4.2469 },
  { names: ['Copper Bay'], percent: 3.1852 },
  { names: ['Honey Bay'], percent: 1.7695 },
  { names: ['Wild Bay'], percent: 0.3094 },
  { names: ['Red Chestnut'], percent: 6.8 },
  { names: ['Light Chestnut'], percent: 2.3375 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.4625 },
  { names: ['Standard Chestnut'], percent: 6.1625 },
  { names: ['Golden Chestnut'], percent: 1.4875 },
  { names: ['Nonfading Black'], percent: 11.0500106 },
  { names: ['Fading Black'], percent: 11.0500106 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9917 })),
  { names: ['Dapple Grey'], percent: 3.3333 },
  { names: ['Steel Grey'], percent: 1.6667 },
  { names: ['Rose Grey'], percent: 5 },
  { names: ['White Grey'], percent: 1.6667 },
  { names: ['Fleabitten Grey'], percent: 1.6667 },
  { names: ['Light Dapple Grey'], percent: 1.6667 },
];
const familyShareTargets = [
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
    percent: 21.25,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 35.7,
  },
  { label: 'Seal Brown', names: sealNames, percent: 5.94997875 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 22.100021 },
  { label: 'Grey (all stages)', names: greyNames, percent: 15 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 25 },
  { label: 'Chestnut carrier E/e', percent: 45 },
  { label: 'No Chestnut gene E/E', percent: 30 },
  { label: 'Grey carriers', percent: 15 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks); unchanged by this bead.
const faceTargets = [
  { key: 'none', percent: 55 },
  { key: 'star', percent: 22 },
  { key: 'strip', percent: 12 },
  { key: 'blaze', percent: 4 },
  { key: 'snip', percent: 7 },
];
// Per leg: 0.80 unmarked, plus 0.20 x the leg-specific weights (coronet .40, pastern .30, sock .18, stocking .12).
const legTargets = [
  { key: 'none', percent: 80 },
  { key: 'coronet', percent: 8 },
  { key: 'pastern', percent: 6 },
  { key: 'sock', percent: 3.6 },
  { key: 'stocking', percent: 2.4 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no gene
// for any of them (its Dun alleles are nd1 and nd2 only), so none rolls. The namer test keeps this list complete.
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

describe('Tolfetano coat colors (Equoria-3rpss)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Tolfetano.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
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
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: only the horses that are Seal Brown (At/a or At/At with an E-positive pair), at the seed's own relative
    // weights, no Grey; checked within the family because Seal Brown is under 5% of founders.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/e': 0.45, 'E/E': 0.3 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.084, 'At/At': 0.009333 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const genotype = generateGenotype(forced, sealRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, sealRng);
      sealCounts.set(phenotype.colorName, (sealCounts.get(phenotype.colorName) ?? 0) + 1);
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

  it('reads its own seed file: the parsed breed name is exactly Tolfetano, and only listed genotypes roll', () => {
    expect(breedName).toBe('Tolfetano');
    expect(offList).toBe(0);
  });

  it('rolls no Dun, no Roan and no pattern (the breed has no gene for them; nd1 and nd2 are not Dun)', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Dun') || name.includes('Roan'))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect(genotypeCounts.roan).toBe(0);
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });

  it('takes one 5-point step off the recessive Chestnut pair (Q-DESK-682 B) and keeps the Extension weights summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // Old e/e 0.30: exactly one 5-point step, never to a quoted number.
    expect(0.3 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 12);
  });

  it('takes Black 21 -> 26 percent before Grey, holds the Bay family at 49 and keeps the 0.8/0.2 seal brown split', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.346667,
      'A/a': 0.3326,
      'A/A': 0.147833,
      'A/At': 0.074667,
      'At/At': 0.009333,
      'At/a': 0.084,
      'A+/A': 0.0015,
      'A+/a': 0.0034,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Before Grey: E positive 0.75 x a/a 0.346667 = Black 26 percent (old 21); Bay family 0.75 x 0.653333 = 49 (unchanged).
    const ePositive = 1 - profile.alleleWeights.E_Extension['e/e'];
    expect(weights['a/a'] * ePositive).toBeCloseTo(0.26, 5);
    expect(weights['a/a'] * ePositive - 0.21).toBeCloseTo(0.05, 5);
    expect((1 - weights['a/a']) * ePositive).toBeCloseTo(0.49, 5);
    // Seal brown split of Q-DESK-672: A/A 0.64p, A/At 0.32p, At/At 0.04p; A/a 0.8q, At/a 0.2q.
    // Wild bay (A+, owner 2026-12-22) came out of A/A and A/a one for one, so it is put back before the split.
    const p = weights['A/A'] + weights['A+/A'] + weights['A/At'] + weights['At/At'];
    const q = weights['A/a'] + weights['A+/a'] + weights['At/a'];
    expect(weights['A/A'] + weights['A+/A']).toBeCloseTo(0.64 * p, 4);
    expect(weights['A/At']).toBeCloseTo(0.32 * p, 4);
    expect(weights['At/At']).toBeCloseTo(0.04 * p, 4);
    expect(weights['A/a'] + weights['A+/a']).toBeCloseTo(0.8 * q, 4);
    expect(weights['At/a']).toBeCloseTo(0.2 * q, 4);
  });

  it('keeps Grey at 15% and every other locus, the shade weight maps and the derived mean as the seed states them', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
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
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.08, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family under 5% of founders)', () => {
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
      'Grey carriers': genotypeCounts.grey,
    })[label] / wholeRolls;

  it('rolls the Extension and Grey genotypes at their seeded shares (Chestnut e/e 25%, Grey 15%)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < tolerance]).toEqual([label, true]);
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

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('holds the white markings as before: face and per-leg shares of the real generators', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    for (const { key, percent } of faceTargets) {
      const share = ((faceCounts.get(key) ?? 0) / markingRolls) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls, familyCap)]).toEqual([key, true]);
    }
    for (const { key, percent } of legTargets) {
      const share = ((legCounts.get(key) ?? 0) / (markingRolls * 4)) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls * 4, familyCap)]).toEqual([
        key,
        true,
      ]);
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
        (tolerance * 100) / sampleDeviation(percent, wholeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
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
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
