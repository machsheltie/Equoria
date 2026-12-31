/**
 * Peruvian Paso founder colors (Equoria-ybnd1, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.42, E/E 0.28, so before Grey, Cream and Dun masking about
 * 30% of starters were Chestnut, 52.5% Bay family and 17.5% Black.
 * New ruling (Q-DESK-682 B): the home studbook (ANCPCPP, 39,354 coat-recorded entries, MDPI Animals 2025, Fig. 2B)
 * shows visible Chestnut rising from about 25-30% of 1970s registrations to nearly 75% by 2020. The research shows
 * Chestnut too rare, so it takes one 5-point step, never the quoted 75%: e/e 0.30 -> 0.35. The 0.05 comes from the
 * Bay and Black families in proportion (E/e 0.42 -> 0.39, E/E 0.28 -> 0.26): about 35% Chestnut, 48.75% Bay family,
 * 16.25% Black. Agouti (so the derived mean 543), Cream, Dun, Grey, Roan, markings and modifiers do not move.
 * Documented cost: the shares stay well short of the recent recorded Chestnut majority; later steps await Stacey
 * (the 75% figure is one country and era, so no universal number is set).
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream. Tolerance 0.3
 * points is about 4.4 standard deviations of the sampling error; the same checks passed on 6 different seeds, worst
 * deviation 0.07 points. Expected values are hard-coded.
 *
 * Coverage table (fix round, Codex round-1214d; speed round, Codex fix 2). Every family with a shadeBias entry in the seed,
 * with its founder share (per cent of all starters, all coats of that family before masking). Percentages. "sd x" is the
 * tolerance divided by the sampling sd of the check, the smallest in the group. "Worst" is the largest deviation as a
 * fraction of the tolerance, over the final streams on this file's seeds and three other seed sets (none failed): 0.436 on
 * this file's seeds (Dark+Liver Chestnut), 0.491 at worst on another set.
 *
 * The plain coats (non-Grey, non-Cream, non-Roan, non-Dun) are measured in one stratum per base family: the real generator
 * and namer on the seed profile with the masks forced off (Grey g/g, Cream n/n, Roan rn/rn, any Dun except D/nd1) and the
 * Extension and Agouti loci restricted to that family at their own relative weights. A shade's share is then measured inside
 * the stratum, and the tolerance of 0.15 points of founders is scaled by the stratum's founder share, so every check is
 * still 0.15 points of all starters at the same sd multiple. The shares of the strata are 27.0048, 32.4996, 12.5385 and
 * 5.1153 per cent of founders (hand worked from the seed weights), and all four are asserted elsewhere in this file.
 *
 *   family (stream)                         founder share   stored shades checked                      rolls  tol   sd x
 *   Chestnut plain 27.0048 (stratum)        e/e forced      Light 30, Red 40, Dark+Liver 30 (in family)  140k   0.15  4.24
 *   Bay plain 32.4996 (stratum)             non-seal bay    Golden 30, Standard 40, Mahogany 30          195k   0.15  4.16
 *   Black plain 12.5385 (stratum)           a/a forced      Fading 50, Nonfading 50                       35k   0.15  4.48
 *   Seal Brown plain 5.1153 (stratum)       seal Agouti     each of 6 shades 1/6 of the family             4k   0.15  5.30
 *   Palomino 2.700   (under 5 per cent)     selectShade     Light 30, Golden 40, Dark 30                 1.8M   0.15  4.11
 *   Buckskin 3.223   (under 5 per cent)     selectShade     Buttermilk 30, Golden 40, Classic 30         1.8M   0.15  4.11
 *   Smoky Black 1.251 (under 5 per cent)    selectShade     standard 100 (one shade)                     1.8M   0.15  n/a
 *   Red Dun 1.118    (under 5 per cent)     selectShade     light 40, standard 30, dark 30               1.8M   0.15  4.11
 *   Bay Dun 1.344    (under 5 per cent)     selectShade     light 30, standard 40, dark 30               1.8M   0.15  4.11
 *   Grulla 0.517     (under 5 per cent)     selectShade     light, standard, mouse, slate, dark 20 each  1.8M   0.15  5.03
 *   Red Roan 1.157   (under 5 per cent)     selectShade     45.455 / 36.364 / 18.182                     1.8M   0.15  4.52
 *   Blue Roan 0.588  (under 5 per cent)     selectShade     light 40, standard 40, dark 20               1.8M   0.15  4.11
 *   Seal Brown modifiers, on the Seal Brown base with one allele forced on and the others at their own weights
 *     (one Cream 80k rolls, Dun D/nd1 40k, Roan Rn/rn 40k, two Creams 4k; the founder share is the share inside the stratum times the
 *     forced allele's seed weight 0.0879, 0.04, 0.04, 0.0021): Seal Brown Roan 3.6723 (tol 0.15, 27.4 sd), Seal Dun 3.2148 (0.15,
 *     18.9), Seal Buckskin 7.4528 (0.15, 13.4), Seal Brown Dunskin 0.3105 (tol 0.05, 8.9), Seal Perlino 0.1932 (tol 0.004, 4.4), all as per cent of Seal Brown
 *     founders. The constants are the analytic values (Dunskin is one Cream plus Dun without
 *     Roan, 0.0879 x 0.04 x 0.92 x 0.96; Seal Perlino is every horse with two Creams that is not Grey, 0.0021 x 0.92). Grey 8 per cent on the Seal Brown base is pooled over the three strata (160k
 *     rolls, tol 0.3, 4.42 sd).
 *   Grey 8, one Cream 8.79, Roan 4, Dun 4 per cent of founders (tol 0.3, at least 7.4 sd) and the Seal Brown 6.63 (tol 0.15, 4.25 sd)
 *     and Bay 42.12 (tol 0.3, 4.30 sd) family shares come from the genotypes of the 500,000-roll stream of the first block,
 *     which is now one stream shared by both blocks; its assertions and tolerances are untouched.
 *
 * Fail-before: the old seed (e/e 0.30, E/e 0.42, E/E 0.28) fails the Chestnut, family and plain-shade checks (the
 * base-family share check and the plain Chestnut, Bay and Black shade check among them).
 * The eight small families roll the engine's own selectShade 1.8M times on their coat name (Palomino and Buckskin on their
 * own shade names), and 5,000 real phenotype rolls of the same genotype prove the
 * engine reaches those coats and stores only those shades (the smallest share, 5 per cent, has 250 expected rolls).
 * Meta-test: "sizes every check at 4 sampling deviations or more" computes the sd multiple of every check from the same
 * named constants the assertions read (shareChecks, plainChecks, modifierChecks, shadeFamilies, stratumShare, shadeCap,
 * roll counts), so a target, tolerance or roll count cannot change without the meta-test seeing it, and fails under 4.
 * The Bay family share 48.75 is in shareChecks too. Chestnut 35 and Black 16.25 are
 * asserted again in the second block from the shared stream (4.4 and 5.7 sd at 0.3).
 * Seal Brown never-rolls: the namer produces 33 seal-brown modifier names; Seal Brown Roan, Seal Dun, Seal Buckskin,
 * Seal Brown Dunskin and Seal Perlino can roll, and each of the other 28 has its own never-rolls check on a 20,000-roll Seal Brown stream
 * of the whole real profile (plus the four modifier streams). A lockstep test enumerates the real namer and fails on a
 * name that is unlisted or stale; the seed's Silver, Champagne, Pearl, Mushroom and Cream alleles are also asserted literally.
 * Reduced-sensitivity trade made for runtime (Codex fix 2): the linked name/shade rolls per family are 5,000 (were 20,000),
 * so a very rare stray name is less likely to show there; the never-rolls streams above cover the Seal Brown names.
 * Runtime: measured in jest through the lock, jest wall time 87.6 s and 82.0 s (two runs, whole file, 52 tests, timeouts unchanged at 120 s and 150 s per hook). Before the speed round it measured 125.0 s and 139.4 s (two reviewer runs).
 * Seal Brown shade weights are 0.167 each (sum 1.002); the engine normalises, so the test uses exactly 1/6.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namedDilutedColor, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Peruvian Paso.txt');
const rolls = 500000;

// Statistical constants. Every statistical assertion in this file takes its target, tolerance and roll count from here,
// and the meta-test "sizes every check at 4 sampling deviations or more" iterates over exactly these constants, so no
// check can exist outside it. Percentages are per cent; tolerances are in percentage points.
const familyRolls = 1800000;
const chestnutRolls = 140000;
const bayRolls = 195000;
const blackRolls = 35000;
const sealRolls = 4000;
const creamRolls = 80000;
const twoCreamRolls = 4000;
const dunRolls = 40000;
const roanRolls = 40000;
const linkRolls = 5000;
const fullSealRolls = 20000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4;
// Sampling deviation, in percentage points, of a share of percent per cent over count rolls.
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
// Tolerance divided by the sampling deviation: how many standard deviations the check allows.
const deviationsInTolerance = (percent, count, tol) => tol / sampleDeviation(percent, count);
// Founder share (per cent of all starters) of each plain-coat stratum, hand worked from the seed weights.
const stratumShare = { chestnut: 27.0048, bay: 32.4996, black: 12.5385, seal: 5.1153 };
const stratumRolls = { chestnut: chestnutRolls, bay: bayRolls, black: blackRolls, seal: sealRolls };
const sealShadeShare = 100 / 6;
const plainChecks = [
  ['chestnut', ['Standard Chestnut'], 29],
  ['chestnut', ['Red Chestnut'], 32],
  ['chestnut', ['Light Chestnut'], 11],
  ['chestnut', ['Golden Chestnut'], 7],
  ['chestnut', ['Dark Chestnut', 'Liver Chestnut'], 21],
  ['bay', ['Golden Bay'], 8.9236],
  ['bay', ['Standard Bay'], 48.5841],
  ['bay', ['Mahogany Bay'], 15.8642],
  ['bay', ['Blood Bay'], 11.8981],
  ['bay', ['Copper Bay'], 8.9236],
  ['bay', ['Honey Bay'], 4.9576],
  ['bay', ['Wild Bay'], 0.8488],
  ['black', ['Fading Black'], 50],
  ['black', ['Nonfading Black'], 50],
];
// Seal Brown modifiers: [name, stream, expected per cent of Seal Brown founders, forced allele's seed weight, rolls, tolerance].
const modifierChecks = [
  ['Seal Brown Roan', 'roan', 3.6723, 0.04, roanRolls, 0.15],
  ['Seal Dun', 'dun', 3.2148, 0.04, dunRolls, 0.15],
  ['Seal Buckskin', 'cream', 7.4528, 0.0879, creamRolls, 0.15],
  ['Seal Brown Dunskin', 'cream', 0.3105, 0.0879, creamRolls, 0.05],
  ['Seal Perlino', 'twoCreams', 0.1932, 0.0021, twoCreamRolls, 0.004],
];
// Share checks on the genotype counts of the 500,000-roll stream of the first block, and the pooled Grey check on the
// Seal Brown streams: key -> { percent, tol (points), count (rolls) }.
const shareChecks = {
  chestnut: { percent: 35, tol: familyCap, count: rolls },
  black: { percent: 16.25, tol: familyCap, count: rolls },
  bayFamily: { percent: 48.75, tol: familyCap, count: rolls },
  bayOnly: { percent: 42.12, tol: familyCap, count: rolls },
  seal: { percent: 6.63, tol: shadeCap, count: rolls },
  grey: { percent: 8, tol: familyCap, count: rolls },
  cream: { percent: 8.79, tol: familyCap, count: rolls },
  twoCreams: { percent: 0.21, tol: 0.03, count: rolls },
  roan: { percent: 4, tol: familyCap, count: rolls },
  dun: { percent: 4, tol: familyCap, count: rolls },
  greyPooled: { percent: 8, tol: familyCap, count: creamRolls + dunRolls + roanRolls },
};
const pct = (count, total) => (count / total) * 100;
const within = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThan(tol);
// A share check against its shareChecks entry.
const withinShare = (actual, key) => within(actual, shareChecks[key].percent, shareChecks[key].tol);
// A plain-coat check inside a forced stratum: the share of the stratum, with the shadeCap point tolerance on the
// founders scaled by the stratum's own founder share (per cent), so it is the same shadeCap points of founders.
const stratumTolerance = family => (shadeCap / stratumShare[family]) * 100;

// Genotype counts of the 500,000-roll full-profile stream below, shared with the second block (one stream, not two).
const founders = { seal: 0, bayOnly: 0, chestnut: 0, black: 0 };
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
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

describe('Peruvian Paso coat colors (Equoria-ybnd1)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peruvian Paso.txt'));
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      founders[`G ${genotype.G_Gray}`] = (founders[`G ${genotype.G_Gray}`] ?? 0) + 1;
      founders[`Cr ${genotype.Cr_Cream}`] = (founders[`Cr ${genotype.Cr_Cream}`] ?? 0) + 1;
      founders[`Rn ${genotype.Rn_Roan}`] = (founders[`Rn ${genotype.Rn_Roan}`] ?? 0) + 1;
      founders[`D ${genotype.D_Dun}`] = (founders[`D ${genotype.D_Dun}`] ?? 0) + 1;
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
        if (genotype.A_Agouti === 'At/At' || genotype.A_Agouti === 'At/a') {
          founders.seal++;
        } else {
          founders.bayOnly++;
        }
      }
    }
    founders.chestnut = chestnut;
    founders.black = black;
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Peruvian Paso, and only listed genotypes roll', () => {
    expect(breedName).toBe('Peruvian Paso');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut in the Extension weights', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.39, 'E/E': 0.26 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('rolls Chestnut about 35% of starters (was 30%), never the quoted 75%', () => {
    withinShare(pct(chestnut, rolls), 'chestnut');
  });

  it('rolls the Bay family about 48.75% and Black about 16.25%, each one proportional share lower', () => {
    withinShare(pct(bayFamily, rolls), 'bayFamily');
    withinShare(pct(black, rolls), 'black');
  });

  it('leaves Agouti, the derived mean, the total of Cream carriers, Dun, Grey, Roan and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.1901,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.0019,
      'A+/a': 0.0036,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 541, status: 'derived' });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.91, 'n/Cr': 0.0879, 'Cr/Cr': 0.0021 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });
});

// Stored-shade and masked-coat checks (Equoria-ybnd1, Codex round-1214d). Every expected value in this file is a
// hard-coded constant worked out from the seed weights by hand, never read from the seed under test. Percentages are per
// cent. All statistical constants (targets, tolerances, roll counts) live in the block after the imports.
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the five
// the breed's Cream, Dun and Roan genes roll, and all the rest, which it has no gene for. The lockstep test keeps this
// complete, so a name added to the namer fails here until it is listed.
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
const nameLoci = ['G_Gray', 'Cr_Cream', 'E_Extension', 'A_Agouti', 'D_Dun', 'Rn_Roan'];
const onlyLoci = (source, loci) => ({
  ...source,
  allowedAlleles: Object.fromEntries(loci.map(locus => [locus, source.allowedAlleles[locus]])),
  alleleWeights: Object.fromEntries(loci.map(locus => [locus, source.alleleWeights[locus]])),
});
const sealShades = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// A plain coat rolls only on a non-Grey, non-Cream, non-Roan, non-Dun horse: 0.92 x 0.91 x 0.96 x 0.96 = 0.771566 of
// the family. Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin and Seal Perlino are the seal-base modifiers.
const baseGenotype = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
};
// One fixed genotype per shadeBias family. A family named by its shade (Palomino, Buckskin) is rolled through the real
// phenotype engine. A family that stores its shade (Smoky Black, the Duns, Grulla, the Roans) rolls the engine's own
// selectShade on its coat name, 1.8M times, and 20,000 engine rolls of the same genotype prove the engine reaches that
// coat and stores only those shades. The shares are within the family. Red Roan is 5:4:2 of 11 because the engine rounds a map of multiples of 0.05 to
// 10 slots (coatShade.mjs shadeSlots); the seed weights 0.45/0.35/0.20 therefore roll light 45.455, standard 36.364,
// dark 18.182. Documented cost: not changed here, a four-decimal Red Roan weight set would be a data edit for the owner.
const shadeFamilies = [
  {
    key: 'palomino',
    coat: 'Palomino',
    names: [
      'Light Palomino',
      'Golden Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    genotype: { E_Extension: 'e/e', Cr_Cream: 'n/Cr' },
    expected: { standard: 35, golden: 25, light: 15, dark: 12, chocolate: 8, isabella: 5 },
  },
  {
    key: 'buckskin',
    coat: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Golden Buckskin', 'Classic Buckskin', 'Copper Buckskin'],
    genotype: { Cr_Cream: 'n/Cr' },
    expected: { standard: 45, golden: 28, cream: 17, copper: 10 },
  },
  {
    key: 'smokyBlack',
    coat: 'Smoky Black',
    names: ['Smoky Black'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    expected: { standard: 100 },
  },
  {
    key: 'redDun',
    coat: 'Red Dun',
    names: ['Red Dun'],
    storesShade: true,
    genotype: { E_Extension: 'e/e', D_Dun: 'D/nd1' },
    expected: { light: 40, standard: 30, dark: 30 },
  },
  {
    key: 'bayDun',
    coat: 'Bay Dun',
    names: ['Bay Dun'],
    storesShade: true,
    genotype: { D_Dun: 'D/nd1' },
    expected: { light: 30, standard: 40, dark: 30 },
  },
  {
    key: 'grulla',
    coat: 'Grulla',
    names: ['Grulla'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', D_Dun: 'D/nd1' },
    expected: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    key: 'redRoan',
    coat: 'Red Roan',
    names: ['Red Roan'],
    storesShade: true,
    genotype: { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' },
    expected: { light: 500 / 11, standard: 400 / 11, dark: 200 / 11 },
  },
  {
    key: 'blueRoan',
    coat: 'Blue Roan',
    names: ['Blue Roan'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    expected: { light: 40, standard: 40, dark: 20 },
  },
];

describe('Peruvian Paso stored shades and masked coats (Equoria-ybnd1)', () => {
  let profile;
  // Plain coats: one forced stratum per base family (masks forced to the reference alleles, so every roll is a plain
  // coat of that family). Counts are of the stored colorName.
  const plain = { chestnut: new Map(), bay: new Map(), black: new Map(), seal: new Map() };
  const strata = { cream: new Map(), dun: new Map(), roan: new Map(), twoCreams: new Map() };
  const grey = { count: 0, rolls: 0 };
  let fullSealNames = new Map();
  const familyShares = new Map();
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const pick = (weights, keys) => Object.fromEntries(keys.map(key => [key, weights[key]]));
  const forcedProfile = overrides => {
    const forced = onlyLoci(profile, nameLoci);
    for (const [locus, weights] of Object.entries(overrides)) {
      forced.allowedAlleles[locus] = Object.keys(weights);
      forced.alleleWeights[locus] = weights;
    }
    return forced;
  };
  // The whole real profile (every locus, so Silver, Champagne, Pearl and Mushroom could roll if the seed allowed them)
  // with only the named loci replaced.
  const fullProfile = overrides => {
    const forced = {
      ...profile,
      allowedAlleles: { ...profile.allowedAlleles },
      alleleWeights: { ...profile.alleleWeights },
    };
    for (const [locus, weights] of Object.entries(overrides)) {
      forced.allowedAlleles[locus] = Object.keys(weights);
      forced.alleleWeights[locus] = weights;
    }
    return forced;
  };
  const rollNames = (forced, seed, count, onRoll) => {
    const rng = seededRng(seed);
    const names = new Map();
    for (let i = 0; i < count; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(forced, rng), forced, rng);
      bump(names, phenotype.colorName);
      if (onRoll) {
        onRoll(phenotype);
      }
    }
    return names;
  };

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peruvian Paso.txt'));
    const { E_Extension: extension, A_Agouti: agouti, D_Dun: dun } = profile.alleleWeights;
    // The generator gives the last listed pair whatever the weights leave short of 1, so a forced stream whose pairs
    // have different names needs weights that add up to 1.
    const whole = weights => {
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      return Object.fromEntries(Object.entries(weights).map(([pair, weight]) => [pair, weight / total]));
    };
    const notChestnut = pick(extension, ['E/e', 'E/E']);
    // Masks forced off: not Grey, not Cream, not Roan, not Dun (the other Dun genotypes keep their own weights).
    const unmasked = {
      G_Gray: { 'g/g': 1 },
      Cr_Cream: { 'n/n': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      D_Dun: pick(dun, ['nd1/nd1', 'nd1/nd2', 'nd2/nd2']),
    };

    // Plain coats of the four base families, each on its own seed, through the real generator and namer.
    plain.chestnut = rollNames(forcedProfile({ ...unmasked, E_Extension: { 'e/e': 1 } }), 20261931, chestnutRolls);
    plain.bay = rollNames(
      forcedProfile({
        ...unmasked,
        E_Extension: notChestnut,
        A_Agouti: whole(pick(agouti, ['A/a', 'A/A', 'A/At', 'A+/a', 'A+/A'])),
      }),
      20261932,
      bayRolls,
    );
    plain.black = rollNames(
      forcedProfile({ ...unmasked, E_Extension: notChestnut, A_Agouti: { 'a/a': 1 } }),
      20261933,
      blackRolls,
    );
    plain.seal = rollNames(
      forcedProfile({ ...unmasked, E_Extension: notChestnut, A_Agouti: pick(agouti, ['At/At', 'At/a']) }),
      20261934,
      sealRolls,
    );

    // Seal Brown modifiers: the Seal Brown base (Extension E/e or E/E, Agouti At/At or At/a) with Cream, Dun or Roan
    // forced on in turn (the others and Grey roll at their own weights). Grey is pooled over the three streams.
    const sealBase = { E_Extension: { 'E/e': 0.5, 'E/E': 0.5 }, A_Agouti: { 'At/At': 0.5, 'At/a': 0.5 } };
    const countGrey = phenotype => {
      grey.rolls++;
      if (phenotype.isGrey) {
        grey.count++;
      }
    };
    strata.cream = rollNames(forcedProfile({ ...sealBase, Cr_Cream: { 'n/Cr': 1 } }), 20261935, creamRolls, countGrey);
    strata.dun = rollNames(forcedProfile({ ...sealBase, D_Dun: { 'D/nd1': 1 } }), 20261936, dunRolls, countGrey);
    strata.roan = rollNames(forcedProfile({ ...sealBase, Rn_Roan: { 'Rn/rn': 1 } }), 20261937, roanRolls, countGrey);
    // Two Creams forced on; its Grey stays out of the pooled Grey check.
    strata.twoCreams = rollNames(forcedProfile({ ...sealBase, Cr_Cream: { 'Cr/Cr': 1 } }), 20261939, twoCreamRolls);

    // Never-rolls stream: the Seal Brown base on the whole real profile, every other locus at its own weights.
    fullSealNames = rollNames(fullProfile(sealBase), 20261938, fullSealRolls);

    // One stream per shadeBias family, each on its own seed.
    shadeFamilies.forEach((family, index) => {
      const genotype = { ...baseGenotype, ...family.genotype };
      const familyRng = seededRng(20261941 + index);
      const rolls = family.rolls ?? familyRolls;
      const counts = {};
      const linkedNames = new Map();
      const linkedShades = new Map();
      for (let i = 0; i < rolls; i++) {
        const shade = selectShade(family.coat, profile.shadeBias, 0, familyRng);
        counts[shade] = (counts[shade] ?? 0) + 1;
      }
      for (let i = 0; i < linkRolls; i++) {
        const phenotype = namedBreedPhenotype(genotype, profile, familyRng);
        bump(linkedNames, phenotype.colorName);
        bump(linkedShades, phenotype.shade);
      }
      familyShares.set(family.key, { counts: new Map(Object.entries(counts)), rolls, linkedNames, linkedShades });
    });
  }, 150000);

  const foundersPct = key => pct(founders[key] ?? 0, rolls);
  const inStratum = (names, group, expected, family) => {
    const total = [...names.values()].reduce((sum, count) => sum + count, 0);
    const count = group.reduce((sum, name) => sum + (names.get(name) ?? 0), 0);
    within(pct(count, total), expected, stratumTolerance(family));
  };

  it('rolls Grey, one Cream, two Creams, Roan and Dun at their own weights: 8, 8.79, 0.21, 4 and 4 per cent', () => {
    withinShare(foundersPct('G G/g'), 'grey');
    withinShare(pct(grey.count, grey.rolls), 'greyPooled');
    withinShare(foundersPct('Cr n/Cr'), 'cream');
    withinShare(foundersPct('Cr Cr/Cr'), 'twoCreams');
    withinShare(foundersPct('Rn Rn/rn'), 'roan');
    withinShare(foundersPct('D D/nd1'), 'dun');
    expect(founders['G G/G']).toBeUndefined();
  });

  it('rolls the base families at 35 Chestnut, 42.12 Bay, 16.25 Black and 6.63 Seal Brown per cent of founders', () => {
    withinShare(pct(founders.chestnut, rolls), 'chestnut');
    withinShare(pct(founders.black, rolls), 'black');
    withinShare(pct(founders.seal, rolls), 'seal');
    withinShare(pct(founders.bayOnly ?? 0, rolls), 'bayOnly');
  });

  it('plain Chestnut, Bay and Black shades of the whole breed at 0.15 points of founders (non-Grey, non-Cream, non-Roan, non-Dun)', () => {
    // Stratum founder shares (per cent): Chestnut 27.0048, Bay 32.4996, Black 12.5385, Seal Brown 5.1153.
    for (const [family, group, expected] of plainChecks) {
      inStratum(plain[family], group, expected, family);
    }
    const allowed = {
      chestnut: [
        'Light Chestnut',
        'Red Chestnut',
        'Dark Chestnut',
        'Liver Chestnut',
        'Standard Chestnut',
        'Golden Chestnut',
      ],
      bay: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
      black: ['Fading Black', 'Nonfading Black'],
      seal: sealShades,
    };
    for (const [family, names] of Object.entries(allowed)) {
      expect([...plain[family].keys()].every(name => names.includes(name))).toBe(true);
    }
  });

  it('each of the six plain Seal Brown shades is one sixth of the plain family, 0.8526 per cent of founders', () => {
    for (const shade of sealShades) {
      expect(plain.seal.has(shade)).toBe(true);
      inStratum(plain.seal, [shade], sealShadeShare, 'seal');
    }
  });

  it('names each seal-brown modifier: Seal Brown Roan 3.6723, Seal Dun 3.2148, Seal Buckskin 7.4528, Dunskin 0.3105, Seal Perlino 0.1932 of founders', () => {
    // Per cent of Seal Brown founders, measured inside the stratum whose forced allele has the stated weight.
    const share = (names, name, weight) => {
      const total = [...names.values()].reduce((sum, count) => sum + count, 0);
      return pct(names.get(name) ?? 0, total) * weight;
    };
    for (const [name, stream, expected, weight, , tol] of modifierChecks) {
      within(share(strata[stream], name, weight), expected, tol);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade), 0.3 (family), 0.05 (Dunskin), 0.03 (two Creams) or 0.004 (Seal Perlino) point tolerance', () => {
    const multiples = [
      ...Object.entries(shareChecks).map(([key, { percent, tol, count }]) => [
        key,
        deviationsInTolerance(percent, count, tol),
      ]),
      ...plainChecks.map(([family, group, expected]) => [
        `${family} ${group.join('+')}`,
        deviationsInTolerance(expected, stratumRolls[family], stratumTolerance(family)),
      ]),
      [
        'Seal Brown plain shade (one sixth)',
        deviationsInTolerance(sealShadeShare, sealRolls, stratumTolerance('seal')),
      ],
      ...modifierChecks.map(([name, , expected, weight, count, tol]) => [
        name,
        deviationsInTolerance(expected / weight, count, tol / weight),
      ]),
      ...shadeFamilies.flatMap(family =>
        Object.entries(family.expected).map(([name, percent]) => [
          `${family.key} ${name}`,
          deviationsInTolerance(percent, family.rolls ?? familyRolls, shadeCap),
        ]),
      ),
    ];
    expect(sigmas).toBe(4);
    expect(multiples.filter(([, multiple]) => multiple < sigmas)).toEqual([]);
  });

  it('allows only the loci and alleles the seed owner approved: no Silver, Champagne, Pearl or Mushroom', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n']);
    expect(profile.allowedAlleles.MFSD12_Mushroom).toEqual(['N/N']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Sdp_Snowdrop).toBeUndefined();
    expect(profile.allowedAlleles.Sun_Sunshine).toBeUndefined();
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    const rolled = [fullSealNames, ...Object.values(strata)].some(names => names.has(name));
    expect([name, rolled]).toEqual([name, false]);
  });

  it('rolls the seal brown modifiers it does have by their own names on the whole real profile', () => {
    expect(rollingSealModifierNames).toEqual(modifierChecks.map(([name]) => name));
    for (const name of ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Perlino']) {
      expect([name, fullSealNames.has(name)]).toEqual([name, true]);
    }
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    let notSealBase = 0;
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
                        if (getBaseColor(genotype) !== 'sealBrown') {
                          notSealBase++;
                        }
                        named.add(namedDilutedColor(genotype, roanShows));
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
    expect(notSealBase).toBe(0);
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  for (const family of shadeFamilies) {
    it(`${family.key} stored shades at 0.15 points inside the family: ${Object.keys(family.expected).join(', ')}`, () => {
      const { counts, rolls, linkedNames, linkedShades } = familyShares.get(family.key);
      expect([...linkedNames.keys()].sort()).toEqual([...family.names].sort());
      if (family.storesShade) {
        expect([...linkedShades.keys()].sort()).toEqual(Object.keys(family.expected).sort());
      }
      expect([...counts.keys()].sort()).toEqual(Object.keys(family.expected).sort());
      for (const [name, expected] of Object.entries(family.expected)) {
        within(pct(counts.get(name) ?? 0, rolls), expected, shadeCap);
      }
    });
  }

  it('documented cost: the seed shade weights stay as approved, only the engine rounding shows in Red Roan', () => {
    expect(profile.shadeBias['Red Roan']).toEqual({ light: 0.45, standard: 0.35, dark: 0.2 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias['Blue Roan']).toEqual({ light: 0.4, standard: 0.4, dark: 0.2 });
    expect(profile.shadeBias['Smoky Black']).toEqual({ standard: 1 });
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });
});
