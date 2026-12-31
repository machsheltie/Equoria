/**
 * Jutland horse founder colors (Equoria-uho65, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.65, E/e 0.27, E/E 0.08 (Chestnut base 65%). Founder shares then:
 * plain Chestnut names 58.6625% (Red Chestnut 23.465), plain Bay 19.104% (Standard Bay 7.6416), Seal Brown 3.0072%,
 * plain Black 9.4762%, Grey 5.0001%, every name with Roan 4.75% (Red Roan 3.0875, Bay Roan 1.0055, Blue Roan 0.4987,
 * Seal Brown Roan 0.1583).
 * New contract: e/e 0.70, E/e 0.23, E/E 0.07 (Chestnut base 70%). Plain Chestnut 63.175% (Red Chestnut 25.27, Light
 * 18.9525, Dark 14.7511, Liver 4.2014), plain Bay 16.375% (Standard Bay 6.55), Seal Brown 2.5774% (0.3682 per name),
 * plain Black 8.1224%, Grey 5.0001% and Roan 4.75% as before in total (Red Roan 3.325, Bay Roan 0.8618, Blue Roan 0.4275,
 * Seal Brown Roan 0.1357: the Roan share follows the Chestnut/Bay split of the horses it shows on).
 * Evidence (Dot's audit; Q-DESK-680 home studbook and purebred only, Q-DESK-760 pure-breed evidence): the Aarhus
 * University national genetic resources report (p. 12) describes the Jutland horse as nearly all red, some brown and
 * black, often with light mane and tail; the Oregaard preservation herd history separates the earlier dark stock from
 * today's red look. Per Q-DESK-682 B the move follows the research direction only, one 5-point step, never to a quoted
 * number: Chestnut base 65% -> 70%, taken from the E-carrying genotypes in proportion (E/e 0.27 -> 0.23, E/E 0.08 ->
 * 0.07). Agouti, so the Bay, Seal Brown and Black split of the E-carrying horses, does not move. Order is not claimed
 * settled ("nearly all" is far above 70%); further steps await Stacey's answer.
 * Nothing else moves: Grey 5% and classic Roan 5% inputs (Dot: verify each on its own evidence; none is given, so both
 * stay), the nd1/nd2 Dun alleles (not true Dun), white markings, modifiers and shades are checked unchanged below.
 *
 * Colors by name: the enumeration of the real generator and namer gives 26 coat names (six Grey names, Red, Light, Dark
 * and Liver Chestnut, three Bays, two Blacks, six Seal Brown shade names and Red, Bay, Blue and Seal Brown Roan). Every
 * expected share is a hard-coded percent of the whole breed, worked once outside this file by exact enumeration of every
 * genotype the profile can draw (weights multiplied, every Grey name taken from the real namer's genotype hash, every shade
 * split by the engine's own slot counts) and never read from the seed. A tolerance is 4.2 sampling deviations of its own
 * share, capped at 0.15 points for a shade or name and 0.3 for a family or genotype; the cap never binds, so every check
 * measures 4.20 sampling deviations (limit / deviation, by script).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; whole-breed stream seed 20261222,
 * 1,500,000 rolls of the real generator and real namer; tolerances are percentage points over the checks of that family,
 * all measured; "worst other" is the largest deviation, in sampling deviations, of any whole-breed name, engine shade,
 * genotype check over five other seeds, offsets 11, 22, 33, 44 and 55 added to the seed, against a limit of 4.20: 3.02).
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple
 *   Chestnut            63.1750%  whole-breed, 4 names (1.5M)         0.0688-0.1490   4.20
 *   Bay                 16.3750%  whole-breed, 3 names (1.5M)         0.0741-0.0848   4.20
 *   Black                8.1224%  whole-breed, 2 names (1.5M)         0.0677          4.20
 *   Seal Brown           2.5774%  whole-breed, 7 names (1.5M)         0.0208          4.20
 *   Red Roan             3.3250%  whole-breed, 1 name + 3 shades (1.5M) 0.0266-0.0615 4.20
 *   Blue Roan            0.4275%  whole-breed, 1 name + 3 shades (1.5M) 0.0100-0.0224 4.20
 *   Seal Brown (7 names) forced loci, within family (1.0M)               0.1470          4.20  (seed 20261223)
 *   Red Roan (3 shades)  within family (2.0M, seed 20261230)             0.1145-0.1479   4.20
 *   Blue Roan (3 shades) within family (2.0M, seed 20261231)             0.1188-0.1455   4.20
 * Worst deviation of the within-family streams (Seal Brown, Red Roan, Blue Roan) over five other seed sets (offsets 11 to
 * 55 added to every seed, scratch script): 2.24 sampling deviations against the 4.20 limit.
 * No-shadeBias coats are checked by their own name on the same stream: the six Grey names (5% in all, tolerance
 * 0.0166-0.0466), Bay Roan (0.8618, 0.0317) and Seal Brown Roan (0.1357, 0.0126), the one seal brown modifier this
 * profile rolls, and every Roan name. Family checks (Chestnut, Bay, Seal Brown, Black plain; Grey; every name with Roan)
 * and genotype checks (Roan 5, Grey 5, e/e 70) are also 4.20 sampling deviations at the 0.3 cap.
 * Families under 5% of founders: all but Chestnut, Bay and Black. Each with a shade split (Seal Brown, Red Roan, Blue
 * Roan) has a within-family stream, checked at 0.15 points or less, so a halved, doubled or 0.05-shifted shade weight
 * fails there. Seal Brown additionally has a lockstep check of 30,000 real generator draws (loci forced to a plain seal
 * brown base) named by the real namer against a twin direct roll (zero mismatches).
 * Name lists (Roan, Grey) list every name the profile can roll on any seed; a test fails when a rolled name with Roan or
 * Grey in it is missing from them, or when a Silver, Cream, Dun, Palomino, Buckskin or Grulla name rolls. A test also
 * enumerates every seal brown name the real namer can produce (33 besides the plain family) and names each: Seal Brown
 * Roan rolls and has its own share check, the other 32 (Seal Buckskin, Seal Dun, Seal Perlino, Silver Seal and the rest)
 * never roll.
 *
 * Seeds: whole-breed stream 20261222, Seal Brown forced stream 20261223, family streams 20261230 and 20261231 (fixed
 * arbitrary values, never picked until a test passed; five other seeds were tried by scratch script and every check
 * passed on each).
 * Runtime: whole file 114 s measured on 2026-12-18 (beforeAll limit 300 s).
 *
 * The old Chestnut weight fails this file: the plain Chestnut and Bay family checks, the Red Chestnut, Standard Bay and
 * Black name checks, the e/e genotype share and the one-step weight check all fail on the old seed.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Chestnut at 70% against "nearly all red" in the Aarhus
 * report; further steps await Stacey's answer. Grey and Roan are unchanged because no evidence for them was given.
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
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Jutland horse.txt');
const wholeRolls = 1500000;
const wholeSeed = 20261222;
const sealSeed = 20261223;
const sealRolls = 1000000;
const lockstepRolls = 30000;
const familyRolls = 2000000;
const familySeedBase = 20261230;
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

// Percent of the whole breed, hard-coded (header: how they were worked). A key 'name|shade' is the engine's own
// shade for that named coat; a plain name is the coat name (plain Chestnut, Bay, Black and Seal Brown carry their shade
// in the name).
const shareTargets = [
  { key: 'Standard Chestnut', percent: 18.3207 },
  { key: 'Red Chestnut', percent: 20.216 },
  { key: 'Light Chestnut', percent: 6.9493 },
  { key: 'Golden Chestnut', percent: 4.4223 },
  { key: 'Dark Chestnut', percent: 6.6334 },
  { key: 'Liver Chestnut', percent: 6.6334 },
  { key: 'Standard Bay', percent: 7.9547 },
  { key: 'Golden Bay', percent: 1.4611 },
  { key: 'Blood Bay', percent: 1.9481 },
  { key: 'Copper Bay', percent: 1.4611 },
  { key: 'Mahogany Bay', percent: 2.5975 },
  { key: 'Honey Bay', percent: 0.8117 },
  { key: 'Wild Bay', percent: 0.1408 },
  { key: 'Nonfading Black', percent: 4.0612 },
  { key: 'Fading Black', percent: 4.0612 },
  { key: 'Red Roan', percent: 3.325 },
  { key: 'Red Roan|light', percent: 1.5114 },
  { key: 'Red Roan|dark', percent: 0.6045 },
  { key: 'Red Roan|standard', percent: 1.2091 },
  { key: 'Dapple Grey', percent: 1.1111 },
  { key: 'Rose Grey', percent: 1.6667 },
  { key: 'Bay Roan', percent: 0.8618 },
  { key: 'White Grey', percent: 0.5556 },
  { key: 'Light Dapple Grey', percent: 0.5556 },
  { key: 'Blue Roan', percent: 0.4275 },
  { key: 'Blue Roan|light', percent: 0.171 },
  { key: 'Blue Roan|dark', percent: 0.0855 },
  { key: 'Blue Roan|standard', percent: 0.171 },
  { key: 'Standard Seal Brown', percent: 0.4296 },
  { key: 'Dark Seal Brown', percent: 0.4296 },
  { key: 'Light Seal Brown', percent: 0.4296 },
  { key: 'Black Seal Brown', percent: 0.4296 },
  { key: 'Mahogany Seal Brown', percent: 0.4296 },
  { key: 'Chocolate Seal Brown', percent: 0.4296 },
  { key: 'Fleabitten Grey', percent: 0.5556 },
  { key: 'Steel Grey', percent: 0.5556 },
  { key: 'Seal Brown Roan', percent: 0.1357 },
];
// Within-family shade shares (percent of the family), hard-coded from the engine's slot counts on the seed's weights
// (weights are multiples of 0.05, so selectShade scales them to slots and rounds: Red Roan 0.45 : 0.35 : 0.20 is
// 5 : 4 : 2 slots, 45.4545 : 36.3636 : 18.1818 percent). Every family here is under 5% of founders and has a shade split.
const familyShadeTargets = [
  { family: 'Red Roan', shades: { light: 45.4545, standard: 36.3636, dark: 18.1818 } },
  { family: 'Blue Roan', shades: { light: 40, standard: 40, dark: 20 } },
];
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
const greyNames = ['Rose Grey', 'Dapple Grey', 'White Grey', 'Steel Grey', 'Light Dapple Grey', 'Fleabitten Grey'];
// Every name with Roan in it that the profile can roll (any seed): the list is complete, and a test below fails when a
// rolled name with Roan in it is missing from it. The breed has no Silver, Cream or true Dun gene, so no other name rolls.
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'];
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
    percent: 63.175,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 16.375,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.5774 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 8.1224 },
  { label: 'Grey (all six names)', names: greyNames, percent: 5 },
  { label: 'Named Roan (every name with Roan)', names: roanNames, percent: 4.75 },
];
// Percent of the whole breed, from the generator weights (independent loci), hard-coded.
const genotypeShareTargets = [
  { label: 'Roan carriers', percent: 5 },
  { label: 'Grey carriers', percent: 5 },
  { label: 'Chestnut carriers (e/e)', percent: 70 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the one the
// breed's Roan gene rolls, and all the rest, which it has no gene for. The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Brown Roan'];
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
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Dun',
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
const knownNames = new Set(shareTargets.map(({ key }) => key.split('|')[0]));

describe('Jutland horse coat colors (Equoria-uho65, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sealTallies;
  let sealLockstepMismatches = 0;
  const familyTallies = new Map();
  const genotypeCounts = { roan: 0, grey: 0, 'e/e': 0 };
  const nameCounts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Jutland horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts['e/e']++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(shadeKey, (shadeCounts.get(shadeKey) ?? 0) + 1);
    }
    // Seal Brown is under 5 percent of founders (2.5774): its six names get a forced-loci stream checked within the
    // family. The shade roll is the engine's own selectShade on the family's seed weights; a lockstep stream of
    // real generator draws (loci forced to a plain seal brown base) proves the namer rolls the same shade.
    const sealRng = seededRng(sealSeed);
    sealTallies = new Map();
    for (let i = 0; i < sealRolls; i++) {
      const name = sealNameOfShade[selectShade('Seal Brown', profile.shadeBias, 0, sealRng)];
      sealTallies.set(name, (sealTallies.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(sealSeed + 1);
    const twinRng = seededRng(sealSeed + 1);
    const genotypeRng = seededRng(sealSeed + 1000);
    const forced = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      D_Dun: 'nd2/nd2',
      G_Gray: 'g/g',
      Rn_Roan: 'rn/rn',
    };
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...forced };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      if (phenotype.colorName !== sealNameOfShade[shade]) {
        sealLockstepMismatches++;
      }
    }
    // Every other family under 5 percent with a shade split (Red Roan, Blue Roan): engine selectShade on the seed's
    // weights, 2M rolls each on its own stream, checked within the family (the whole-breed stream checks the same
    // shades through the real namer).
    familyShadeTargets.forEach(({ family }, index) => {
      const familyRng = seededRng(familySeedBase + index);
      const tally = new Map();
      for (let i = 0; i < familyRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        tally.set(shade, (tally.get(shade) ?? 0) + 1);
      }
      familyTallies.set(family, tally);
    });
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Jutland horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Jutland horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Chestnut (e/e 0.65 -> 0.70, E/e 0.27 -> 0.23, E/E 0.08 -> 0.07) and leaves every other locus weight where it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.7, 'E/e': 0.23, 'E/E': 0.07 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3326,
      'A/A': 0.1774,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
      'A+/A': 0.0018,
      'A+/a': 0.0034,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.8, pangare: 0.1, rabicano: 0.08 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.26,
      pastern: 0.28,
      sock: 0.26,
      stocking: 0.2,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias['Red Roan']).toEqual({ light: 0.45, standard: 0.35, dark: 0.2 });
  });

  const genotypeShare = label =>
    ({
      'Roan carriers': genotypeCounts.roan,
      'Grey carriers': genotypeCounts.grey,
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
    })[label] / wholeRolls;

  it('rolls the genotypes at the hard-coded shares (Roan 5, Grey 5, e/e 70)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  const countOf = key => (key.includes('|') ? shadeCounts : nameCounts).get(key) ?? 0;
  const shareOf = keys => keys.reduce((sum, key) => sum + countOf(key), 0) / wholeRolls;
  const near = (keys, percent, cap) =>
    expect([keys, Math.abs(shareOf(keys) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      keys,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...nameCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, nameCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('keeps the Roan and Grey name lists complete: every rolled name with Roan or Grey in it is listed; no Silver, Cream or Dun name rolls', () => {
    expect([...knownNames].filter(name => /Roan$/.test(name)).sort()).toEqual([...roanNames].sort());
    expect([...knownNames].filter(name => /Grey$/.test(name)).sort()).toEqual([...greyNames].sort());
    expect(
      [...knownNames].filter(name => /Silver|Cream|Cremello|Perlino|Palomino|Buckskin|Dun|Grulla/.test(name)),
    ).toEqual([]);
  });

  it('rolls every coat name and engine shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { key, percent } of shareTargets) {
      near([key], percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Roan; cap 0.3)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Chestnut at the new weight: plain Chestnut is 63.175 percent, and fails at the old weight (58.6625)', () => {
    // Old contract (e/e 0.65) rolled the same names at 58.6625 percent of horses, 4.5125 points below the new share and
    // far more than 100 sampling deviations away from it, so this check, the Red Chestnut name check and the e/e
    // genotype check fail on the old seed.
    const rollsPercent = shareOf(familyShareTargets[0].names) * 100;
    expect(Math.abs(rollsPercent - 63.175)).toBeLessThan(shareTolerance(63.175, wholeRolls, familyCap));
    expect(Math.abs(rollsPercent - 58.6625)).toBeGreaterThan(3);
    // Plain Bay was 19.104 percent at the old weight; the whole color is compared, since its shades were split again.
    expect(Math.abs(shareOf(familyShareTargets[1].names) * 100 - 19.104)).toBeGreaterThan(2);
  });

  it('pins white patterns to what the breed carries: none appear (no Tobiano, Splash, Sabino, leopard, frame, white or brindle)', () => {
    expect([...flags].sort()).toEqual([]);
    for (const locus of [
      'LP_LeopardComplex',
      'O_FrameOvero',
      'W_DominantWhite',
      'Ch_Champagne',
      'BR1_Brindle1',
      'TO_Tobiano',
      'SW_SplashWhite',
      'SB1_Sabino1',
    ]) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family, genotype) point cap', () => {
    const multiples = [
      ...shareTargets.map(({ key, percent }) => [key, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...sealNames.map(name => [name, deviationsInTolerance(100 / 6, sealRolls, shadeCap)]),
      ...familyShadeTargets.flatMap(({ family, shades }) =>
        Object.entries(shades).map(([shade, percent]) => [
          `${family}|${shade}`,
          deviationsInTolerance(percent, familyRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('Seal Brown forced-loci stream: each of the six names is one sixth of the family within 0.15 points', () => {
    const limit = shareTolerance(100 / 6, sealRolls, shadeCap);
    for (const name of sealNames) {
      expect([name, Math.abs(((sealTallies.get(name) ?? 0) / sealRolls) * 100 - 16.6667) < limit]).toEqual([
        name,
        true,
      ]);
    }
    expect(sealLockstepMismatches).toBe(0);
  });

  it.each(familyShadeTargets.map(({ family }) => family))(
    '%s (under 5 percent of founders): each shade is its hard-coded share of the family within 0.15 points, 2M forced-stream rolls',
    family => {
      const { shades } = familyShadeTargets.find(target => target.family === family);
      expect(Object.keys(profile.shadeBias[family]).sort()).toEqual(Object.keys(shades).sort());
      const tally = familyTallies.get(family);
      for (const [shade, percent] of Object.entries(shades)) {
        const limit = shareTolerance(percent, familyRolls, shadeCap);
        const rolled = ((tally.get(shade) ?? 0) / familyRolls) * 100;
        expect([`${family}|${shade}`, Math.abs(rolled - percent) < limit]).toEqual([`${family}|${shade}`, true]);
      }
      // A 0.05 move of one shade weight shifts its share by about 5 points of the family: far outside the 0.15
      // limit, so it fails above.
    },
  );

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s by its own name', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, true]);
    near([name], shareTargets.find(({ key }) => key === name).percent, shadeCap);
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
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
  });
});
// throwaway: run by name for Equoria-lvdh1
