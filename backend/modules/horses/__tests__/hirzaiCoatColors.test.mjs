/**
 * Hirzai founder colors (Equoria-1xgtn, Q-DESK-682 B and Q-DESK-783 A). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Grey carriers 30% (G/g 0.25, G/G 0.05), Sabino 1 carriers 45% (SB1/n 0.30, SB1/SB1
 * 0.15, n/n 0.55). New ruling: Dot's audit (FAO Watch List, Pakistan profile p. 152: the Balochistan Hirzai is a grey or
 * white-looking light horse; no breed cohort or incidence table supports 45% of founders carrying Sabino 1) shows Grey
 * too rare and Sabino 1 too common. One 5-point step each way, never to a quoted number: Grey carriers 30% -> 35%
 * (g/g 0.70 -> 0.65, G/g 0.25 -> 0.30, G/G stays 0.05); Sabino 1 carriers 45% -> 40%, all of it from the two-copy
 * share (SB1/SB1 0.15 -> 0.10, SB1/n stays 0.30, n/n 0.55 -> 0.60). The white-marking step is the Q-DESK-783 A kind
 * (research shows white smaller than ours, lower it one small step); ordinary face and leg markings, modifiers and every
 * other locus do not move, and Sabino 1 shows in the markings, not in the coat name. Grey already led narrowly before
 * (30% against a Bay family of 29.5%); after the step it leads clearly (35% against 27.37%). The derived
 * bayBlackDistribution mean does not move (E and A weights are untouched).
 *
 * Colors by name (the engine names them; grey hides everything under it): Chestnut shades, Black shades, Bay shades,
 * six Seal Brown shades and six Grey names that a new horse rolls. No Cream, Dun (nd only), Roan, Silver, Champagne,
 * pattern or white coat can roll. Every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check; the profile has no gene for any of them.
 *
 * Shade families (every family with a shadeBias entry in the seed, listed by script: Chestnut, Bay, Seal Brown, Black).
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), derived from
 * the new weights (non-grey 0.65; E 0.32/0.42/0.26; A a/a 0.28, seal brown At/At + At/a 0.1008; shade splits 0.4/0.3/0.3
 * Bay and Chestnut, 0.5/0.5 Black, 1/6 Seal Brown) and, for the six grey names, enumerated over all 324 grey genotypes
 * of E, A, D, G and Sabino 1 through the real namer's genotype hash; never read from the seed. Every shade and family
 * tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade and 0.3 for a family. The
 * genotype shares use a fixed 0.3 points. The seed's four shade weight maps are also pinned exactly.
 *
 * Coverage table (rolls; tolerances in points, every number measured by script; "worst other" is the largest deviation in
 * sampling deviations over six other seeds, offsets 11, 22, 33, 44, 55 and 66 added to every seed, and the same
 * script's offset 0, against a limit of 4.2 deviations):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Chestnut            20.8000%       whole-breed shade, 3 shades (1.0M)    0.1016-0.1160   4.20         2.80 (all shades)
 *                                      whole-breed family, plain (1.0M)      0.1705          4.20         1.79 (all families)
 *   Bay                 27.3686%       whole-breed shade, 3 shades (1.0M)    0.1153-0.1311   4.20         2.80 (all shades)
 *                                      whole-breed family, plain (1.0M)      0.1873          4.20         1.79 (all families)
 *   Seal Brown           4.4554%       whole-breed shade, 7 names (1.0M)     0.0334          4.20         2.80 (all shades)
 *                                      whole-breed family, plain (1.0M)      0.0867          4.20         1.79 (all families)
 *                                      forced loci, within family (1.0M)     0.1470          4.20         2.30
 *   Black               12.3760%       whole-breed shade, 2 shades (1.0M)    0.1012          4.20         2.80 (all shades)
 *                                      whole-breed family, plain (1.0M)      0.1383          4.20         1.79 (all families)
 *   (no shadeBias entry) Grey 35.0000%: six names 0.0670-0.1217, 4.20, 2.80 (all shades); family 0.2003, 4.20, 1.79.
 *   Genotype shares on the same 1.0M stream, fixed 0.3 points: Chestnut carriers (e/e) 32% 6.43 deviations, Black
 *   genotypes 19.04% 7.64, Bay family genotypes 48.96% 6.00, Grey carriers 35% 6.29, Sabino 1 carriers 40% 6.12, one
 *   copy 30% 6.55, two copies 10% 10.00; worst other-seed deviation 1.79.
 * Families under 5% of founders: Seal Brown only (4.4554%); it gets the whole-breed checks and a forced stream (E/e with
 * At/a, g/g, rn/rn) that checks the six names within the family at 0.147 points. Its shades come from the engine's own
 * selectShade on the seed's weights; a lockstep check of 30,000 horses, each drawn by the real generator with the loci
 * forced and named by the real namer, proves the namer's shade and name equal the direct roll's on the same random
 * numbers (zero mismatches). The six names roll 1/6 each (16.6667% of the family). Seeds: whole-breed stream 20261251,
 * forced stream 20261252 (arbitrary, fixed before any run; none was chosen to pass). All seven seed offsets passed; the
 * worst deviation anywhere was 2.80 sampling deviations (a shade share) against its limit of 4.20.
 *
 * Documented cost: the real breed's color frequencies are unpublished; one step is the most the audit's evidence
 * supports (Q-DESK-682 B), so Grey may still be rarer than the source's wording suggests; later steps await Stacey.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hirzai.txt');
const tolerance = 0.003;
const shadeRolls = 1000000;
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
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
// Seal Brown is 4.4554% of founders (under 5%): its own forced-loci stream checks the six names within the family.
const forcedStream = {
  family: 'Seal Brown',
  seed: 20261252,
  count: 1000000,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
  shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
};
const wholeSeed = 20261251;
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 13.2953 },
  { names: ['Golden Bay'], percent: 2.442 },
  { names: ['Mahogany Bay'], percent: 4.3413 },
  { names: ['Blood Bay'], percent: 3.256 },
  { names: ['Copper Bay'], percent: 2.442 },
  { names: ['Honey Bay'], percent: 1.3567 },
  { names: ['Wild Bay'], percent: 0.2355 },
  { names: ['Red Chestnut'], percent: 6.656 },
  { names: ['Light Chestnut'], percent: 2.288 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.368 },
  { names: ['Standard Chestnut'], percent: 6.032 },
  { names: ['Golden Chestnut'], percent: 1.456 },
  { names: ['Nonfading Black'], percent: 6.188 },
  { names: ['Fading Black'], percent: 6.188 },
  ...sealNames.map(name => ({ names: [name], percent: 0.7426 })),
  { names: ['Dapple Grey'], percent: 7.7778 },
  { names: ['Steel Grey'], percent: 3.8889 },
  { names: ['Rose Grey'], percent: 11.6666 },
  { names: ['White Grey'], percent: 3.8889 },
  { names: ['Fleabitten Grey'], percent: 3.8889 },
  { names: ['Light Dapple Grey'], percent: 3.8889 },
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
    percent: 20.8,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 27.3686,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.4554 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 12.376 },
  { label: 'Grey (all names)', names: greyNames, percent: 35 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 32 },
  { label: 'Black genotypes (E_ and a/a)', percent: 19.04 },
  { label: 'Bay family genotypes', percent: 48.96 },
  { label: 'Grey carriers', percent: 35 },
  { label: 'Sabino 1 carriers', percent: 40 },
  { label: 'Sabino 1 one copy', percent: 30 },
  { label: 'Sabino 1 two copies', percent: 10 },
];

describe('Hirzai coat colors (Equoria-1xgtn)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {
    chestnut: 0,
    black: 0,
    bayFamily: 0,
    grey: 0,
    sabinoCarrier: 0,
    sabinoOne: 0,
    sabinoTwo: 0,
  };
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hirzai.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts.chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        genotypeCounts.black++;
      } else {
        genotypeCounts.bayFamily++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.SB1_Sabino1 !== 'n/n') {
        genotypeCounts.sabinoCarrier++;
      }
      if (genotype.SB1_Sabino1 === 'SB1/n') {
        genotypeCounts.sabinoOne++;
      }
      if (genotype.SB1_Sabino1 === 'SB1/SB1') {
        genotypeCounts.sabinoTwo++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const { family, seed, count, loci } = forcedStream;
    const rollRng = seededRng(seed);
    const tallies = new Map();
    for (let i = 0; i < count; i++) {
      const name = sealNameOfShade[selectShade(family, profile.shadeBias, 0, rollRng)];
      tallies.set(name, (tallies.get(name) ?? 0) + 1);
    }
    // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
    // the direct roll. Equal rolls prove the direct stream is the namer's own stream.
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
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[shade]) {
        mismatches++;
      }
    }
    forced = { colorNames: [...colorNames].sort(), tallies, mismatches };
  }, 170000);

  it('reads its own seed file: the parsed breed name is exactly Hirzai, and only listed genotypes roll', () => {
    expect(breedName).toBe('Hirzai');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in the Grey and Sabino 1 weight maps and keeps both summing to 1', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.65, 'G/g': 0.3, 'G/G': 0.05 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.6, 'SB1/n': 0.3, 'SB1/SB1': 0.1 });
    for (const locus of ['G_Gray', 'SB1_Sabino1']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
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

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts.chestnut,
      'Black genotypes (E_ and a/a)': genotypeCounts.black,
      'Bay family genotypes': genotypeCounts.bayFamily,
      'Grey carriers': genotypeCounts.grey,
      'Sabino 1 carriers': genotypeCounts.sabinoCarrier,
      'Sabino 1 one copy': genotypeCounts.sabinoOne,
      'Sabino 1 two copies': genotypeCounts.sabinoTwo,
    })[label] / shadeRolls;

  it('rolls Grey carriers about 35% (was 30%) and Sabino 1 about 40% carriers (was 45%), 10% two-copy (was 15%)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Roan, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('makes Grey the largest single family, ahead of the Bay family', () => {
    expect(shareOf(greyNames)).toBeGreaterThan(
      shareOf(['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay']),
    );
    expect(shareOf(greyNames)).toBeGreaterThan(shareOf(familyShareTargets[0].names));
  });

  it(`names every Seal Brown horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
    expect(forced.colorNames).toEqual([...sealNames].sort());
    expect(forced.mismatches).toBe(0);
  });

  it(`rolls the six Seal Brown names within 0.15 points of the family on a forced-loci stream (${forcedStream.count} rolls)`, () => {
    expect([...forced.tallies.keys()].sort()).toEqual([...sealNames].sort());
    for (const [key, percent] of Object.entries(forcedStream.shares)) {
      const share = ((forced.tallies.get(key) ?? 0) / forcedStream.count) * 100;
      const limit = shareTolerance(percent, forcedStream.count, shadeCap);
      expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...Object.entries(forcedStream.shares).map(([key, percent]) => [
        key,
        deviationsInTolerance(percent, forcedStream.count, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, Roan, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3564,
      'A/A': 0.1711,
      'A/At': 0.0864,
      'At/At': 0.0108,
      'At/a': 0.09,
      'A+/A': 0.0017,
      'A+/a': 0.0036,
    });
    expect(profile.markingBias.face).toEqual({ none: 0.2, star: 0.18, strip: 0.16, blaze: 0.28, snip: 0.18 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.55);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.08, rabicano: 0.06 });
  });
});
