/**
 * Iomud founder colors (Equoria-w8kq6, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (master 4cfe16e0c): E_Extension e/e 0.30, E/e 0.42, E/E 0.28; A_Agouti a/a 0.30, A/a 0.336, A/A 0.1792, A/At
 * 0.0896, At/At 0.0112, At/a 0.084; Grey G/g 0.30, G/G 0.08 (38 percent Grey). Before Grey that was Chestnut 30, Bay-family 49
 * and Black 21 percent (after Grey: Chestnut 18.6, Bay 26.248, Seal Brown 4.132, Black 13.02).
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number). FAO's former Soviet Iomud account (https://www.fao.org/4/ah759e/AH759E13.htm) gives Grey or Chestnut, only rarely
 * Golden Chestnut or Black, and does not list Bay, so Chestnut is too rare and the Bay family too common. Chestnut e/e 0.30 ->
 * 0.35 (E/e 0.39, E/E 0.26, which keeps the old 0.42:0.28 ratio), and the Bay family 49 -> 44 percent before Grey (E positive
 * 0.65 x the non-black agouti share 0.676923). Black stays 21 percent before Grey (E positive 0.65 x a/a 0.323077 = 0.21), because
 * Dot's note says not to remove the real Bay and Black. The other agouti alleles keep the seal brown split of Q-DESK-672 (A/A
 * 0.64p, A/At 0.32p, At/At 0.04p of the A/A mass p = 0.270769; A/a 0.8q, At/a 0.2q of the A/a mass q = 0.406154): A/a 0.324923,
 * A/A 0.173292, A/At 0.086646, At/At 0.010831, At/a 0.081231. Because the E-positive share shrank, Seal Brown falls with the Bay
 * family (4.132 -> 3.710 percent of founders), a side effect of keeping the split. Grey stays at 38 percent, markings and shade
 * weights are unchanged; Golden Chestnut is not a Cream gene (Dot), and marking and exotic pattern rates stay unverified.
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black, six Seal Brown shades and six Grey stages. The breed has no
 * Dun (only nd1 and nd2), Cream, Roan or pattern gene, so none of those rolls. Every share is a hard-coded percent of the whole
 * breed, enumerated by script over all E, A, G and D genotypes through the real namer (Chestnut 21.7, Bay 23.5699, Black 13.02,
 * Seal Brown 3.7101, Grey 38), with the engine's own shade slots (Chestnut 3-4-3, Bay 3-4-3, Black 5-5, Seal Brown 7 equal) and
 * its genotype-hash Grey stages; never read from the seed. Every shade check is capped at 0.15 points, every family check at
 * 0.3, each at 4 sampling deviations or more of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance
 *   Chestnut            21.7%          whole-breed shade, 3 shades (1.3M)      0.15 (shades), 0.3 (family)
 *   Bay                 23.5699%       whole-breed shade, 3 shades (1.3M)      0.15
 *   Black               13.02%         whole-breed shade, 2 shades (1.3M)      0.15
 *   Seal Brown          3.7101%        forced-loci within-family, 7 names (1M) 0.15 of the family's own share
 *   (no shadeBias entry) Grey 38% is checked as a family and by its six stage names on the whole-breed stream.
 *   Seal Brown is under 5% of founders, so it gets a forced-loci stream (E/e and E/E at 0.39:0.26, At/a and At/At at
 *   0.081231:0.010831, g/g) checked within the family; every seal brown modifier the namer can name is checked by its own
 *   name, and none rolls (no Dun, Cream, Pearl, Champagne, Silver or Roan gene).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 35%, E/e 39%, E/E 26%, Grey carriers 38%.
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), unchanged by this bead.
 * Seeds: whole-breed 20263201, markings 20263202, forced seal brown 20263203 (arbitrary, fixed before any run).
 *
 * Documented cost: the FAO account is a breed-level description; one 5-point step per color is the most it supports
 * (Q-DESK-682 B), so visible Chestnut is 21.7 percent after Grey; later steps await Stacey.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Iomud.txt');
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
const wholeSeed = 20263201;
const markingSeed = 20263202;
const sealSeed = 20263203;
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 11.4509 },
  { names: ['Golden Bay'], percent: 2.1032 },
  { names: ['Mahogany Bay'], percent: 3.7391 },
  { names: ['Blood Bay'], percent: 2.8043 },
  { names: ['Copper Bay'], percent: 2.1032 },
  { names: ['Honey Bay'], percent: 1.1685 },
  { names: ['Wild Bay'], percent: 0.2008 },
  { names: ['Red Chestnut'], percent: 6.944 },
  { names: ['Light Chestnut'], percent: 2.387 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.557 },
  { names: ['Standard Chestnut'], percent: 6.293 },
  { names: ['Golden Chestnut'], percent: 1.519 },
  { names: ['Nonfading Black'], percent: 6.510002 },
  { names: ['Fading Black'], percent: 6.510002 },
  ...sealNames.map(name => ({ names: [name], percent: 0.6183 })),
  { names: ['Dapple Grey'], percent: 8.4444 },
  { names: ['Steel Grey'], percent: 4.2222 },
  { names: ['Rose Grey'], percent: 12.6667 },
  { names: ['White Grey'], percent: 4.2222 },
  { names: ['Fleabitten Grey'], percent: 4.2222 },
  { names: ['Light Dapple Grey'], percent: 4.2222 },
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
    percent: 21.7,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 23.5699,
  },
  { label: 'Seal Brown', names: sealNames, percent: 3.7101 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 13.02 },
  { label: 'Grey (all stages)', names: greyNames, percent: 38 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 35 },
  { label: 'Chestnut carrier E/e', percent: 39 },
  { label: 'No Chestnut gene E/E', percent: 26 },
  { label: 'Grey carriers', percent: 38 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks); unchanged by this bead.
const faceTargets = [
  { key: 'none', percent: 40 },
  { key: 'star', percent: 24 },
  { key: 'strip', percent: 14 },
  { key: 'blaze', percent: 10 },
  { key: 'snip', percent: 12 },
];
// Per leg: 0.65 unmarked, plus 0.35 x the leg-specific weights (coronet .30, pastern .28, sock .24, stocking .18).
const legTargets = [
  { key: 'none', percent: 65 },
  { key: 'coronet', percent: 10.5 },
  { key: 'pastern', percent: 9.8 },
  { key: 'sock', percent: 8.4 },
  { key: 'stocking', percent: 6.3 },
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

describe('Iomud coat colors (Equoria-w8kq6)', () => {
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
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Iomud.txt'));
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
    forced.alleleWeights.E_Extension = { 'E/e': 0.39, 'E/E': 0.26 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.081231, 'At/At': 0.010831 };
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

  it('reads its own seed file: the parsed breed name is exactly Iomud, and only listed genotypes roll', () => {
    expect(breedName).toBe('Iomud');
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

  it('takes one 5-point step onto the recessive Chestnut pair (Q-DESK-682 B) and keeps the Extension weights summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.39, 'E/E': 0.26 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // Old e/e 0.30: exactly one 5-point step, never to a quoted number.
    expect(profile.alleleWeights.E_Extension['e/e'] - 0.3).toBeCloseTo(0.05, 12);
  });

  it('takes the Bay family 49 -> 44 percent before Grey, holds Black at 21 and keeps the 0.8/0.2 seal brown split', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.323077,
      'A/a': 0.321723,
      'A/A': 0.171592,
      'A/At': 0.086646,
      'At/At': 0.010831,
      'At/a': 0.081231,
      'A+/A': 0.0017,
      'A+/a': 0.0032,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Before Grey: E positive 0.65 x a/a 0.323077 = Black 21 percent (unchanged); Bay family 0.65 x 0.676923 = 44 (old 49).
    const ePositive = 1 - profile.alleleWeights.E_Extension['e/e'];
    expect(weights['a/a'] * ePositive).toBeCloseTo(0.21, 5);
    expect((1 - weights['a/a']) * ePositive).toBeCloseTo(0.44, 5);
    expect(0.49 - (1 - weights['a/a']) * ePositive).toBeCloseTo(0.05, 5);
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

  it('keeps Grey at 38% and every other locus, the shade weight maps and the derived mean as the seed states them', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.62, 'G/g': 0.3, 'G/G': 0.08 });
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
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.08, pangare: 0.08, rabicano: 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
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

  it('rolls the Extension and Grey genotypes at their seeded shares (Chestnut e/e 35%, Grey 38%)', () => {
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
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.14, blaze: 0.1, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.3,
      pastern: 0.28,
      sock: 0.24,
      stocking: 0.18,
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
