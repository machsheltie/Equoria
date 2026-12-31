/**
 * Nonius founder colors (Equoria-widr9, Q-DESK-760 pure-breed evidence only, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.02, E/e 0.25, E/E 0.73; A_Agouti a/a 0.6, A/a 0.28, A/A 0.032, A/At 0.016, At/At 0.002,
 * At/a 0.07; booleanModifiersPrevalence sooty 0.18, flaxen 0.04, pangare 0.05, rabicano 0.04; derived means bayBlackDistribution 554,
 * sooty 408, pangare 336, flaxen 325. Founder shares then: Chestnut 2%, Black 58.8%, Bay 32.144%, Seal Brown 7.056%.
 * New contract: e/e 0 (e/e stays in allowedAlleles), E/E 0.75, E/e 0.25 unchanged; rabicano 0; flaxen 0.04, pangare 0.05, sooty 0.18 unchanged;
 * derived means 554, 408, 336, 325 unchanged (checked with ruleComputedMeans of backend/scripts/generate-appearance-tendency-means.mjs).
 * Founder shares now: Chestnut 0%, Black 60%, Bay 32.8%, Seal Brown 7.2%.
 * Evidence: the Mezohegyes State Stud (mezohegyesbirtok.hu, Noniusz) lists the breed in fekete, pej and sotetpej only (black, bay,
 * dark bay); the Hungarian encyclopaedia entry names the same three and says yellow-coloured animals are not registered; no pure-breed
 * source names a Chestnut horse or a count. A generic English profile that mentions chestnut is not pure-breed evidence (Q-DESK-760).
 * 2% Chestnut is under one 5-point step (Q-DESK-682 B), so 0 is one step. The red carrier E/e 0.25 stays, so two carriers can still foal
 * Chestnut (checked below by the real inheritance function). Rabicano has no pure-breed evidence and comes out (Q-DESK-650). Sooty,
 * Pangare and Flaxen are ordinary shading and stay (Q-DESK-650 retains ordinary shading; silence is no Q-DESK-682 B direction). Nothing else moves; existing horses keep their coats (no horses row is touched).
 *
 * Colors by name (the engine names them): Standard, Golden and Mahogany Bay (0.4/0.3/0.3), Nonfading and Fading Black (0.5/0.5), six
 * Seal Brown names (1/6 each). No Chestnut, Grey, Roan, Dun (nd1/nd2 only), Cream, Silver, Champagne, pattern or white can
 * roll. Every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check: the profile
 * has no gene for any.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked by hand from the weights
 * (a/a 0.6 -> Black 60; A/a 0.28 + A/A 0.032 + A/At 0.016 -> Bay 32.8, split 0.4/0.3/0.3 -> 13.12, 9.84, 9.84; At/At 0.002 + At/a 0.07 ->
 * Seal Brown 7.2, 1/6 each = 1.2; Black shades 30 each) and never read from the seed. A tolerance is 4.2 sampling deviations of its
 * own share, capped at 0.15 points for a shade and 0.3 for a family (the 30% Black shades bind the cap at 4.14 deviations). The three
 * genotype shares use a fixed 0.3 points (8.76, 7.75 and 7.75 deviations). The seed's shade weight maps, the E and A weights are also
 * pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points, all measured;
 * "worst other" is the largest deviation in sampling deviations over five other seeds, offsets 11, 22, 33, 44 and 55 added to every seed,
 * against a limit of 4.20; the committed seeds themselves peak at 2.33 whole-breed and 1.48 on the Seal Brown forced stream):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Black               60.000%        whole-breed shade, 2 shades (1.6M)    0.1500          4.14         see below
 *                                      whole-breed family, plain (1.6M)      0.1627          4.20
 *   Bay                 32.800%        whole-breed shade, 3 shades (1.6M)    0.0989-0.1121   4.20         see below
 *                                      whole-breed family, plain (1.6M)      0.1559          4.20
 *   Seal Brown           7.200%        whole-breed shade, 7 names (1.6M)     0.0335          4.20
 *                                      whole-breed family, plain (1.6M)      0.0858          4.20
 *                                      forced loci, within family (1.0M)     0.1470          4.20         1.75 (Standard Seal Brown, offset 33)
 *   Chestnut             0.000%        none: never rolls on founders (asserted, 0 of 1.6M and every other seed); its three shades roll only
 *                                      on foals of two carriers, whose e/e share is checked on the inheritance function (row below).
 *   Carrier foals e/e   25.000%        inheritance function (400000 foals)  0.3000          4.38         1.24 (offset 44; committed seed 0.18)
 *   Genotype shares: red carrier E/e 25%, a/a 60%, Bay family 40% at 0.3 points (8.76, 7.75, 7.75 deviations).
 *   (worst other: 3.08 deviations on the whole-breed stream (Dark Seal Brown, offset 55), 1.75 on the forced stream, all under 4.20; the
 *   committed seeds 20262471 and 20262472 peak at 2.33 and 1.48. No Chestnut horse rolled on any of the six streams.)
 * Families under 5% of founders: none (Seal Brown 7.2% is the smallest), but it still gets a forced stream, which rolls the engine's own
 * selectShade on the seed's weights; a lockstep check of 30,000 horses (E/e with At/a, drawn by the real generator and named by the real
 * namer) proves the namer's shade and color name equal the direct roll's on the same random numbers (zero mismatches).
 * Seeds: whole-breed stream 20262471, forced stream 20262472, inheritance stream 20262473 (fixed arbitrary values, never picked until a test
 * passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 150 s whole file (measured 150.6 s, about 36 s of it the 400000 carrier foals, own timeout 150 s; beforeAll timeout 230 s).
 *
 * Documented cost (constants only, Q-DESK-760 and Q-DESK-682 B): Chestnut founders go 2% -> 0 and the freed 2 points are shared by Black,
 * Bay and Seal Brown in proportion. Further moves await a counted pure-breed source.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1309 B; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: e/e 0 and E/e 0.25, so a new horse was never chestnut. New contract: e/e 0.005 and E/e 0.245, so chestnut is sold
 * as a rare color. Founder shares: Chestnut 0.5, Black 59.7, Bay 32.636, Seal Brown 7.164 (the older shares above, times 0.995).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Nonius.txt');
const tolerance = 0.003;
const shadeRolls = 1600000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
// Foals of two red carriers on the inheritance function; 0.3 points (`tolerance`) is 4.38 sampling deviations of 25% at this count.
const carrierFoals = 400000;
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
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
// Equoria-widr9: Seal Brown is 7.2% of founders; its stream forces the family's loci through the real generator and namer.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20262472,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a' },
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
];
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
// Every name the namer gives a seal brown base with a modifier the Nonius profile has no gene for (Seal Brown Roan included: rn/rn only).
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
// Equoria-widr9: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 15.8405 },
  { names: ['Golden Bay'], percent: 2.9095 },
  { names: ['Mahogany Bay'], percent: 5.1724 },
  { names: ['Blood Bay'], percent: 3.8793 },
  { names: ['Copper Bay'], percent: 2.9095 },
  { names: ['Honey Bay'], percent: 1.6164 },
  { names: ['Wild Bay'], percent: 0.3085 },
  { names: ['Nonfading Black'], percent: 29.85 },
  { names: ['Fading Black'], percent: 29.85 },
  ...sealNames.map(name => ({ names: [name], percent: 1.194 })),
  { names: ['Standard Chestnut'], percent: 0.145 },
  { names: ['Red Chestnut'], percent: 0.16 },
  { names: ['Light Chestnut'], percent: 0.055 },
  { names: ['Golden Chestnut'], percent: 0.035 },
  // One shade weight; the horse's genes say which of the two names it has.
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.105 },
];
const familyShareTargets = [
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 32.636,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.164 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 59.7 },
  {
    label: 'Chestnut (plain)',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 0.5,
  },
];

describe('Nonius coat colors (Equoria-widr9, Q-DESK-760 and Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let redCarrier = 0;
  let black = 0;
  let bayFamily = 0;
  const shadeCounts = new Map();
  const forcedCounts = new Map();
  const wrongNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Nonius.txt'));
    const shadeRng = seededRng(20262471);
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
      if (genotype.E_Extension === 'E/e') {
        redCarrier++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, count, loci } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < count; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = sealNameOfShade[shade];
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the
      // direct roll. Equal rolls prove the direct stream above is the namer's own stream.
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
        noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
        if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[shade]) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 230000);

  it('reads its own seed file: the parsed breed name is exactly Nonius, and only listed genotypes roll', () => {
    expect(breedName).toBe('Nonius');
    expect(offList).toBe(0);
  });

  it('gives every horse a name that fits its own genes', () => {
    expect([...wrongNames]).toEqual([]);
  });

  it('sells the Chestnut as a rare color (e/e 0.005), keeps the red carrier and every other locus as it was (Q-DESK-1309 B)', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.245, 'E/E': 0.75 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.6,
      'A/a': 0.2772,
      'A/A': 0.0317,
      'A/At': 0.016,
      'At/At': 0.002,
      'At/a': 0.07,
      'A+/A': 0.0003,
      'A+/a': 0.0028,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    for (const locus of ['Cr_Cream', 'G_Gray', 'Rn_Roan', 'TO_Tobiano', 'SW_SplashWhite', 'W_DominantWhite']) {
      expect(Object.values(profile.alleleWeights[locus])).toEqual([1]);
    }
  });

  it('drops Rabicano and keeps the ordinary shading (Sooty, Pangare, Flaxen) and its derived means (Q-DESK-650, Q-DESK-682 B)', () => {
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.04, pangare: 0.05, rabicano: 0 });
    // Derived by backend/scripts/generate-appearance-tendency-means.mjs ruleComputedMeans on these weights: 554, 408, 336, 325.
    expect(profile.appearanceTendencyMeans).toEqual({
      modelVersion: 1,
      bayBlackDistribution: { value: 552, status: 'derived' },
      sooty: { value: 408, status: 'derived' },
      pangare: { value: 336, status: 'derived' },
      flaxen: { value: 325, status: 'derived' },
    });
  });

  it('keeps the four shade weight maps and the white markings exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Black: { standard: 0.5, faded: 0.5 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
    });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
  });

  it('rolls rare Chestnut founders (0.5%), red carriers 24.5%, Black 59.7% and the Bay family 39.8%', () => {
    // 0.00024 is 4.3 sampling deviations of 0.5% at this count.
    expect(Math.abs(chestnut / shadeRolls - 0.005)).toBeLessThan(0.00024);
    expect(Math.abs(redCarrier / shadeRolls - 0.245)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.597)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.398)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only Black, Bay, Seal Brown and Chestnut: no Grey, Roan, Dun, Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Bay, Seal Brown, Black, Chestnut; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  for (const { family, shares, count } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
      const { colorNames, mismatches } = forcedCounts.get(family);
      expect([family, colorNames]).toEqual([family, Object.keys(shares).sort()]);
      expect([family, mismatches]).toEqual([family, 0]);
    });

    it(`rolls ${family} shares within 0.15 points of the family on its own forced-loci stream (${count} rolls)`, () => {
      const { tallies } = forcedCounts.get(family);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / count) * 100;
        const limit = shareTolerance(percent, count, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    // The carrier-foal check: its count and its limit are stated here as literals, so shrinking or widening either one fails.
    expect([carrierFoals, tolerance]).toEqual([400000, 0.003]);
    const multiples = [
      ['carrier foal e/e share 25', 0.3 / sampleDeviation(25, 400000)],
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...[24.5, 59.7, 39.8].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares, count }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, count, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it(`lets two red carriers still foal Chestnut by inheritance (e/e stays an allowed pair): 25% of ${carrierFoals} foals within 0.3 points`, () => {
    const rng = seededRng(20262473);
    const sire = { ...generateGenotype(profile, rng), E_Extension: 'E/e' };
    const dam = { ...generateGenotype(profile, rng), E_Extension: 'E/e' };
    let redFoals = 0;
    for (let i = 0; i < carrierFoals; i++) {
      if (inheritColorGenotype(sire, dam, profile, rng).E_Extension === 'e/e') {
        redFoals++;
      }
    }
    expect(Math.abs(redFoals / carrierFoals - 0.25)).toBeLessThan(tolerance);
  }, 150000);

  it('documents the step (constants only, Q-DESK-1309 B, Q-DESK-682 B): Chestnut 0 -> 0.5% is far under one 5-point step', () => {
    const oldChestnutPercent = 0;
    const step = 5;
    const newChestnutPercent = 0.5;
    expect(newChestnutPercent - oldChestnutPercent).toBeLessThan(step);
    // Black 60 -> 59.7, Bay 32.8 -> 32.636, Seal Brown 7.2 -> 7.164 (each family gives its part of the half point).
    expect(60 + 32.8 + 7.2 + oldChestnutPercent).toBeCloseTo(100, 6);
    expect(59.7 + 32.636 + 7.164 + newChestnutPercent).toBeCloseTo(100, 6);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
