/**
 * Karachai horse founder colors and white markings (Equoria-ivd3x, Dot's color audit, Q-DESK-682 B and Q-DESK-783 A). Targets
 * are game estimates, never shown to players.
 *
 * Old contract (master 9ce8d7313): E_Extension e/e 0.20, E/e 0.42, E/E 0.38; A_Agouti a/a 0.48, A/a 0.28, A/A 0.1088, A/At
 * 0.0544, At/At 0.0068, At/a 0.07; Grey G/g 0.06; face none 0.50, star 0.24, strip 0.12, blaze 0.06, snip 0.08;
 * legsGeneralProbability 0.25. Before Grey that was Chestnut 20, Black 38.4 and Bay family 41.6 percent.
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number) and Q-DESK-783 A (white markings smaller in the research: lower one small step). The 2010 state studbook (106
 * stallions, 890 mares) shows Chestnut about 0.9 percent and Grey about 0.5 percent, so Chestnut e/e 0.20 -> 0.15 (E/e 0.42,
 * E/E 0.43), Grey G/g 0.06 -> 0.01, and the freed points go to the Bay and Seal Brown family (41.6 -> 46.75 percent before
 * Grey). Black stays near 38 percent (E positive 0.85 x a/a 0.45 = 38.25; old 38.4) because the studbook already shows less
 * Black than the game, so it is not raised: a/a 0.48 -> 0.45 with the seal brown splits of Q-DESK-672 kept (A/A 0.64p, A/At
 * 0.32p, At/At 0.04p of p = 0.18; A/a 0.8q, At/a 0.2q of q = 0.37): A/a 0.296, A/A 0.1152, A/At 0.0576, At/At 0.0072, At/a
 * 0.074. White: one move for face white (none 0.50 -> 0.55, star 0.24 -> 0.19) and one for the per-leg chance (0.25 -> 0.20);
 * leg types, the four-leg cap, shade weights and the Dun, Cream, Roan and pattern loci are unchanged. The studbook's karak
 * dark brown, the rare Roan and buckskin-like records are left for Dot's research (no gene is known).
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black, six Seal Brown shades and six Grey stages. The breed has no
 * Dun (only nd1 and nd2), Cream, Roan or pattern gene, so none of those rolls. Every share is a hard-coded percent of the
 * whole breed, enumerated by script over all E, A, G and D genotypes through the real namer (Chestnut 14.85, Bay 39.4495, Black
 * 37.8675, Seal Brown 6.833, Grey 1), with the engine's own shade slots (Chestnut 3-4-3, Bay 2-4-4, Black 5-5, Seal Brown 7
 * equal) and its genotype-hash Grey stages; never read from the seed. Every shade check is capped at 0.15 points, every
 * family check at 0.3, each at 4 sampling deviations or more of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance
 *   Chestnut            14.85%         whole-breed shade, 3 shades (1.3M)      0.15 (shades), 0.3 (family)
 *   Bay                 39.4495%       whole-breed shade, 3 shades (1.3M)      0.15
 *   Black               37.8675%       whole-breed shade, 2 shades (1.3M)      0.15
 *   Seal Brown          6.833%         whole-breed shade, 7 names (1.3M)       0.15
 *   (no shadeBias entry) Grey 1% is checked as a family and by its six stage names on the whole-breed stream.
 *   No family is under 5% of founders except Grey, whose stages are checked on the whole stream at 4.2 sampling deviations
 *   of their own tiny shares (far under 0.15 points), so halving or doubling Grey fails. Every seal brown modifier the namer
 *   can name is checked by its own name, and none rolls (no Dun, Cream, Pearl, Champagne, Silver or Roan gene).
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), at 4.2 deviations of each share.
 * Seeds: whole-breed 20264101, markings 20264102 (arbitrary, fixed before any run).
 *
 * Documented cost: the real breed's frequencies are one 2010 studbook analysis; one 5-point step per color is the most the
 * evidence supports (Q-DESK-682 B), so visible Chestnut is 14.85 percent after Grey (studbook about 0.9) and Grey 1 percent;
 * later steps await Stacey.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Karachai horse.txt');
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
const wholeSeed = 20264101;
const markingSeed = 20264102;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 11.5746 },
  { names: ['Golden Bay'], percent: 5.7873 },
  { names: ['Mahogany Bay'], percent: 11.5746 },
  { names: ['Blood Bay'], percent: 4.6924 },
  { names: ['Copper Bay'], percent: 3.5193 },
  { names: ['Honey Bay'], percent: 1.9552 },
  { names: ['Wild Bay'], percent: 0.346 },
  { names: ['Red Chestnut'], percent: 4.752 },
  { names: ['Light Chestnut'], percent: 1.6335 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.1185 },
  { names: ['Standard Chestnut'], percent: 4.3065 },
  { names: ['Golden Chestnut'], percent: 1.0395 },
  { names: ['Nonfading Black'], percent: 18.93375 },
  { names: ['Fading Black'], percent: 18.93375 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1388 })),
  { names: ['Dapple Grey'], percent: 0.2222 },
  { names: ['Steel Grey'], percent: 0.1111 },
  { names: ['Rose Grey'], percent: 0.3333 },
  { names: ['White Grey'], percent: 0.1111 },
  { names: ['Fleabitten Grey'], percent: 0.1111 },
  { names: ['Light Dapple Grey'], percent: 0.1111 },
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
    percent: 14.85,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 39.44952,
  },
  { label: 'Seal Brown', names: sealNames, percent: 6.83298 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 37.8675 },
  { label: 'Grey (all stages)', names: greyNames, percent: 1 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 15 },
  { label: 'Chestnut carrier E/e', percent: 42 },
  { label: 'No Chestnut gene E/E', percent: 43 },
  { label: 'Grey carriers', percent: 1 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks).
const faceTargets = [
  { key: 'none', percent: 55 },
  { key: 'star', percent: 19 },
  { key: 'strip', percent: 12 },
  { key: 'blaze', percent: 6 },
  { key: 'snip', percent: 8 },
];
// Per leg: 0.8 unmarked, plus 0.2 x the leg-specific weights (coronet .36, pastern .30, sock .20, stocking .14).
const legTargets = [
  { key: 'none', percent: 80 },
  { key: 'coronet', percent: 7.2 },
  { key: 'pastern', percent: 6 },
  { key: 'sock', percent: 4 },
  { key: 'stocking', percent: 2.8 },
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

describe('Karachai horse coat colors (Equoria-ivd3x)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, dun: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Karachai horse.txt'));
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

  it('reads its own seed file: the parsed breed name is exactly Karachai horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Karachai horse');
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
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.15, 'E/e': 0.42, 'E/E': 0.43 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // Old e/e 0.20: exactly one 5-point step, never to a quoted number (the studbook's 0.9% Chestnut).
    expect(0.2 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 12);
  });

  it('gives the freed points to the Bay family, holds Black near 38 and keeps the 0.8/0.2 seal brown split', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.45,
      'A/a': 0.293,
      'A/A': 0.114,
      'A/At': 0.0576,
      'At/At': 0.0072,
      'At/a': 0.074,
      'A+/A': 0.0012,
      'A+/a': 0.003,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Before Grey: E positive 0.85 x a/a 0.45 = Black 38.25 (old 38.4); Bay family 0.85 x 0.55 = 46.75 (old 41.6).
    const ePositive = 1 - profile.alleleWeights.E_Extension['e/e'];
    expect(weights['a/a'] * ePositive).toBeCloseTo(0.3825, 10);
    expect((1 - weights['a/a']) * ePositive).toBeCloseTo(0.4675, 10);
    expect((1 - weights['a/a']) * ePositive - 0.416).toBeCloseTo(0.0515, 10);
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

  it('takes Grey one step to 1% (Q-DESK-682 B) and keeps every other locus, the shade maps and the derived mean', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.99, 'G/g': 0.01 });
    expect(0.06 - profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.05, 12);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.148,
      standard: 0.296,
      dark: 0.296,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.05, pangare: 0.05, rabicano: 0.04 });
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Grey carriers': genotypeCounts.grey,
    })[label] / wholeRolls;

  it('rolls the Extension and Grey genotypes at their seeded shares (Chestnut e/e 15%, Grey 1%)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([
        label,
        Math.abs(genotypeShare(label) * 100 - percent) < shareTolerance(percent, wholeRolls, familyCap),
      ]).toEqual([label, true]);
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

  it('steps the white markings one move each: face white (none, star) and the per-leg chance (Q-DESK-783 A)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.19, strip: 0.12, blaze: 0.06, snip: 0.08 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.face.none - 0.5).toBeCloseTo(0.05, 12);
    expect(0.24 - profile.markingBias.face.star).toBeCloseTo(0.05, 12);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(0.25 - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 12);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.36,
      pastern: 0.3,
      sock: 0.2,
      stocking: 0.14,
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
        deviationsInTolerance(percent, wholeRolls, familyCap),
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
