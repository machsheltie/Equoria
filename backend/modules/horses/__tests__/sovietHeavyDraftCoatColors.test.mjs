/**
 * Soviet Heavy Draft founder colors (Equoria-qh1mw, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): classic Roan carriers 32% of founders (Rn/rn 0.32, rn/rn 0.68). Founder shares then:
 * Red Roan 16%, Bay Roan 10.24%, Blue Roan 4%, Seal Brown Roan 1.76%, every name with Roan 32% of horses (the breed has
 * no Grey, so Roan always shows).
 * New contract: Roan carriers 27% (Rn/rn 0.27, rn/rn 0.73): Red Roan 13.5%, Bay Roan 8.64%, Blue Roan 3.375%, Seal Brown
 * Roan 1.485%, every name with Roan 27%. Every non-roan coat gains share in proportion (Red Chestnut 13.6% -> 14.6%,
 * Standard Bay 8.704% -> 9.344%, each Nonfading and Fading Black 4.25% -> 4.5625%). The e/e 50% (chestnut), Bay and
 * Black mix is unchanged: Roan is its own gene, so the 5 points return to non-Roan horses of every base in proportion.
 * Evidence (Dot's audit; Q-DESK-760 pure-breed evidence only): the FAO account of the Soviet Heavy Draught names
 * Chestnut, Brown and Bay as prevalent and names Roan only for the separate Russian Heavy Draft. Per Q-DESK-682 B the
 * move follows the research direction only, one 5-point step, never to a quoted number (there is none): 32% -> 27%.
 * The white markings of Equoria-h24y4 (Q-DESK-853 A) already moved and are checked unchanged below. Nothing else moves.
 *
 * Colors by name: the enumeration of the real generator and namer gives 20 coat names (plain Chestnut, Bay, Black and
 * six Seal Brown shade names, Red Roan, Bay Roan, Blue Roan and Seal Brown Roan). Every expected share is a hard-coded
 * percent of the whole breed, worked once outside this file by exact enumeration of every genotype the profile can draw
 * (108 combinations of E, A, D and Rn, weights multiplied, every shade split by the engine's own slot counts, on a
 * 770-slot grid so the 7, 10 and 11-slot families are exact) and never read from the seed. A tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family or genotype, so the cap
 * never binds except where noted and every check measures 4.20 sampling deviations (limit / deviation, by script).
 *
 * Coverage table (every family with a shadeBias entry that the profile can roll, listed by script; whole-breed stream seed
 * 20261222, 1,350,000 rolls of the real generator and real namer; tolerances are percentage points over the checks of that
 * family, all measured; "worst other" is the largest deviation in sampling deviations of any whole-breed name, shade,
 * family or genotype check over five other seeds, offsets 11, 22, 33, 44 and 55 added to the seed, against a limit of
 * 4.20: 3.00; the base seed itself 2.06).
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple
 *   Chestnut            36.5000%  whole-breed, 4 names (1.35M)               0.0577-0.1276   4.20
 *   Bay                 23.3600%  whole-breed, 3 names (1.35M)               0.0923-0.1052   4.20
 *   Seal Brown           4.0152%  whole-breed, 7 names (1.35M)               0.0273-0.0273   4.20
 *   Black                9.1250%  whole-breed, 2 names (1.35M)               0.0754-0.0754   4.20
 *   Red Roan            13.5000%  whole-breed, 1 name + 3 shades (1.35M)     0.0559-0.1235   4.20
 *   Blue Roan            3.3750%  whole-breed, 1 name + 3 shades (1.35M)     0.0296-0.0653   4.20
 *   Seal Brown (7 names) forced loci, within family (1.0M)                  0.1470          4.20  (seed 20261223, worst other 2.08)
 * Name and family checks (no shadeBias of their own): Bay Roan 8.64% and Seal Brown Roan 1.485% (tolerance 0.1052 and
 * 0.0437), every name with Roan (27%, 0.1605), plain Chestnut (0.1740), Bay (0.1529), Seal Brown (0.0710), Black (0.1041)
 * and the genotype checks (Roan 27%, e/e 50%, 0.1807), all at 4.20 sampling deviations.
 * Within-family streams: Red Roan and Blue Roan (the families with a shade split that this change moves) are also rolled
 * 2,000,000 times through the engine's own selectShade on the seed's weights, each on its own stream, and every shade is
 * checked within the family against a hard-coded share (percent of the family, from the engine's slot counts), tolerance
 * 4.2 sampling deviations at the 0.15 point cap (the cap never binds). Worst deviation over five other seed sets (offsets
 * 1000 to 5000 added to every seed, scratch script): Red Roan 1.51, Blue Roan 1.49 sampling deviations against 4.20.
 *   family (within family)  stream seed  rolls       tolerance (points)  sd multiple
 *   Red Roan              20261230     2,000,000   0.1145-0.1479       4.20
 *   Blue Roan             20261231     2,000,000   0.1188-0.1455       4.20
 *   Seal Brown (above) is the third: 1,000,000 rolls, seed 20261223, 0.1470, 4.20, worst other 2.08.
 * Seal Brown (4.0152%, six names) additionally has a lockstep check of 30,000 real generator draws (loci forced to a
 * plain seal brown base) named by the real namer against a twin direct roll (zero mismatches).
 * Name lists (Roan) list every name the profile can roll on any seed (the breed has no Silver, Grey, Cream or Dun gene,
 * so those lists are empty and checked empty); a test fails when a rolled name with Roan, Silver or Grey in it is
 * missing from them. A test also enumerates every seal brown name the real namer can produce (33 besides the plain
 * family) and names each: Seal Brown Roan, the one modifier this profile rolls, has its own share check and its own
 * named test; the other 32 (Seal Buckskin, Seal Dun, Seal Brown Dunskin, Seal Perlino, Silver Seal, Silver Seal Brown Dun
 * and the champagne, pearl, snowdrop, sunshine and mushroom names) never roll, and a test names each.
 *
 * Seeds: whole-breed stream 20261222, Seal Brown forced stream 20261223, family streams 20261230 and 20261231 (fixed
 * arbitrary values, never picked until a test passed; five other seeds were tried by scratch script and every check passed).
 * Runtime: whole file about 105 s measured on 2026-12-19 on the agent lane (beforeAll limit 230 s).
 *
 * The old Roan weight fails this file: the Roan family check, the Red Roan, Bay Roan and Blue Roan name checks, the
 * genotype share, the Seal Brown Roan check and the plain families (Chestnut, Bay, Black) all fail on the old seed.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Roan carriers at 27% with no breed-wide figure to aim
 * at; further steps await Stacey's answer.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Soviet Heavy Draft.txt');
const wholeRolls = 1350000;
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
  { key: 'Red Roan', percent: 13.5 },
  { key: 'Red Chestnut', percent: 11.68 },
  { key: 'Standard Bay', percent: 11.34624 },
  { key: 'Standard Chestnut', percent: 10.585 },
  { key: 'Bay Roan', percent: 8.64 },
  { key: 'Red Roan|light', percent: 6.13636 },
  { key: 'Red Roan|standard', percent: 4.90909 },
  { key: 'Nonfading Black', percent: 4.5625 },
  { key: 'Fading Black', percent: 4.5625 },
  { key: 'Light Chestnut', percent: 4.015 },
  { key: 'Dark Chestnut', percent: 3.8325 },
  { key: 'Liver Chestnut', percent: 3.8325 },
  { key: 'Mahogany Bay', percent: 3.7049 },
  { key: 'Blue Roan', percent: 3.375 },
  { key: 'Blood Bay', percent: 2.77867 },
  { key: 'Golden Chestnut', percent: 2.555 },
  { key: 'Red Roan|dark', percent: 2.45455 },
  { key: 'Golden Bay', percent: 2.084 },
  { key: 'Copper Bay', percent: 2.084 },
  { key: 'Seal Brown Roan', percent: 1.485 },
  { key: 'Blue Roan|light', percent: 1.35 },
  { key: 'Blue Roan|standard', percent: 1.35 },
  { key: 'Honey Bay', percent: 1.15778 },
  { key: 'Blue Roan|dark', percent: 0.675 },
  { key: 'Standard Seal Brown', percent: 0.66917 },
  { key: 'Dark Seal Brown', percent: 0.66917 },
  { key: 'Light Seal Brown', percent: 0.66917 },
  { key: 'Black Seal Brown', percent: 0.66917 },
  { key: 'Mahogany Seal Brown', percent: 0.66917 },
  { key: 'Chocolate Seal Brown', percent: 0.66917 },
  { key: 'Wild Bay', percent: 0.2044 },
];
// Within-family shade shares (percent of the family), hard-coded from the engine's slot counts on the seed's weights
// (weights are multiples of 0.05, so selectShade scales them to 10 slots and rounds: Red Roan 0.45 : 0.35 : 0.20 is
// 5 : 4 : 2 slots, 45.4545 : 36.3636 : 18.1818 percent; Blue Roan 0.4 : 0.4 : 0.2 is 4 : 4 : 2).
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
// Every name with Roan in it that the profile can roll (any seed): the list is complete, and a test below fails when a
// rolled name with Roan, Silver or Grey in it is missing from the lists. The breed has no Silver and no Grey gene.
const roanNames = ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'];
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
    percent: 36.5,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 23.36,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.015 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 9.125 },
  { label: 'Named Roan (every name with Roan)', names: roanNames, percent: 27 },
];
// Percent of the whole breed, from the generator weights (independent loci), hard-coded.
const genotypeShareTargets = [
  { label: 'Roan carriers', percent: 27 },
  { label: 'Chestnut carriers (e/e)', percent: 50 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the one
// this breed's Roan gene rolls, and all the rest, which it has no gene for (no Cream, Pearl, Dun, Silver, Champagne,
// Mushroom, Snowdrop or Sunshine). The namer enumeration test keeps this complete.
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
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Brown Dunskin',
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

describe('Soviet Heavy Draft coat colors (Equoria-qh1mw, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sealTallies;
  let sealLockstepMismatches = 0;
  const familyTallies = new Map();
  const genotypeCounts = { roan: 0, 'e/e': 0 };
  const nameCounts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Soviet Heavy Draft.txt'));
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
        'isGrey',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(shadeKey, (shadeCounts.get(shadeKey) ?? 0) + 1);
    }
    // Seal Brown is under 5 percent of founders (4.0152): its six names get a forced-loci stream checked within the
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
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Z_Silver: 'n/n',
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
    // Every other family with a shade split that the whole-breed stream tests only through names (Red Roan, Blue Roan):
    // engine selectShade on the seed's weights, 2M rolls each on its own stream, checked within the family.
    familyShadeTargets.forEach(({ family }, index) => {
      const familyRng = seededRng(familySeedBase + index);
      const tally = new Map();
      for (let i = 0; i < familyRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        tally.set(shade, (tally.get(shade) ?? 0) + 1);
      }
      familyTallies.set(family, tally);
    });
  }, 230000);

  it('reads its own seed file: the parsed breed name is exactly Soviet Heavy Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('Soviet Heavy Draft');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Roan (Rn/rn 0.32 -> 0.27) and leaves every other locus weight where it was', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.5, 'E/e': 0.38, 'E/E': 0.12 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.396,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.1,
      'A+/A': 0.0016,
      'A+/a': 0.004,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0.3, pangare: 0.08, rabicano: 0.06 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
    // White markings: the Equoria-h24y4 step (Q-DESK-853 A) is not touched here.
    expect(profile.markingBias.face).toEqual({ none: 0.5, star: 0.24, strip: 0.13, blaze: 0.05, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
  });

  const genotypeShare = label =>
    ({
      'Roan carriers': genotypeCounts.roan,
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
    })[label] / wholeRolls;

  it('rolls the genotypes at the hard-coded shares (Roan 27, e/e 50)', () => {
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

  it('keeps the Roan, Silver and Grey name lists complete: every rolled name with Roan, Silver or Grey in it is listed', () => {
    expect([...knownNames].filter(name => /Roan$/.test(name)).sort()).toEqual([...roanNames].sort());
    expect([...knownNames].filter(name => /^Silver /.test(name))).toEqual([]);
    expect([...knownNames].filter(name => /Grey$/.test(name))).toEqual([]);
  });

  it('rolls every coat name and engine shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { key, percent } of shareTargets) {
      near([key], percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, Roan; cap 0.3)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls classic Roan at the new Roan weight: the Roan names total 27 percent, and fail at the old weight (32)', () => {
    // Old contract (Rn/rn 0.32) rolled the same names at 32 percent of horses, 5 points above the new share and about
    // 77 sampling deviations away from it, so this check, and the Red Roan, Bay Roan and Blue Roan name checks above,
    // fail on the old seed.
    const rollsPercent = shareOf(roanNames) * 100;
    expect(Math.abs(rollsPercent - 27)).toBeLessThan(shareTolerance(27, wholeRolls, familyCap));
    expect(Math.abs(rollsPercent - 32)).toBeGreaterThan(4);
    expect(Math.abs(shareOf(['Red Roan']) * 100 - 16)).toBeGreaterThan(2);
  });

  it('pins white patterns to what the breed carries: no pinto, leopard, frame, white, brindle or grey ever rolls', () => {
    expect([...flags].sort()).toEqual([]);
    for (const locus of [
      'TO_Tobiano',
      'SB1_Sabino1',
      'SW_SplashWhite',
      'LP_LeopardComplex',
      'O_FrameOvero',
      'W_DominantWhite',
      'Ch_Champagne',
      'BR1_Brindle1',
      'G_Gray',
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
    '%s: each shade is its hard-coded share of the family within 0.15 points, 2M forced-stream rolls',
    family => {
      const { shades } = familyShadeTargets.find(target => target.family === family);
      expect(Object.keys(profile.shadeBias[family]).sort()).toEqual(Object.keys(shades).sort());
      const tally = familyTallies.get(family);
      for (const [shade, percent] of Object.entries(shades)) {
        const limit = shareTolerance(percent, familyRolls, shadeCap);
        const rolled = ((tally.get(shade) ?? 0) / familyRolls) * 100;
        expect([`${family}|${shade}`, Math.abs(rolled - percent) < limit]).toEqual([`${family}|${shade}`, true]);
      }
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
