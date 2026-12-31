/**
 * Bosnian Mountain Horse founder colors (Equoria-6q7fq fix rounds 1 and 2, Q-DESK-692 A and Q-DESK-682 B). Targets are game
 * estimates, never shown to players.
 *
 * Old contract (master after the first audit pass): E_Extension e/e 0.20, E/e 0.45, E/E 0.35; true Dun D/nd1 0.02 and D/nd2
 * 0.13 (the paper's quoted figures pasted in, about 15% of founders); face none 0.50, star 0.22, strip 0.14, blaze 0.06,
 * snip 0.08; per-leg white 0.28 with coronet 0.36, pastern 0.30, sock 0.20, stocking 0.14. Before the audit: no D/nd2 and
 * D/nd1 0.03.
 * New ruling: Q-DESK-692 A (owner, strict international program): fewer Chestnuts, face white only a small star or strip,
 * leg white rare. Chestnut e/e 0.20 -> 0.15, E/e 0.45 -> 0.48, E/E 0.35 -> 0.37; face none 0.58, star 0.26, strip 0.16 (blaze
 * and snip gone); per-leg white 0.15 with coronet 0.55 and pastern 0.45 only (sock and stocking gone). Q-DESK-682 B: true
 * Dun moves one small step toward the research and never to a quoted number: D/nd2 0.03 added, D/nd1 eased 0.03 -> 0.02
 * (so 5% of founders carry true Dun on the two documented pairing routes, no two-copy Dun), the non-dun pairs share the
 * remaining 0.95 (nd1/nd1 0.098, nd1/nd2 0.147, nd2/nd2 0.705). Grey stays removed (both breed standards contradict it).
 * Fix round 2 (Q-DESK-682 B, the dark-base direction in Dot's audit): A_Agouti a/a 0.30 -> 0.35, one 5-point step; the other
 * agouti alleles give up the 5 points in proportion (A/a 0.36 -> 0.3342, A/A 0.16 -> 0.1486, A/At 0.08 -> 0.0743, At/At 0.01
 * -> 0.0093, At/a 0.09 -> 0.0836). Dot's 60% is a genotype count of two recessive Black alleles, not a Black share, so no
 * quoted number is used. Bay was then 55.71% of non-Chestnut non-Dun founders, Black 35%, Seal Brown 9.29%.
 *
 * Equoria-6rvlc (owner rulings Q-DESK-692 A, 682 B and 760, which authorise changing this test). Old contract: e/e 0.15,
 * E/e 0.48, E/E 0.37; a/a 0.35 and the other agouti pairs in proportion; rabicano 0.05; derived mean 544. New contract:
 * a second small step for each, e/e 0.1, E/e 0.5082, E/E 0.3918 and a/a 0.386, so plain Chestnut goes 14.25 -> 9.5 and
 * Black 28.2625 -> 33.003 while the bay family and true Dun stay; rabicano 0; derived mean 545.
 *
 * Equoria-2b6fq (Q-DESK-692 A and 682 B, which authorise changing this test). Old contract: e/e 0.1, E/e 0.5082, E/E
 * 0.3918; a/a 0.386; derived mean 545. New contract: e/e 0.05, E/e 0.5364, E/E 0.4136 and a/a 0.4, so plain Chestnut goes
 * 9.5 -> 4.75 and stays possible (rare, not absent), Black 33.003 -> 36.1, both bays 52.497 -> 54.15; Dun stays; mean 546.
 *
 * Equoria-wwrai (Q-DESK-682 B, which authorises changing this test; the half size is the orchestrator's decision of
 * 2026-12-23). Old contract: D/nd1 0.02, D/nd2 0.03, so true Dun 5%. New contract: D/nd1 0.03, D/nd2 0.045, so true Dun
 * 7.5%, and the non-dun pairs give that up in their old relative odds (0.0954, 0.1431, 0.6865). Extension and Agouti stay.
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black and six Seal Brown shades, Bay Dun, Grulla, Red Dun and
 * Seal Dun. Every share below is a hard-coded percent of the whole breed (or of the family on a forced stream), enumerated
 * over all E, A and D genotypes through the real namer (Chestnut 4.625, Bay 45.1941, Black 35.15, Seal Brown 7.5309, Bay
 * Dun 3.6644, Grulla 2.85, Seal Dun 0.6106, Red Dun 0.375), with the shade weights the seed states (Seal Brown six equal); never read from the seed. Every shade check is capped at 0.15 points,
 * every family check at 0.3, each at 4.2 sampling deviations of its own share (Standard Bay, at its cap: 4.04).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points; measured
 * for Equoria-wwrai). Five other seed sets (every seed + 11000 ... 55000) were run by script and none failed: on the whole
 * stream the largest deviation used 55 percent of its tolerance. The forced streams did not change (worst 69 percent, a
 * Bay Dun shade, 0.101 points).
 *   family (shadeBias)  founder share stream (rolls)                       tolerance      sd multiple  worst, 5 seeds
 *   Chestnut            4.625%        whole-breed shades (1.245M)          0.0214-0.0455  4.20         0.0226
 *   Bay                 45.1941%      whole-breed shades (1.245M)          0.0236-0.1500  4.04-4.20    0.0353
 *   Seal Brown          7.5309%       whole-breed, 6 names (1.245M)        0.0419         4.20         0.0230
 *   Black               35.15%        whole-breed, 2 shades (1.245M)       0.1433         4.20         0.0485
 *   Grulla              2.85%         whole-breed name (1.245M)            0.0626         4.20         0.0082
 *                                     forced loci, within family (2.0M)    0.1188         4.20
 *   Red Dun             0.375%        whole-breed name (1.245M)            0.0230         4.20         0.0049
 *                                     forced loci, within family (2.0M)    0.1361-0.1455  4.20
 *   Bay Dun             3.6644%       whole-breed name (1.245M)            0.0707         4.20         0.0147
 *                                     whole-breed, 3 shades (1.245M)       0.0392-0.0452  4.20         0.0231
 *                                     forced loci, within family (2.0M)    0.1361-0.1455  4.20
 *   Seal Dun            0.6106%       whole-breed name (1.245M)            0.0293         4.20         0.0054
 *   Families under 5% of founders
 *   (Bay Dun, Grulla, Red Dun) get a forced-loci within-family stream; the engine's own shade is proved equal to the direct
 *   roll by a lockstep of 30,000 real horses per family (zero mismatches).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 5%, E/e 53.64%, E/E 41.36%, true Dun carriers
 *   7.5% (D/nd1 3%, D/nd2 4.5%). Grey and Roan carriers never roll. White: the real face and leg generators on 500,000 horses
 *   (2,000,000 legs): face none 58, star 26, strip 16, blaze and snip never; per leg coronet 8.25, pastern 6.75, sock and
 *   stocking never (tolerance 4.2 sampling deviations, cap 0.3 points).
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Dun rolls at its share, the other 32 never roll (no gene for them).
 * Runtime: about 91 s for this file (90.5 s with the integration file, measured); beforeAll limit 300 s.
 * Seeds: whole-breed 20261401, forced 20261402-20261404, markings 20261406 (arbitrary, fixed before any run; none was
 * chosen to pass).
 *
 * Documented cost: the real breed's color frequencies are unpublished; small steps are the most the evidence supports
 * (Q-DESK-682 B), so true Dun is 7.5% and visible Chestnut 5%; later steps await Stacey.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bosnian Mountain Horse.txt');
const tolerance = 0.003;
const wholeRolls = 1245000;
const forcedRolls = 2000000;
const markingRolls = 500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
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
const wholeSeed = 20261401;
const markingSeed = 20261406;
// Families under 5% of founders, each on its own forced-loci stream (shade share within the family, in percent).
const forcedStreams = [
  {
    family: 'Bay Dun',
    seed: 20261402,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Grulla',
    seed: 20261403,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261404,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    shares: { light: 40, standard: 30, dark: 30 },
  },
];
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 21.9513 },
  { names: ['Golden Bay'], percent: 4.0319 },
  { names: ['Mahogany Bay'], percent: 7.1678 },
  { names: ['Blood Bay'], percent: 5.3758 },
  { names: ['Copper Bay'], percent: 4.0319 },
  { names: ['Honey Bay'], percent: 2.24 },
  { names: ['Wild Bay'], percent: 0.3954 },
  { names: ['Red Chestnut'], percent: 1.48 },
  { names: ['Light Chestnut'], percent: 0.5088 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.9713 },
  { names: ['Standard Chestnut'], percent: 1.3413 },
  { names: ['Golden Chestnut'], percent: 0.3238 },
  { names: ['Nonfading Black'], percent: 17.575 },
  { names: ['Fading Black'], percent: 17.575 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2551 })),
  { names: ['Bay Dun'], percent: 3.6644 },
  { names: ['Grulla'], percent: 2.85 },
  { names: ['Red Dun'], percent: 0.375 },
  { names: ['Seal Dun'], percent: 0.6106 },
];
// Bay Dun's own three shades on the whole-breed stream (0.3 / 0.4 / 0.3 of 3.6644).
const bayDunShades = [
  { shade: 'light', percent: 1.0993 },
  { shade: 'standard', percent: 1.4658 },
  { shade: 'dark', percent: 1.0993 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 4.625,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 45.1941,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.5309 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 35.15 },
  { label: 'True Dun (all names)', names: ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'], percent: 7.5 },
  {
    label: 'Visible Chestnut (plain and Red Dun)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
      'Red Dun',
    ],
    percent: 5,
  },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 5 },
  { label: 'Chestnut carrier E/e', percent: 53.64 },
  { label: 'No Chestnut gene E/E', percent: 41.36 },
  { label: 'Dun carriers', percent: 7.5 },
  { label: 'D/nd1', percent: 3 },
  { label: 'D/nd2', percent: 4.5 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks).
const faceTargets = [
  { key: 'none', percent: 58 },
  { key: 'star', percent: 26 },
  { key: 'strip', percent: 16 },
];
const legTargets = [
  { key: 'coronet', percent: 8.25 },
  { key: 'pastern', percent: 6.75 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the one the
// breed's Dun gene rolls (Seal Dun), and all the rest, which it has no gene for. The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Dun'];
const absentSealModifierNames = [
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

describe('Bosnian Mountain Horse coat colors (Equoria-6q7fq)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, dun: 0, 'D/nd1': 0, 'D/nd2': 0, grey: 0, roan: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const bayDunShadeCounts = new Map();
  const forced = new Map();
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(
      readFileSync(breedFile, 'utf8'),
      'Bosnian Mountain Horse.txt',
    ));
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
        genotypeCounts[genotype.D_Dun]++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Bay Dun') {
        bayDunShadeCounts.set(phenotype.shade, (bayDunShadeCounts.get(phenotype.shade) ?? 0) + 1);
      }
    }
    for (const { family, seed, loci } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal shades prove the direct stream is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(family, profile.shadeBias, 0, twinRng);
        colorNames.add(phenotype.colorName);
        if (phenotype.shade !== shade) {
          mismatches++;
        }
      }
      forced.set(family, { colorNames: [...colorNames], tallies, mismatches });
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

  it('reads its own seed file: the parsed breed name is exactly Bosnian Mountain Horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Bosnian Mountain Horse');
    expect(offList).toBe(0);
  });

  it('rolls no Grey, no Roan and no pattern at all (both breed standards contradict Grey; the breed has no other gene)', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Grey') || name.includes('Roan'))).toEqual([]);
    expect(genotypeCounts.grey).toBe(0);
    expect(genotypeCounts.roan).toBe(0);
    expect([...flags]).toEqual([]);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });

  it('takes a third 5-point step off the recessive Chestnut pair (Q-DESK-692 A) and keeps the Extension weights summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.5364, 'E/E': 0.4136 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(0.1 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 12);
  });

  it('moves true Dun a further half step on both documented pairing routes (Q-DESK-682 B), never a quoted number', () => {
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    const weights = profile.alleleWeights.D_Dun;
    expect(weights['D/nd1']).toBeCloseTo(0.03, 4);
    expect(weights['D/nd2']).toBeCloseTo(0.045, 4);
    expect(weights['nd1/nd1']).toBeCloseTo(0.0954, 4);
    expect(weights['nd1/nd2']).toBeCloseTo(0.1431, 4);
    expect(weights['nd2/nd2']).toBeCloseTo(0.6865, 4);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Old contract before the audit: D/nd1 0.03 and no D/nd2. The audit's first pass pasted the paper's 13% and 2%.
    // Equoria-wwrai: true Dun 0.05 -> 0.075, half a 5-point step, and the pasted 13% / 15% figures are still not used.
    expect(weights['D/nd1'] + weights['D/nd2'] - 0.05).toBeCloseTo(0.025, 12);
    expect(weights['D/nd2']).not.toBeCloseTo(0.13, 2);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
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
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      ['Bay', 'Bay Dun', 'Black', 'Chestnut', 'Grulla', 'Red Dun', 'Seal Brown', 'Seal Dun'].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Dun carriers': genotypeCounts.dun,
      'D/nd1': genotypeCounts['D/nd1'],
      'D/nd2': genotypeCounts['D/nd2'],
    })[label] / wholeRolls;

  it('rolls the Extension and Dun genotypes at their seeded shares (Chestnut e/e 5%, true Dun 7.5%)', () => {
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

  it("rolls Bay Dun's three shades within tolerance of the family's slot split", () => {
    for (const { shade, percent } of bayDunShades) {
      const share = ((bayDunShadeCounts.get(shade) ?? 0) / wholeRolls) * 100;
      expect([shade, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, shadeCap)]).toEqual([shade, true]);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, true Dun, visible Chestnut)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points on a forced-loci stream',
    (family, stream) => {
      const result = forced.get(family);
      expect(result.colorNames).toEqual([family]);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(stream.shares).sort());
      for (const [key, percent] of Object.entries(stream.shares)) {
        const share = ((result.tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
      }
    },
  );

  it('holds the white markings at the owner ruling (Q-DESK-692 A): face none, star or strip only, leg white coronet or pastern only', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.58, star: 0.26, strip: 0.16 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({ coronet: 0.55, pastern: 0.45 });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    // Old: face none 0.50, star 0.22, strip 0.14, blaze 0.06, snip 0.08; per-leg 0.28; coronet 0.36, pastern 0.30,
    // sock 0.20, stocking 0.14. Blaze and snip and sock and stocking are gone, none gains 8 points.
    expect(0.58 - 0.5).toBeCloseTo(0.08, 12);
  });

  it('rolls the real face and leg generators at the seeded shares and never a blaze, snip, sock or stocking', () => {
    for (const { key, percent } of faceTargets) {
      const share = ((faceCounts.get(key) ?? 0) / markingRolls) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls, familyCap)]).toEqual([key, true]);
    }
    expect([...faceCounts.keys()].sort()).toEqual(['none', 'star', 'strip']);
    for (const { key, percent } of legTargets) {
      const share = ((legCounts.get(key) ?? 0) / (markingRolls * 4)) * 100;
      expect([key, Math.abs(share - percent) < shareTolerance(percent, markingRolls * 4, familyCap)]).toEqual([
        key,
        true,
      ]);
    }
    expect([...legCounts.keys()].sort()).toEqual(['coronet', 'none', 'pastern']);
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...bayDunShades.map(({ shade, percent }) => [shade, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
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
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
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
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('rolls the seal brown modifier it does have by its own name, Seal Dun', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Dun']);
    near(['Seal Dun'], 0.6106, shadeCap);
  });

  it('moves Agouti a third step (a/a 0.386 -> 0.4) and the derived mean with it (545 -> 546), keeps rabicano out, and leaves Cream and the other modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4,
      'A/a': 0.3054,
      'A/A': 0.1358,
      'A/At': 0.0686,
      'At/At': 0.0086,
      'At/a': 0.0771,
      'A+/A': 0.0014,
      'A+/a': 0.0031,
    });
    // The third Q-DESK-682 B step (old a/a 0.386): 1.4 points to a/a, the weights still summing to 1.
    expect(profile.alleleWeights.A_Agouti['a/a'] - 0.386).toBeCloseTo(0.014, 12);
    expect(Object.values(profile.alleleWeights.A_Agouti).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.1, pangare: 0.12, rabicano: 0 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 546, status: 'derived' });
  });
});
// throwaway: run by name for Equoria-lvdh1
