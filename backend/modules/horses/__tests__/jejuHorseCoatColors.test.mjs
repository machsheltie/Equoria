/**
 * Jeju horse founder colors (Equoria-3edyc, Q-DESK-682 B, Q-DESK-681 A). Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed on master): Grey carriers 12% (G/g 0.12, no G/G), Tobiano carriers 5% (TO/to 0.05, no TO/TO).
 * New ruling (Q-DESK-682 B): Dot's audit (Kim et al. 2015, 1,462 native horses managed in Jeju Province; the 2012 Wolla
 * study of selected patched animals) shows Grey and Tobiano well below the native cohort and the rare two-copy founders
 * (0.2% Grey, 0.1% Tobiano) missing. Each family takes one 5-point step toward the evidence, never to a quoted number:
 * Grey 12% -> 17% (g/g 0.83, G/g 0.165, G/G 0.005) and Tobiano 5% -> 10% (to/to 0.90, TO/to 0.095, TO/TO 0.005). The
 * two-copy shares are the very rare founder roll of Q-DESK-681 A, about 1 in 200 (the gene is known). The 142/376
 * Wolla count is not used as prevalence, Jeju-Thoroughbred racing crosses are not counted as the native breed, and the
 * Dun (true dun 10%), Roan (7%), Cream (5%), Chestnut, Agouti, marking and modifier rates do not move: the assays do not
 * validate them either way. Existing horses keep their coats; a two-copy Grey foal is Grey, a two-copy Tobiano foal
 * carries Tobiano, and breeding keeps any listed genotype.
 *
 * Colors by name (the engine names them; Grey hides everything under it, Tobiano is a pattern flag that does not change
 * the base name): plain Chestnut, Bay and Black shades, six Seal Brown shades, Palomino, Buckskin, Smoky Black, Dun
 * names (Red Dun, Bay Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, Seal Dun, Seal Buckskin, Seal Brown Dunskin), the
 * Roan names (Bay, Red, Blue, Seal Brown, and the dun and cream roans) and six Grey names that a new horse rolls. All 33
 * seal brown modifier names the real namer can produce (a test enumerates its output and fails if one is added or
 * dropped): the 29 the profile cannot produce (no Silver, Champagne, Pearl or Mushroom gene) each have their own
 * never-rolls check; Seal Brown Roan, Seal Dun, Seal Buckskin and Seal Brown Dunskin, the four the profile
 * can produce, each have their own share check.
 *
 * Expected shares: every number is a hard-coded percent of the whole breed (or of the family on a forced stream),
 * derived once by a scratch script that enumerates all 3,240 weighted genotypes through the real namer on a 770-point
 * grid of shade rolls (exact, not sampled), and never read from the seed. A share tolerance is 4.2 sampling deviations
 * of its own share (sigmas), capped at 0.15 points for a shade or a name and 0.3 for a family. The seed's shade weight
 * maps are also pinned exactly, so any weight moved by 0.05 fails.
 *
 * Coverage table (stream sizes, tolerances in points and sd multiples computed from the constants in this file):
 *   check                             target (share)        stream (rolls)                  tolerance        sd multiple
 *   Standard Bay                      10.3484%              whole breed, seed 20261240 (665,000)  0.1500     4.016 (cap binds)
 *   every other coat name (46)        0.0261% to 8.0847%    whole breed (665,000)           0.0083-0.1404    4.20
 *   Chestnut family (plain)           19.7993%              whole breed (665,000)           0.2052           4.20
 *   Bay family (plain, no roan)       25.8710%              whole breed (665,000)           0.2255           4.20
 *   Seal Brown family (plain)          4.1580%              whole breed (665,000)           0.1028           4.20
 *   Black family (plain)              16.1694%              whole breed (665,000)           0.1896           4.20
 *   Grey family (all names)           17%                   whole breed (665,000)           0.1935           4.20
 *   Grey carriers, Tobiano carriers   17%, 10%, 10%         whole breed (665,000), fixed 0.3  0.3000       6.51, 8.15, 8.15
 *     and Tobiano phenotype
 *   G/G and TO/TO two-copy            0.5% each             whole breed (665,000)           0.0363           4.20
 *   Seal Brown within family          16.6667% x 6          forced, seed 20261241 (880,000)    0.1500        4.021
 *   Palomino, Buckskin, Bay Dun       30/40/30              forced, seeds 20261242-20261243   0.1463-0.1500  4.027-4.20
 *     Bay Dun (one shared selectShade stream, 1,730,000 rolls each; Bay Dun seed 20261246)
 *   Grulla within family              20 x 5                forced, seed 20261244             0.1500
 *   Red Dun within family             40/30/30              forced, seed 20261245 (1,730,000) 0.1463-0.1500  4.027-4.20
 *   Red Roan within family            45.45/36.36/18.18     forced, seed 20261247 (1,430,000)  0.1010-0.1500  4.028-4.20
 *   Blue Roan within family           40/40/20              forced, seed 20261248 (1,730,000)  0.1277-0.1500  4.027-4.20
 *   Smoky Black within family         100 (one shade)      forced, seed 20261249 (10,000)     0.1500        n/a
 *   Seal Brown, Seal Dun, Seal Buckskin, Seal Brown Dunskin: share checks (names in the 46 above). The other 29 seal
 *   brown modifier names never roll (their own checks). Lockstep: 10,000 real horses per family, zero mismatches.
 *
 * Streams: the whole-breed stream is 665,000 horses, sized so the largest name share (Standard Bay) is 4.0 sampling
 * deviations inside the 0.15 point cap; every other whole-breed check is wider. Families under 5% of founders get a
 * forced-loci stream within the family (every shade within 0.15 points of the family): Seal Brown 4.16%, Palomino,
 * Buckskin, Grulla, Red Dun, Bay Dun, Red Roan, Blue Roan and Smoky Black. Each forced stream is sized to the 4.02
 * deviation need of its own largest share (rollsFor, rounded up to 10,000), and Palomino, Buckskin and Bay Dun,
 * whose seed weights are identical (0.3, 0.4, 0.3), share one real selectShade stream read by shade position. Chestnut,
 * Bay and Black ride the whole-breed stream. A meta-test reads the same constants the asserts use and fails if any check
 * is under 4 sampling deviations. The lockstep is an equality check, not a share. Seeds are fixed arbitrary values; none
 * was chosen to pass. The earlier six-other-seeds run was done at 1,000,000-roll streams; it was not repeated at these
 * smaller sizes.
 *
 * Documented cost: Grey and Tobiano stay well short of the native cohort (68% Grey, 12% Tobiano in the 2015 survey);
 * the survey also notes Grey rose across generations and the 1960s description holds far less Grey, so era and scope
 * differ from the starter stock. Later steps await Stacey (Q-DESK-682 B takes one 5-point step per correction).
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
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Jeju horse.txt');
// Whole-breed stream: sized so the largest name share (Standard Bay 10.3484%) is still 4 sampling deviations inside its
// 0.15 point cap, with a little margin; every other whole-breed check is wider (its cap or 4.2 deviations binds).
const shadeRolls = 802000;
const shadeCap = 0.15;
const familyCap = 0.3;
const genotypeTolerance = 0.3;
const lockstepRolls = 10000;
const sigmas = 4.2;
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
// Rolls a forced stream needs so its largest share is at least minSigmas deviations inside the cap, to the next 10,000.
const minSigmas = 4.02;
const rollsFor = (shares, cap) => {
  const need = Math.max(
    ...Object.values(shares).map(percent => (percent / 100) * (1 - percent / 100) * ((100 * minSigmas) / cap) ** 2),
  );
  return Math.max(10000, Math.ceil(need / 10000) * 10000);
};
// Genotype checks on the whole-breed stream: percent and tolerance (points), read by the asserts and the meta-test.
const carrierTargets = [
  { label: 'Grey carriers', percent: 17 },
  { label: 'Tobiano carriers', percent: 10 },
  { label: 'Tobiano phenotype', percent: 10 },
];
const twoCopyPercent = 0.5;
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
const palominoNameOfShade = {
  standard: 'Classic Palomino',
  golden: 'Golden Palomino',
  light: 'Light Palomino',
  dark: 'Dark Palomino',
  chocolate: 'Chocolate Palomino',
  isabella: 'Isabella Palomino',
};
const buckskinNameOfShade = {
  standard: 'Classic Buckskin',
  golden: 'Golden Buckskin',
  cream: 'Buttermilk Buckskin',
  copper: 'Copper Buckskin',
};
// Loci every forced stream fixes besides the family's own: no Dun, no Cream, no Grey, no Roan unless the family is one.
const plain = { D_Dun: 'nd2/nd2', Cr_Cream: 'n/n', G_Gray: 'g/g', Rn_Roan: 'rn/rn' };

// Equoria-3edyc: forced-loci streams for every shade family under 5% of founders (Seal Brown, Palomino, Buckskin,
// Grulla, Red Dun, Bay Dun, Red Roan, Blue Roan, Smoky Black). The loci fix the family; the shade roll is the engine's
// own selectShade on the family's seed weights (the call the namer makes). A lockstep check of lockstepRolls horses per
// family, each drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade
// and color name equal the direct roll's on the same random numbers. Every share is a hard-coded percent of the family.
const forcedStreamSpecs = [
  {
    family: 'Seal Brown',
    seed: 20261241,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'At/a' },
    nameOfShade: sealNameOfShade,
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Palomino',
    seed: 20261242,
    count: 0,
    loci: { ...plain, E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    nameOfShade: palominoNameOfShade,
    shares: {
      'Classic Palomino': 35,
      'Golden Palomino': 25,
      'Light Palomino': 15,
      'Dark Palomino': 12,
      'Chocolate Palomino': 8,
      'Isabella Palomino': 5,
    },
  },
  {
    family: 'Buckskin',
    seed: 20261243,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    nameOfShade: buckskinNameOfShade,
    shares: { 'Classic Buckskin': 45, 'Golden Buckskin': 28, 'Buttermilk Buckskin': 17, 'Copper Buckskin': 10 },
  },
  {
    family: 'Grulla',
    seed: 20261244,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd2' },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261245,
    count: 0,
    loci: { ...plain, E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd2' },
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Bay Dun',
    seed: 20261246,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd2' },
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Red Roan',
    seed: 20261247,
    count: 0,
    loci: { ...plain, E_Extension: 'e/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261248,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 40, standard: 40, dark: 20 },
  },
  {
    family: 'Smoky Black',
    seed: 20261249,
    count: 0,
    loci: { ...plain, E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    shares: { standard: 100 },
  },
];

const forcedStreams = forcedStreamSpecs.map(spec => ({ ...spec, count: rollsFor(spec.shares, shadeCap) }));

// Every name the namer gives a seal brown base with a modifier the Jeju profile has no gene for (the namer lockstep
// test below keeps this list and rollingSealModifierNames complete).
const rollingSealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin', 'Seal Perlino'];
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-3edyc: percent of the whole breed, hard-coded (see the header for how they were derived).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 12.5681 },
  { names: ['Nonfading Black'], percent: 8.0847 },
  { names: ['Fading Black'], percent: 8.0847 },
  { names: ['Red Chestnut'], percent: 6.3358 },
  { names: ['Golden Bay'], percent: 2.3084 },
  { names: ['Mahogany Bay'], percent: 4.1039 },
  { names: ['Blood Bay'], percent: 3.0779 },
  { names: ['Copper Bay'], percent: 2.3084 },
  { names: ['Honey Bay'], percent: 1.2825 },
  { names: ['Wild Bay'], percent: 0.2218 },
  { names: ['Light Chestnut'], percent: 2.1779 },
  { names: ['Dark Chestnut'], percent: 2.0789 },
  { names: ['Rose Grey'], percent: 5.6667 },
  { names: ['White Grey'], percent: 1.8889 },
  { names: ['Dapple Grey'], percent: 3.7778 },
  { names: ['Bay Dun'], percent: 2.8746 },
  { names: ['Red Dun'], percent: 2.1999 },
  { names: ['Bay Roan'], percent: 1.9587 },
  { names: ['Grulla'], percent: 1.7966 },
  { names: ['Steel Grey'], percent: 1.8889 },
  { names: ['Red Roan'], percent: 1.499 },
  { names: ['Light Dapple Grey'], percent: 1.8889 },
  { names: ['Blue Roan'], percent: 1.2882 },
  { names: ['Liver Chestnut'], percent: 2.0789 },
  { names: ['Standard Chestnut'], percent: 5.7418 },
  { names: ['Golden Chestnut'], percent: 1.386 },
  { names: ['Fleabitten Grey'], percent: 1.8889 },
  { names: ['Smoky Black'], percent: 0.834 },
  { names: ['Standard Seal Brown'], percent: 0.693 },
  { names: ['Dark Seal Brown'], percent: 0.693 },
  { names: ['Light Seal Brown'], percent: 0.693 },
  { names: ['Black Seal Brown'], percent: 0.693 },
  { names: ['Mahogany Seal Brown'], percent: 0.693 },
  { names: ['Chocolate Seal Brown'], percent: 0.693 },
  { names: ['Golden Buckskin'], percent: 0.3704 },
  { names: ['Seal Dun'], percent: 0.462 },
  { names: ['Golden Palomino'], percent: 0.2553 },
  { names: ['Buttermilk Buckskin'], percent: 0.2249 },
  { names: ['Classic Buckskin'], percent: 0.5953 },
  { names: ['Copper Buckskin'], percent: 0.1323 },
  { names: ['Seal Brown Roan'], percent: 0.366 },
  { names: ['Light Palomino'], percent: 0.1532 },
  { names: ['Dark Palomino'], percent: 0.1225 },
  { names: ['Classic Palomino'], percent: 0.3574 },
  { names: ['Chocolate Palomino'], percent: 0.0817 },
  { names: ['Isabella Palomino'], percent: 0.0511 },
  { names: ['Seal Buckskin'], percent: 0.2145 },
  { names: ['Wild Buckskin'], percent: 0.0114 },
  { names: ['Bay Dun Roan'], percent: 0.2164 },
  { names: ['Red Dun Roan'], percent: 0.1656 },
  { names: ['Dunskin'], percent: 0.1483 },
  { names: ['Grulla Roan'], percent: 0.1352 },
  { names: ['Dunalino'], percent: 0.1135 },
  { names: ['Buckskin Roan'], percent: 0.1004 },
  { names: ['Smoky Grulla'], percent: 0.0927 },
  { names: ['Palomino Roan'], percent: 0.0769 },
  { names: ['Seal Brown Dunskin'], percent: 0.0238 },
  { names: ['Seal Perlino'], percent: 0.0052 },
];
// Two Creams: some are too rare for a stream, so they may appear there and are proven from the genes.
const doubleCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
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
    percent: 19.7993,
  },
  {
    label: 'Bay (plain, no roan)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 25.871,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.158 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 16.1694 },
  { label: 'Grey (all names)', names: greyNames, percent: 17 },
];

describe('Jeju horse coat colors (Equoria-3edyc)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let greyCarriers = 0;
  let greyTwoCopy = 0;
  let twoCreams = 0;
  let tobianoCarriers = 0;
  let tobianoTwoCopy = 0;
  let tobianoPhenotype = 0;
  const shadeCounts = new Map();
  const forcedCounts = new Map();
  const sharedStreams = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Jeju horse.txt'));
    const shadeRng = seededRng(20261240);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.G_Gray.includes('G')) {
        greyCarriers++;
      }
      if (genotype.G_Gray === 'G/G') {
        greyTwoCopy++;
      }
      if (genotype.TO_Tobiano.includes('TO')) {
        tobianoCarriers++;
      }
      if (genotype.TO_Tobiano === 'TO/TO') {
        tobianoTwoCopy++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        twoCreams++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      if (phenotype.hasTobiano) {
        tobianoPhenotype++;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, count, loci, nameOfShade } of forcedStreams) {
      // Families whose shade weights are identical (Palomino, Buckskin, Bay Dun: 0.3, 0.4, 0.3) share one real
      // selectShade stream, the first family of the group draws it; each member reads the same rolls by shade position.
      const weights = Object.values(profile.shadeBias[family]);
      const signature = weights.join('/');
      if (!sharedStreams.has(signature)) {
        const leaderKeys = Object.keys(profile.shadeBias[family]);
        const counts = leaderKeys.map(() => 0);
        const rollRng = seededRng(seed);
        for (let i = 0; i < count; i++) {
          counts[leaderKeys.indexOf(selectShade(family, profile.shadeBias, 0, rollRng))]++;
        }
        sharedStreams.set(signature, { count, counts });
      }
      const shared = sharedStreams.get(signature);
      expect(shared.count).toBe(count);
      const tallies = new Map();
      Object.keys(profile.shadeBias[family]).forEach((shade, index) => {
        tallies.set(nameOfShade ? nameOfShade[shade] : shade, shared.counts[index]);
      });
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed
      // feeds the direct roll. Equal rolls prove the direct stream above is the namer's own stream.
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
        const expectedName = nameOfShade ? nameOfShade[shade] : family;
        if (phenotype.shade !== (nameOfShade ? 'standard' : shade) || phenotype.colorName !== expectedName) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 170000);

  it('reads its own seed file: the parsed breed name is exactly Jeju horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Jeju horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Grey and Tobiano and adds the two-copy founders', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.83, 'G/g': 0.165, 'G/G': 0.005 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.9, 'TO/to': 0.095, 'TO/TO': 0.005 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to', 'TO/TO']);
    for (const locus of ['G_Gray', 'TO_Tobiano']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('moves Grey 5 points (12% -> 17%) and Tobiano 5 points (5% -> 10%), no more (Q-DESK-682 B)', () => {
    const oldGrey = 12;
    const oldTobiano = 5;
    const newGrey = (profile.alleleWeights.G_Gray['G/g'] + profile.alleleWeights.G_Gray['G/G']) * 100;
    const newTobiano = (profile.alleleWeights.TO_Tobiano['TO/to'] + profile.alleleWeights.TO_Tobiano['TO/TO']) * 100;
    expect(Math.round((newGrey - oldGrey) * 1e6) / 1e6).toBe(5);
    expect(Math.round((newTobiano - oldTobiano) * 1e6) / 1e6).toBe(5);
  });

  it('rolls Grey carriers about 17% (was 12%) and Tobiano carriers about 10% (was 5%)', () => {
    const counts = {
      'Grey carriers': greyCarriers,
      'Tobiano carriers': tobianoCarriers,
      'Tobiano phenotype': tobianoPhenotype,
    };
    for (const { label, percent } of carrierTargets) {
      expect([label, Math.abs((counts[label] / shadeRolls) * 100 - percent) < genotypeTolerance]).toEqual([
        label,
        true,
      ]);
    }
  });

  it('rolls the two-copy founders about 1 in 200 each, tight enough that halving or doubling fails', () => {
    for (const [label, count] of [
      ['G/G', greyTwoCopy],
      ['TO/TO', tobianoTwoCopy],
    ]) {
      const share = (count / shadeRolls) * 100;
      const limit = shareTolerance(twoCopyPercent, shadeRolls, genotypeTolerance);
      expect([label, Math.abs(share - twoCopyPercent) < limit]).toEqual([label, true]);
    }
    expect(shareTolerance(twoCopyPercent, shadeRolls, genotypeTolerance)).toBeLessThan(0.25);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Black: { standard: 0.5, faded: 0.5 },
      Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
      Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Smoky Black': { standard: 1 },
      'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunalino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Palomino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Cremello Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Cremello: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Cream Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunskin: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Buckskin Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Perlino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
      'Smoky Cream': { standard: 0.5, dark: 0.5 },
    });
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Silver, Champagne, white or other pattern name', () => {
    const known = new Set([...shadeTargets.flatMap(target => target.names), ...doubleCreamNames]);
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls two Creams at 0.1% of founders, and sells these colors with them', () => {
    const share = (twoCreams / shadeRolls) * 100;
    expect(Math.abs(share - 0.1)).toBeLessThan(shareTolerance(0.1, shadeRolls, genotypeTolerance));
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  for (const { family, nameOfShade, shares, count } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
      const { colorNames, mismatches } = forcedCounts.get(family);
      // The loci fix the family: every horse of the lockstep stream is that family, nothing else.
      const expectedNames = nameOfShade ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, mismatches]).toEqual([family, 0]);
    });

    it(`rolls ${family} shares within 0.15 points of the family on its own forced-loci stream (${count} rolls)`, () => {
      const { tallies } = forcedCounts.get(family);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / count) * 100;
        const limit = shareTolerance(percent, count, shadeCap);
        // a family with one shade (Smoky Black, Q-DESK-808 A) has zero tolerance: every horse stores that shade
        const within = percent === 100 ? share === 100 : Math.abs(share - percent) < limit;
        expect([family, key, within]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (name) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...carrierTargets.map(({ label, percent }) => [label, genotypeTolerance / sampleDeviation(percent, shadeRolls)]),
      ['two-copy', deviationsInTolerance(twoCopyPercent, shadeRolls, genotypeTolerance)],
      ...forcedStreams.flatMap(({ family, shares, count }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, count, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('names the modifiers on the seal brown base by their own names (Roan, Dun, one Cream, Dun with Cream, two Creams)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    for (const name of rollingSealModifierNames) {
      const { percent } = shadeTargets.find(target => target.names[0] === name);
      expect(shadeCounts.get(name)).toBeGreaterThan(0);
      near([name], percent, shadeCap);
    }
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Bay Roan'], 1.9587, shadeCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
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
        named.add(dilutedColorName(genotype, roanShows));
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect(absentSealModifierNames).toHaveLength(28);
    expect(checked.size).toBe(34);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('leaves Dun, Roan, the total of Cream, Chestnut, Agouti, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3168,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.08,
      'A+/A': 0.0016,
      'A+/a': 0.0032,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.95, 'n/Cr': 0.049, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.05,
      'D/nd2': 0.05,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.67,
    });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.93, 'Rn/rn': 0.07 });
    expect(profile.markingBias.face).toEqual({ none: 0.5, star: 0.22, strip: 0.14, blaze: 0.06, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.28);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.1, pangare: 0.12, rabicano: 0.05 });
  });
});
// throwaway: run by name for Equoria-lvdh1
