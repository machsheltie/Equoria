/**
 * Freiberger founder colors (Equoria-8iuxn, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): A_Agouti a/a 0.20, A/a 0.36, A/A 0.224, A/At 0.112, At/At 0.014, At/a 0.09; E_Extension
 * e/e 0.35, E/e 0.42, E/E 0.23; derived bayBlackDistribution mean 541. Founder shares then: Chestnut 35%, true Black 13%
 * (0.65 x 0.20), Seal Brown 6.76%, Bay 45.24%, so visible Bay (Bay plus Seal Brown) 52%.
 * New contract: a/a 0.123, A/a 0.4216, At/a 0.1054 (A/A, A/At and At/At unchanged; A/a and At/a keep the 0.8/0.2 split every
 * bay breed holds, Q-DESK-672; A/A, A/At and At/At keep 0.64/0.32/0.04), mean 541 -> 539. Founder shares now: Chestnut
 * 35%, true Black 7.995%, Seal Brown 7.761%, Bay 49.244%, so visible Bay 57.005%.
 * Evidence: Federici et al. 2015 (Schweizer Archiv fuer Tierheilkunde 157(7):391-398), 974 purebred 3-year-old
 * Freibergers at the 2009 association field and station tests: 62.8% brown (bay), 34.7% chestnut, 0.8% black. The game's
 * Chestnut already matches; Black (13%) is too common and Bay (52%) too rare. Per Q-DESK-682 B the move follows the research
 * direction only, one 5-point step of visible Black (13% -> 8%), never to the quoted 0.8%; the freed points go to the Bay
 * family. Chestnut, E_Extension, modifiers and shades do not move.
 * Leg white later moved 0.40 -> 0.45 (Equoria-o2tnd, Q-DESK-967 A); freibergerMarkings.integration.test.mjs rolls it.
 *
 * Colors by name: Chestnut shades, Black shades, Bay shades and six Seal Brown shades. The profile has no gene for Grey,
 * Roan, Cream, Silver, Champagne, a pattern or white, and Dun is nd only, so none of them rolls; every Seal Brown modifier
 * name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 *
 * Every expected share is a hard-coded percent of the whole breed, worked by hand from the weights (E_ 0.65; Chestnut and Bay
 * shades split 0.4/0.3/0.3, Black 0.5/0.5, Seal Brown 1/6) and never read from the seed. A tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a shade and 0.3 for a family, so every check measures 4.20 sampling
 * deviations (by script, limit / deviation). The three genotype shares use a fixed 0.3 points (7.31, 12.85 and 7.04 deviations).
 * The seed's four shade weight maps are also pinned exactly.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; all on the one whole-breed stream of
 * 1.35M rolls, seed 20261301; rolls and tolerances in points, all measured; "worst other" is the largest deviation in
 * sampling deviations of any check over five other seeds, offsets 11, 22, 33, 44 and 55 added to the seed, against a limit of
 * 4.20; the committed seed itself peaks at 2.58, Sealskin):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Chestnut            35.0000%       whole-breed shade, 3 shades (1.35M)   0.1108-0.1254   4.20         2.43
 *                                      whole-breed family (1.35M)            0.1724          4.20
 *   Bay                 49.2440%       whole-breed shade, 3 shades (1.35M)   0.1283-0.1438   4.20
 *                                      whole-breed family (1.35M)            0.1807          4.20
 *   Seal Brown           7.7610%       whole-breed shade, 7 names (1.35M)    0.0378          4.20
 *                                      whole-breed family (1.35M)            0.0967          4.20
 *   Black                7.9950%       whole-breed shade, 2 shades (1.35M)   0.0708          4.20
 *                                      whole-breed family (1.35M)            0.0980          4.20
 * No family is under 5% of founders (Seal Brown, the smallest, is 7.761% and its six names are 1.2935% each, checked to
 * 0.0378 points, so halving or doubling it fails), so no forced-loci stream is needed. A weight of A_Agouti moved by 0.05
 * moves true Black by 3.25 points, more than 100 deviations of the 0.3 point genotype check.
 * Seed: whole-breed stream 20261301 (a fixed arbitrary value, never picked until a test passed; five other seeds were tried
 * by scratch script and all checks passed on each). Runtime about 50 s whole file (beforeAll timeout about 2x measured).
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves visible Bay (Bay plus Seal Brown) at 57.005% against 62.8%
 * brown in the 2009 counts, Black at 7.995% against 0.8%, and Chestnut at 35% against 34.7%; further steps await Stacey's
 * answer.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * One rare white pattern gene (Equoria-5faem, Q-DESK-681 A; authorises changing this test). Old contract: no gene for
 * white, so no white horse rolls. New contract: W1/w 0.005 beside W20/w 0.005 (which names no coat), so 0.5% of horses are
 * Dominant White. White hides every other coat and the genes are independent, so every other name and family keeps exactly
 * 99.5% of the share it had. The tables below still hold the shares of the horses that are not white. No tolerance moved.
 * Since Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors) a fifth of the W20 carriers have two copies,
 * which name no coat either.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Freiberger.txt');
const tolerance = 0.003;
const shadeRolls = 1350000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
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
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
// Every name the namer gives a seal brown base with a modifier the Freiberger profile has no gene for (Seal Brown Roan
// needs Rn, which the breed lacks).
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
// Equoria-8iuxn: percent of the whole breed, hard-coded (see the header for the arithmetic).
// Equoria-5faem: these are percent of the horses that are not white; shadeTargets below turns them into the whole breed.
const notWhite = 0.995;
const ofWholeBreed = target => ({ ...target, percent: target.percent * notWhite });
const coloredShadeTargets = [
  { names: ['Standard Bay'], percent: 23.9239 },
  { names: ['Golden Bay'], percent: 4.3942 },
  { names: ['Mahogany Bay'], percent: 7.8119 },
  { names: ['Blood Bay'], percent: 5.8589 },
  { names: ['Copper Bay'], percent: 4.3942 },
  { names: ['Honey Bay'], percent: 2.4412 },
  { names: ['Wild Bay'], percent: 0.4196 },
  { names: ['Red Chestnut'], percent: 11.2 },
  { names: ['Light Chestnut'], percent: 3.85 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 7.35 },
  { names: ['Standard Chestnut'], percent: 10.15 },
  { names: ['Golden Chestnut'], percent: 2.45 },
  { names: ['Nonfading Black'], percent: 3.9975 },
  { names: ['Fading Black'], percent: 3.9975 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2935 })),
];
const shadeTargets = [...coloredShadeTargets.map(ofWholeBreed), { names: ['Dominant White'], percent: 0.5 }];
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
    percent: 35,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 49.244,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.761 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 7.995 },
].map(ofWholeBreed);

describe('Freiberger coat colors (Equoria-8iuxn)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Freiberger.txt'));
    const shadeRng = seededRng(20261301);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Freiberger, and only listed genotypes roll', () => {
    expect(breedName).toBe('Freiberger');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Black (Agouti) toward Bay and leaves Chestnut and the other loci where they were', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.123,
      'A/a': 0.4174,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.1054,
      'A+/A': 0.0022,
      'A+/a': 0.0042,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 537, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // Both bay splits the owner ruling keeps (Q-DESK-672), by cross-multiplication: A/a : At/a = 0.8 : 0.2 and
    // A/A : A/At : At/At = 0.64 : 0.32 : 0.04. Wild Bay's A+ pairs count with the plain A pair they came from.
    const w = profile.alleleWeights.A_Agouti;
    expect((w['A/a'] + w['A+/a']) * 0.2).toBeCloseTo(w['At/a'] * 0.8, 10);
    expect((w['A/A'] + w['A+/A']) * 0.32).toBeCloseTo(w['A/At'] * 0.64, 10);
    expect((w['A/A'] + w['A+/A']) * 0.04).toBeCloseTo(w['At/At'] * 0.64, 10);
  });

  it('keeps the four shade weight maps exactly as the seed states them', () => {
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
    });
  });

  it('rolls Chestnut about 35% (unchanged), true Black about 8% (was 13%) and the Bay family about 57% (was 52%)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.35)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.07995)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.57005)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Grey, Roan, Dun, Cream, Silver, Champagne or pattern, and one white name', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...[35, 7.995, 57.005].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Grey, Roan, Dun and modifiers unchanged, with the markings the seed states', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.3,
      pastern: 0.28,
      sock: 0.24,
      stocking: 0.18,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.15, pangare: 0.08, rabicano: 0.05 });
  });

  it('documents what the one step leaves short of the Federici et al. 2015 counts (constants only, Q-DESK-682 B)', () => {
    const researchBrownBay = 62.8;
    const researchChestnut = 34.7;
    const researchBlack = 0.8;
    const fittedVisibleBay = 49.244 + 7.761;
    const fittedChestnut = 35;
    const fittedBlack = 7.995;
    expect(fittedVisibleBay).toBeCloseTo(57.005, 3);
    expect(researchBrownBay - fittedVisibleBay).toBeGreaterThan(5);
    expect(fittedBlack).toBeGreaterThan(researchBlack);
    expect(Math.abs(fittedChestnut - researchChestnut)).toBeLessThan(1);
  });
});
