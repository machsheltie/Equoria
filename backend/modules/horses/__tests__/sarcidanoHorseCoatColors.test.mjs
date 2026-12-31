/**
 * Sarcidano horse founder colors (Equoria-lpctq, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (master 5eb4ed77f): E_Extension e/e 0.55, E/e 0.35, E/E 0.10 (unchanged); A_Agouti a/a 0.35, A/a 0.36, A/A 0.128,
 * A/At 0.064, At/At 0.008, At/a 0.09; Grey G/g 0.15 (15 percent Grey). Before Grey that was Chestnut 55, Bay-family 29.25 and Black
 * 15.75 percent (after Grey, enumerated by script through the real namer: Chestnut 46.75, Bay 21.114, Seal Brown 3.7485, Black
 * 13.3875, Grey 15 - with Bay-family meaning Bay plus Seal Brown).
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number). The typed genotypes are Mura 2024 (https://pmc.ncbi.nlm.nih.gov/articles/PMC10885979/, n=90: Chestnut 58, Black 28,
 * Bay 4) and Cosso 2022 (https://pmc.ncbi.nlm.nih.gov/articles/PMC9558981/, n=70: Chestnut 47, Black 19, Bay 4). They show Black
 * far more common and Bay far rarer than the game, so Black rises one step 15.75 -> 20.75 percent before Grey (E positive 0.45 x
 * a/a 0.461111 = 0.2075) and the Bay family gives it up 29.25 -> 24.25 (0.45 x 0.538889). Chestnut stays 55 (e/e 0.55, E/e 0.35,
 * E/E 0.10 untouched). The other agouti alleles keep the old seal brown split of Q-DESK-672 by scaling with 0.538889/0.65:
 * A/a 0.298462, A/A 0.10612, A/At 0.05306, At/At 0.006632, At/a 0.074615, so Seal Brown moves 4.41 -> 3.656 percent before Grey (it
 * is part of the Bay family). Grey stays 15 percent, markings and shade weights are unchanged (Dot gave no ordinary-white count,
 * so no white step under Q-DESK-783 A). Visible Bay labels in the studies are not read as typed Bay (no ASIP, STX17 or Seal Brown
 * claim). New enumerated founder shares after Grey: Chestnut 46.75, Bay 17.5048065, Seal Brown 3.10769775, Black 17.63749575, Grey 15.
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black, six Seal Brown shades and six Grey stages. The breed has no
 * Dun (only nd1 and nd2), Cream, Roan or pattern gene, so none of those rolls. Every share is a hard-coded percent of the whole
 * breed, enumerated by script over all E, A, G and D genotypes through the real namer, with the engine's own shade slots
 * (Chestnut 3-4-3, Bay 3-4-3, Black 5-5, Seal Brown 7 equal) and its genotype-hash Grey stages; never read from the seed. Every
 * shade check is capped at 0.15 points, every family check at 0.3, each at 4 sampling deviations or more of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance
 *   Chestnut            46.75%         whole-breed shade, 3 shades (1.3M)      0.15 (shades), 0.3 (family)
 *   Bay                 17.5048065%    whole-breed shade, 3 shades (1.3M)      0.15
 *   Black               17.63749575%   whole-breed shade, 2 shades (1.3M)      0.15
 *   Seal Brown          3.10769775%    forced-loci within-family, 7 names (1M) 0.15 of the family's own share
 *   (no shadeBias entry) Grey 15% is checked as a family and by its six stage names on the whole-breed stream.
 *   Seal Brown gets a forced-loci stream (E/e and E/E at 0.35:0.10, At/a and At/At at 0.074615:0.006632, g/g) checked within
 *   the family; every seal brown modifier the namer can name is checked by its own name, and none rolls (no Dun, Cream, Pearl,
 *   Champagne, Silver or Roan gene).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 55%, E/e 35%, E/E 10%, Grey carriers 15%.
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), unchanged by this bead.
 * Seeds: whole-breed 20264701, markings 20264702, forced seal brown 20264703 (arbitrary, fixed before any run).
 *
 * Documented cost: two typed cohorts (n=90, n=70) set a direction only; one 5-point step is the most they support (Q-DESK-682 B),
 * so visible Black is 17.6 percent after Grey and Chestnut (typed about 64 percent) is not raised; later steps await Stacey.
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
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sarcidano horse.txt');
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
const wholeSeed = 20264701;
const markingSeed = 20264702;
const sealSeed = 20264703;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 8.5015 },
  { names: ['Golden Bay'], percent: 1.5615 },
  { names: ['Mahogany Bay'], percent: 2.776 },
  { names: ['Blood Bay'], percent: 2.082 },
  { names: ['Copper Bay'], percent: 1.5615 },
  { names: ['Honey Bay'], percent: 0.8675 },
  { names: ['Wild Bay'], percent: 0.1548 },
  { names: ['Red Chestnut'], percent: 14.96 },
  { names: ['Light Chestnut'], percent: 5.1425 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 9.8175 },
  { names: ['Standard Chestnut'], percent: 13.5575 },
  { names: ['Golden Chestnut'], percent: 3.2725 },
  { names: ['Nonfading Black'], percent: 8.818747875 },
  { names: ['Fading Black'], percent: 8.818747875 },
  ...sealNames.map(name => ({ names: [name], percent: 0.5179 })),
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
    percent: 46.75,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 17.5048065,
  },
  { label: 'Seal Brown', names: sealNames, percent: 3.10769775 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 17.63749575 },
  { label: 'Grey (all stages)', names: greyNames, percent: 15 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 55 },
  { label: 'Chestnut carrier E/e', percent: 35 },
  { label: 'No Chestnut gene E/E', percent: 10 },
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

describe('Sarcidano horse coat colors (Equoria-lpctq)', () => {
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
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sarcidano horse.txt'));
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
    forced.alleleWeights.E_Extension = { 'E/e': 0.35, 'E/E': 0.1 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.074615, 'At/At': 0.006632 };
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

  it('reads its own seed file: the parsed breed name is exactly Sarcidano horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Sarcidano horse');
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

  it('leaves the Extension weights as they were (Chestnut 55 percent) and summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.35, 'E/E': 0.1 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('takes Black 15.75 -> 20.75 percent before Grey, the Bay family 29.25 -> 24.25 and keeps the 0.8/0.2 seal brown split', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.461111,
      'A/a': 0.295462,
      'A/A': 0.10502,
      'A/At': 0.05306,
      'At/At': 0.006632,
      'At/a': 0.074615,
      'A+/A': 0.0011,
      'A+/a': 0.003,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Before Grey: E positive 0.45 x a/a 0.461111 = Black 20.75 percent (old 15.75); Bay family 0.45 x 0.538889 = 24.25 (old 29.25).
    const ePositive = 1 - profile.alleleWeights.E_Extension['e/e'];
    expect(ePositive).toBeCloseTo(0.45, 12);
    expect(weights['a/a'] * ePositive).toBeCloseTo(0.2075, 5);
    expect(weights['a/a'] * ePositive - 0.1575).toBeCloseTo(0.05, 5);
    expect((1 - weights['a/a']) * ePositive).toBeCloseTo(0.2425, 5);
    expect(0.2925 - (1 - weights['a/a']) * ePositive).toBeCloseTo(0.05, 5);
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
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.08, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 548, status: 'derived' });
    expect(ruleComputedMeans(profile).bayBlackDistribution).toBe(548);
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

  it('rolls the Extension and Grey genotypes at their seeded shares (Chestnut e/e 55%, Grey 15%)', () => {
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
