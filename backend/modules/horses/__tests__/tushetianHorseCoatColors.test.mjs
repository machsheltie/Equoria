/**
 * Tushetian horse founder colors (Equoria-q0ic2, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (master 5eb4ed77f): E_Extension e/e 0.25, E/e 0.45, E/E 0.30; A_Agouti a/a 0.25, A/a 0.40, A/A 0.16, A/At 0.08,
 * At/At 0.01, At/a 0.10; Grey G/g 0.20, Tobiano TO/to 0.02, Leopard LP/lp 0.05, Pattern PATN1/patn1 0.10. Before Grey that was
 * Chestnut 25, Bay family 56.25 (Seal Brown 8.25 inside it) and Black 18.75 percent. After Grey and the Leopard overlay, enumerated by
 * script through the real namer: Chestnut 19, Bay 36.48, Seal Brown 6.27, Black 14.25, Grey 20, non-grey Appaloosa 4.
 * New ruling: Q-DESK-682 B (move only in the direction the research shows, one 5-point step, never to a quoted number). The Basiladze
 * Georgian genetic-resource survey describes the Tushetian as mostly Bay (85 percent, no denominator), so it sets a direction only:
 * the Bay family is too rare in the game. It rises one step 56.25 -> 61.25 percent before Grey (E positive 0.775 x A positive
 * 0.790323) and Chestnut and Black give it up 2.5 points each: Chestnut 25 -> 22.5 (e/e 0.225, E/e 0.475, E/E 0.30), Black
 * 18.75 -> 16.25 (a/a 0.209677). The other agouti alleles keep the old seal brown split by scaling with 0.790323/0.75: A/a 0.421506,
 * A/A 0.168602, A/At 0.084301, At/At 0.010538, At/a 0.105376, so Seal Brown stays 14.67 percent of the Bay family. Grey, Tobiano,
 * Leopard, Pattern, markings and shade weights are unchanged (Dot gave no ordinary-white count, so no white step under Q-DESK-783 A).
 * New enumerated founder shares after Grey and the Leopard overlay: Chestnut 17.1, Bay 39.7226901, Seal Brown 6.8273346,
 * Black 12.3499753, Grey 20, non-grey Appaloosa 4.
 *
 * Colors by name (the engine names them): Chestnut, Bay, Black and six Seal Brown shades; six Grey stages; the Appaloosa
 * names of the Leopard complex (Snowcap, Fewspot Leopard, Varnish Roan, Blanket, Leopard, three Snowflake and three Frost names),
 * which replace the base coat on a horse with an LP copy (grey stages when it is also Grey). The breed has no Dun (only nd1 and
 * nd2), Cream, Roan or Splash gene, so none of those rolls. Every share is a hard-coded percent, enumerated by script over all
 * E, A, G, D, TO, LP and PATN1 genotypes through the real namer, with the engine's own shade slots (Chestnut 3-4-3, Bay 3-4-3,
 * Black 5-5, Seal Brown 7 equal) and its genotype-hash Grey and Appaloosa names; never read from the seed. Every shade check is
 * capped at 0.15 points, every family check at 0.3, each at 4 sampling deviations or more of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points):
 *   family (shadeBias)          founder share  stream (rolls)                                  tolerance
 *   Chestnut                    17.1%          whole-breed, 4 names (1.3M)                     0.15 (names), 0.3 (family)
 *   Bay                         39.7226901%    whole-breed, 3 names (1.3M)                     0.15 (names), 0.3 (family)
 *   Seal Brown                  6.8273346%     whole-breed, 7 names (1.3M)                     0.15 (names), 0.3 (family)
 *   Black                       12.3499753%    whole-breed, 2 names (1.3M)                     0.15 (names), 0.3 (family)
 *   Fewspot Leopard             1.1420168%     whole-breed (1.3M) and forced LP/lp (1.6M)      0.15 / within-family 0.15
 *   Snowcap                     1.6047152%     same                                            same
 *   Leopard                     0.0248696%     same                                            same
 *   Blanket                     0.0415036%     same                                            same
 *   Varnish Roan                0.8532679%     same                                            same
 *   Light/Moderate/Heavy Snowflake Leopard 0.0125404, 0.0702642, 0.0482124%  same              same
 *   Light/Moderate/Heavy Frost Roan Varnish 0.0465435, 0.1201455, 0.0359209% same              same
 *   (no shadeBias entry) Grey 20% is checked as a family and by its six stage names on the whole-breed stream.
 *   Forced-loci stream: LP/lp on every horse, all other loci at the seed's weights; every Appaloosa and Grey-Appaloosa name is
 *   checked as a share of that stream (all families here are under 5% of founders: Appaloosa is 5%).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 22.5%, E/e 47.5%, E/E 30%, Grey carriers
 *   20%, Leopard carriers 5%, Pattern carriers 10%, Tobiano carriers 2%.
 *   White: the real face and leg generators on 500,000 horses (2,000,000 legs), unchanged by this bead.
 * Seeds: whole-breed 20264801, forced LP 20264802, markings 20264803 (arbitrary, fixed before any run).
 *
 * Seal Brown modifiers: the breed has no Dun, Cream, Pearl, Champagne, Silver, Snowdrop, Sunshine, Mushroom or Roan gene, so
 * every modifier name on the seal brown base (Seal Dun, Seal Brown Roan, Seal Buckskin, Seal Brown Dunskin and the rest) is
 * checked by its own name as never rolling, and a namer test fails when the namer gains a name that is not listed.
 *
 * Documented cost: the survey gives no denominator, so one 5-point step is the most it supports (Q-DESK-682 B); Bay stays
 * well under the survey's 85 percent and later steps await Stacey.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 * Sample size: Blanket is now 44.4% of the forced LP/lp stream, and 0.15 points at 4 sampling deviations needs
 * 1,755,478 rolls for that, so the stream has 1,800,000 (was 1,600,000). No tolerance changed.
 *
 * Two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: a new horse has at most one leopard copy, two are for foals. New contract: a new
 * horse can have two, taken from the share of one copy, so the total of leopard horses stays; only two copies make a
 * Snowcap or a Fewspot Leopard. This replaces any line above that says otherwise.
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
import { namesWithLeopards } from './twoCopiesSold.mjs';
import { leopardGroup, namesByLpCopies } from './leopardSpellings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Tushetian horse.txt');
const tolerance = 0.003;
const wholeRolls = 1300000;
const lpRolls = 1800000;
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
const appaloosaNames = [
  'Snowcap',
  'Fewspot Leopard',
  'Varnish Roan',
  'Moderate Frost Roan Varnish',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Blanket',
  'Heavy Frost Roan Varnish',
  'Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Light Snowflake Leopard',
];
const wholeSeed = 20264801;
const lpSeed = 20264802;
const markingSeed = 20264803;
// Percent of the whole breed, hard-coded (see the header for how they were enumerated).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 19.29384 },
  { names: ['Golden Bay'], percent: 3.54377 },
  { names: ['Mahogany Bay'], percent: 6.30003 },
  { names: ['Blood Bay'], percent: 4.72502 },
  { names: ['Copper Bay'], percent: 3.54377 },
  { names: ['Honey Bay'], percent: 1.96876 },
  { names: ['Wild Bay'], percent: 0.34751 },
  { names: ['Red Chestnut'], percent: 5.472 },
  { names: ['Light Chestnut'], percent: 1.881 },
  { names: ['Dark Chestnut'], percent: 1.7955 },
  { names: ['Liver Chestnut'], percent: 1.7955 },
  { names: ['Standard Chestnut'], percent: 4.959 },
  { names: ['Golden Chestnut'], percent: 1.197 },
  { names: ['Nonfading Black'], percent: 6.17499 },
  { names: ['Fading Black'], percent: 6.17499 },
  ...sealNames.map(name => ({ names: [name], percent: 1.13789 })),
  { names: ['Dapple Grey'], percent: 4.44444 },
  { names: ['Steel Grey'], percent: 2.22222 },
  { names: ['Rose Grey'], percent: 6.66667 },
  { names: ['White Grey'], percent: 2.22222 },
  { names: ['Fleabitten Grey'], percent: 2.22222 },
  { names: ['Light Dapple Grey'], percent: 2.22222 },
  { names: ['Blanket'], percent: 2.1756 },
  { names: ['Varnish Roan'], percent: 0.64 },
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.49 },
  { names: ['Leopard'], percent: 0.343 },
  { names: ['Near Leopard'], percent: 0.1225 },
  { names: ['Peacock Leopard'], percent: 0.0245 },
  { names: ['Light Snowflake Leopard'], percent: 0.10667 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.10667 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.10667 },
  { names: ['Light Frost Roan Varnish'], percent: 0.10667 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.10667 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.10667 },
  // the looks of two leopard copies
  { names: ['Snowcap'], percent: 0.0444 },
  { names: ['Fewspot Leopard'], percent: 0.01 },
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
    percent: 17.1,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 39.72269,
  },
  { label: 'Seal Brown', names: sealNames, percent: 6.82733 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 12.34998 },
  { label: 'Grey (all stages)', names: greyNames, percent: 20 },
  { label: 'Appaloosa names (not grey)', names: appaloosaNames, percent: 4 },
];
// Forced LP/lp stream: percent of that stream, hard-coded from the same enumeration.
const lpTargets = [
  { name: 'Blanket', percent: 44.4 },
  { name: 'Varnish Roan', percent: 12.8 },
  { name: 'Leopard', percent: 7 },
  { name: 'Near Leopard', percent: 2.5 },
  { name: 'Peacock Leopard', percent: 0.5 },
  { name: 'Light Snowflake Leopard', percent: 2.13333 },
  { name: 'Moderate Snowflake Leopard', percent: 2.13333 },
  { name: 'Heavy Snowflake Leopard', percent: 2.13333 },
  { name: 'Light Frost Roan Varnish', percent: 2.13333 },
  { name: 'Moderate Frost Roan Varnish', percent: 2.13333 },
  { name: 'Heavy Frost Roan Varnish', percent: 2.13333 },
  { name: 'Rose Grey', percent: 6.66667 },
  { name: 'Dapple Grey', percent: 4.44444 },
  { name: 'Steel Grey', percent: 2.22222 },
  { name: 'White Grey', percent: 2.22222 },
  { name: 'Fleabitten Grey', percent: 2.22222 },
  { name: 'Light Dapple Grey', percent: 2.22222 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 22.5 },
  { label: 'Chestnut carrier E/e', percent: 47.5 },
  { label: 'No Chestnut gene E/E', percent: 30 },
  { label: 'Grey carriers', percent: 20 },
  { label: 'Leopard carriers', percent: 5 },
  { label: 'Pattern carriers', percent: 10 },
  { label: 'Tobiano carriers', percent: 2 },
];
// Face and leg white on a stream of its own (percent of horses, or of legs for the leg checks); unchanged by this bead.
const faceTargets = [
  { key: 'none', percent: 35 },
  { key: 'star', percent: 24 },
  { key: 'strip', percent: 16 },
  { key: 'blaze', percent: 13 },
  { key: 'snip', percent: 12 },
];
// Per leg: 0.65 unmarked, plus 0.35 x the leg-specific weights (coronet .28, pastern .27, sock .25, stocking .20).
const legTargets = [
  { key: 'none', percent: 65 },
  { key: 'coronet', percent: 9.8 },
  { key: 'pastern', percent: 9.45 },
  { key: 'sock', percent: 8.75 },
  { key: 'stocking', percent: 7 },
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
const allowedFlags = new Set(['hasTobiano', 'isAppaloosa']);
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Tushetian horse coat colors (Equoria-q0ic2)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, lp: 0, patn1: 0, tobiano: 0, dun: 0, roan: 0 };
  const flagCounts = new Map();
  const shadeCounts = new Map();
  const lpCounts = new Map();
  const faceCounts = new Map();
  const legCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Tushetian horse.txt'));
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
      if (genotype.LP_LeopardComplex.includes('LP')) {
        genotypeCounts.lp++;
      }
      if (genotype.PATN1_Pattern1.includes('PATN1')) {
        genotypeCounts.patn1++;
      }
      if (genotype.TO_Tobiano.includes('TO')) {
        genotypeCounts.tobiano++;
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
          flagCounts.set(flag, (flagCounts.get(flag) ?? 0) + 1);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: every horse carries one Leopard copy (LP/lp), every other locus rolls at the seed's own weights. Every
    // Appaloosa family is under 5% of founders, so its names are checked as shares of this stream.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.LP_LeopardComplex = { 'LP/lp': 1 };
    const lpRng = seededRng(lpSeed);
    for (let i = 0; i < lpRolls; i++) {
      const genotype = generateGenotype(forced, lpRng);
      const phenotype = calculateBreedPhenotype(genotype, forced, lpRng);
      lpCounts.set(phenotype.colorName, (lpCounts.get(phenotype.colorName) ?? 0) + 1);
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
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Tushetian horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Tushetian horse');
    expect(offList).toBe(0);
  });

  it('rolls no Dun, no Roan and only the Tobiano and Appaloosa patterns (nd1 and nd2 are not Dun)', () => {
    expect([...shadeCounts.keys()].filter(name => name.includes('Dun') || name.includes('Roan Dun'))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect(genotypeCounts.roan).toBe(0);
    expect([...flagCounts.keys()].filter(flag => !allowedFlags.has(flag))).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
  });

  it('takes 2.5 points off the Chestnut pair (Q-DESK-682 B) and keeps the Extension weights summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.225, 'E/e': 0.475, 'E/E': 0.3 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // Old e/e 0.25: Chestnut gives up 2.5 points, half of the one 5-point step.
    expect(0.25 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.025, 12);
  });

  it('takes the Bay family 56.25 -> 61.25 percent before Grey (one 5-point step), Black 18.75 -> 16.25, and keeps the seal brown split', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.209677,
      'A/a': 0.417306,
      'A/A': 0.166902,
      'A/At': 0.084301,
      'At/At': 0.010538,
      'At/a': 0.105376,
      'A+/A': 0.0017,
      'A+/a': 0.0042,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    const ePositive = 1 - profile.alleleWeights.E_Extension['e/e'];
    // Bay family: E positive 0.775 x A positive 0.790323 = 61.25 percent (old 56.25); Black 0.775 x 0.209677 = 16.25 (old 18.75).
    expect((1 - weights['a/a']) * ePositive).toBeCloseTo(0.6125, 5);
    expect((1 - weights['a/a']) * ePositive - 0.5625).toBeCloseTo(0.05, 5);
    expect(weights['a/a'] * ePositive).toBeCloseTo(0.1625, 5);
    expect(0.1875 - weights['a/a'] * ePositive).toBeCloseTo(0.025, 5);
    expect(profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.225, 12);
    // Seal brown stays 0.11 / 0.75 of the Bay family (At/a and At/At show Seal Brown; A/At is plain Bay).
    expect((weights['At/a'] + weights['At/At']) / (1 - weights['a/a'])).toBeCloseTo(0.11 / 0.75, 5);
    // Old agouti proportions kept: A/a 0.40 : A/A 0.16 : A/At 0.08 : At/At 0.01 : At/a 0.10.
    const scale = (1 - weights['a/a']) / 0.75;
    // A Wild Bay pair (A+) counts with the plain pair it came from.
    expect((weights['A/a'] + weights['A+/a']) / scale).toBeCloseTo(0.4, 4);
    expect((weights['A/A'] + weights['A+/A']) / scale).toBeCloseTo(0.16, 4);
    expect(weights['A/At'] / scale).toBeCloseTo(0.08, 4);
    expect(weights['At/At'] / scale).toBeCloseTo(0.01, 4);
    expect(weights['At/a'] / scale).toBeCloseTo(0.1, 4);
  });

  it('keeps Grey, Tobiano, Leopard, Pattern and every other locus, the shade weight maps and the derived mean as the seed states them', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8, 'G/g': 0.2 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.98, 'TO/to': 0.02 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.95, 'LP/lp': 0.049, 'LP/LP': 0.001 });
    expect(profile.alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.9, 'PATN1/patn1': 0.1 });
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
    expect(profile.shadeBias['Fewspot Leopard']).toEqual({ porcelain: 0.6, frosted: 0.4 });
    expect(profile.shadeBias.Snowcap).toEqual({ cream: 0.4, porcelain: 0.4, ivory: 0.2 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.06, pangare: 0.08, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 541, status: 'derived' });
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Grey carriers': genotypeCounts.grey,
      'Leopard carriers': genotypeCounts.lp,
      'Pattern carriers': genotypeCounts.patn1,
      'Tobiano carriers': genotypeCounts.tobiano,
    })[label] / wholeRolls;

  it('rolls the Extension, Grey, Leopard, Pattern and Tobiano genotypes at their seeded shares (Chestnut e/e 22.5%)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('shows the Appaloosa flag on 5% of horses and the Tobiano flag on 2%', () => {
    expect(Math.abs((flagCounts.get('isAppaloosa') ?? 0) / wholeRolls - 0.05)).toBeLessThan(tolerance);
    expect(Math.abs((flagCounts.get('hasTobiano') ?? 0) / wholeRolls - 0.02)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Appaloosa)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls every Appaloosa and Grey-Appaloosa name within 0.15 points of its share of the forced LP/lp stream', () => {
    expect([...lpCounts.keys()].filter(name => !lpTargets.some(target => target.name === name))).toEqual([]);
    // Together they still have the whole share Leopard had (Q-DESK-1284 A).
    const together = leopardGroup.reduce((sum, name) => sum + (lpCounts.get(name) ?? 0), 0);
    expect(Math.abs((together / lpRolls) * 100 - 10)).toBeLessThan(shareTolerance(10, lpRolls, shadeCap));
    for (const { name, percent } of lpTargets) {
      const share = ((lpCounts.get(name) ?? 0) / lpRolls) * 100;
      expect([name, Math.abs(share - percent) < shareTolerance(percent, lpRolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('holds the white markings as before: face and per-leg shares of the real generators', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.28,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.2,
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
      ...lpTargets.map(({ name, percent }) => [`LP stream ${name}`, deviationsInTolerance(percent, lpRolls, shadeCap)]),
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

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
