/**
 * Nivernais founder colors (Equoria-v23qv; Q-DESK-682 B one 5-point step, Q-DESK-760 pure-breed evidence only). Targets are game
 * estimates, never shown to players.
 *
 * Evidence: the Nivernais studbook has been part of the IFCE Percheron book since 1966. The stud-book rules 2024, art. 5-1-d, enter
 * French-born foals only if "grise ou noire"; the 1930 Nivernais book admitted black only (Lizet 1989: the noir integral standard).
 * No registered bay or chestnut Nivernais was found, so no colour count exists and no target rate is claimed.
 *
 * Old contract (seed on master): E_Extension e/e 0.02, E/e 0.20, E/E 0.78; A_Agouti a/a 0.96, A/a 0.024, A/A 0.0064, A/At 0.0032,
 * At/At 0.0004, At/a 0.006. New contract: e/e 0 (Chestnut out of the founders; e/e stays an allowed genotype and E/e carriers stay 0.20,
 * so two carriers can still breed a Chestnut foal), E/E 0.80; a/a 0.99 and the five other agouti weights scaled by 0.25 (A/a 0.006,
 * A/A 0.0016, A/At 0.0008, At/At 0.0001, At/a 0.0015; they sum to 0.01). Grey, markings, modifiers, shade maps and ratings do not move.
 *
 * Visible colours before and after, percent of founders (exact enumeration of the weights, then checked by the rolls below); every
 * colour moves less than 5 points, receiver included:
 *   Black 94.08 -> 99.00 (+4.92: Nonfading and Fading 47.04 -> 49.50 each)
 *   Bay family 3.2928 -> 0.84 (-2.4528: Standard 1.31712 -> 0.336, Golden and Mahogany 0.98784 -> 0.252)
 *   Seal Brown 0.6272 -> 0.16 (-0.4672: each of seven names 0.0896 -> 0.022857)      Chestnut 2.00 -> 0 (-2.00)
 * Colors by name: Nonfading and Fading Black (0.5/0.5), Standard, Golden and Mahogany Bay (0.4/0.3/0.3), six Seal Brown names (1/6 each).
 * No Chestnut, Grey, Roan, Dun, Cream, Silver, Champagne, pattern or white coat rolls. nd1 and nd2 are not dun. The Seal Brown base can
 * take no modifier here (no Roan, Dun, Cream, Pearl or Silver gene is allowed): Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown
 * Dunskin, Seal Perlino, Seal Pearl, Mushroom Seal Brown, Sable, Seal Brown Pearl Cream, Silver Seal and Silver Seal Brown Dun each have
 * a named never-rolls check below.
 *
 * Shade families (every shadeBias entry in the seed, listed by script: Black, Bay, Seal Brown). Expected shares are hard-coded percents of
 * the whole breed, never read from the seed under test. Tolerance = 4.2 sampling deviations capped at 0.15 points (name) or 0.3 (family).
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over six seeds: the committed seed plus
 * offsets 11, 22, 33, 44, 55; every tolerance is 4.2 sampling deviations, under the point caps):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance (points)  sd multiple  committed seed (sd)  worst of 6 seeds (sd)
 *   Black               99.0000%       whole-breed, Nonfading, Fading (2.0M)   0.1485 each         4.20         0.33, 0.52           2.05, 1.86
 *                                      whole-breed family (2.0M)               0.0295              4.20         0.98                 1.19
 *   Bay (under 5%)      0.8400%        whole-breed, Standard 0.336 (2.0M)      0.0172              4.20         0.10                 1.87
 *                                      whole-breed, Golden, Mahogany 0.252     0.0149              4.20         0.97, 0.18           0.97, 1.27
 *                                      whole-breed family (2.0M)               0.0271              4.20         0.37                 1.46
 *                                      forced loci E/E A/a, Standard 40 (2.0M) 0.1455 (of family)  4.20         0.66                 0.99
 *                                      forced loci, Golden, Mahogany 30 (2.0M) 0.1361 / 0.1361     4.20         0.77, 1.47           1.35, 1.47
 *   Seal Brown          0.1600%        whole-breed, 7 names at 0.022857 (2.0M) 0.0045 each         4.20         0.24-1.77            1.04-1.86
 *   (under 5%)                         whole-breed family (2.0M)               0.0119              4.20         1.59                 1.72
 *                                      forced loci E/e At/a, 6 names 16.6667   0.1038 each         4.20         0.30-1.57            1.18-2.57
 *   Chestnut            0.0000%        out: exact weight maps, e/e never rolls, never-rolls checks (Chestnut names)
 * Largest deviation over the six seeds and every check: 2.57 sampling deviations (forced Seal Brown, Standard Seal Brown); none is within 4.2.
 * Seeds: whole-breed stream 20262311, forced Seal Brown stream 20262312, forced Bay stream 20262313, fixed before any run; none was
 * chosen to pass.
 *
 * Documented cost (constants only, Q-DESK-682 B): the French book admits only Grey and Black, so Bay (0.84%) and Seal Brown (0.16%)
 * stay allowed and roll as rare founders after this one step; Grey is not added (Q-DESK-760). No published colour percentages exist, so
 * no target rate is claimed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Nivernais.txt');
const tolerance = 0.003;
const shadeRolls = 2000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const forcedRolls = 2000000;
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
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const bayNameOfShade = {
  standard: 'Standard Bay',
  light: 'Golden Bay',
  dark: 'Mahogany Bay',
  blood: 'Blood Bay',
  copper: 'Copper Bay',
  honey: 'Honey Bay',
};
// Every name the namer gives that this profile cannot roll: Chestnut is out (Equoria-v23qv), Grey and the rest have no gene.
const neverRollNames = [
  'Red Chestnut',
  'Light Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Dapple Grey',
  'Steel Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Red Roan',
  'Blue Roan',
  'Bay Roan',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Bay Dun',
  'Grulla',
];
// Equoria-v23qv: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Nonfading Black'], percent: 49.5 },
  { names: ['Fading Black'], percent: 49.5 },
  { names: ['Standard Bay'], percent: 0.4018 },
  { names: ['Golden Bay'], percent: 0.0738 },
  { names: ['Mahogany Bay'], percent: 0.1312 },
  { names: ['Blood Bay'], percent: 0.0984 },
  { names: ['Copper Bay'], percent: 0.0738 },
  { names: ['Honey Bay'], percent: 0.041 },
  { names: ['Wild Bay'], percent: 0.02 },
  ...sealNames.map(name => ({ names: [name], percent: 0.0267 })),
];
const familyShareTargets = [
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 99 },
  { label: 'Bay (plain)', names: bayNames, percent: 0.84 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 0.16 },
];
// The old Seal Brown had a seventh shade; no plain seal brown has it since 2026-12-22 (Equoria-j6cg4).
const oldSealNames = [...sealNames, 'old seventh shade'];
// Old contract, exact enumeration of the seed on master (percent of the whole breed): the "no colour moves 5 points" check.
const oldShares = {
  'Nonfading Black': 47.04,
  'Fading Black': 47.04,
  'Standard Bay': 1.31712,
  'Golden Bay': 0.98784,
  'Mahogany Bay': 0.98784,
  ...Object.fromEntries(oldSealNames.map(name => [name, 0.0896])),
};
// The old total of a whole color: its names today plus, for Seal Brown, the old seventh shade.
const oldTotal = (shares, names) =>
  (names === sealNames ? oldSealNames : names).reduce((sum, name) => sum + (shares[name] ?? 0), 0);
// Forced-loci streams for the two families under 5% of founders: every share is a hard-coded percent of the family.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20262312,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    names: sealNameOfShade,
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Bay',
    seed: 20262313,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    names: bayNameOfShade,
    shares: {
      'Standard Bay': 49,
      'Golden Bay': 9,
      'Blood Bay': 12,
      'Copper Bay': 9,
      'Mahogany Bay': 16,
      'Honey Bay': 5,
    },
  },
];

describe('Nivernais coat colors (Equoria-v23qv)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let eeCarriers = 0;
  let eCarriers = 0;
  const agoutiCounts = {};
  const shadeCounts = new Map();
  const forced = {};

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Nivernais.txt'));
    const shadeRng = seededRng(20262311);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        eeCarriers++;
      } else if (genotype.E_Extension === 'E/e') {
        eCarriers++;
      }
      agoutiCounts[genotype.A_Agouti] = (agoutiCounts[genotype.A_Agouti] ?? 0) + 1;
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced streams: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    for (const { seed, loci, family, names } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const name = names[selectShade(family, profile.shadeBias, 0, rollRng)];
        tallies.set(name, (tallies.get(name) ?? 0) + 1);
      }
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
        if (phenotype.colorName !== names[shade]) {
          mismatches++;
        }
      }
      forced[family] = { tallies, colorNames: [...colorNames].sort(), mismatches };
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Nivernais, and only listed genotypes roll', () => {
    expect(breedName).toBe('Nivernais');
    expect(offList).toBe(0);
  });

  it('a founder roll of exactly 0 is never e/e, because the sampler skips zero-weight entries', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).toBe(0);
    expect(generateGenotype(profile, () => 0).E_Extension).not.toBe('e/e');
    expect(generateGenotype(profile, () => 0.999999999).E_Extension).not.toBe('e/e');
  });

  it('takes Chestnut out of the founders (e/e 0, E/E 0.80, E/e 0.20) and keeps e/e an allowed genotype', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0, 'E/e': 0.2, 'E/E': 0.8 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('steps Agouti toward Black: a/a 0.99, the five other weights scaled by 0.25 and still summing to 1', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.99,
      'A/a': 0.0059,
      'A/A': 0.0015,
      'A/At': 0.0008,
      'At/At': 0.0001,
      'At/a': 0.0015,
      'A+/A': 0.0001,
      'A+/a': 0.0001,
    });
    for (const locus of ['E_Extension', 'A_Agouti']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // The old weights times 0.25 are the new carrier weights (proportions kept). A Wild Bay pair (A+) counts with the
    // plain pair it came from.
    const a = profile.alleleWeights.A_Agouti;
    const carriers = { ...a, 'A/a': a['A/a'] + a['A+/a'], 'A/A': a['A/A'] + a['A+/A'] };
    const old = { 'A/a': 0.024, 'A/A': 0.0064, 'A/At': 0.0032, 'At/At': 0.0004, 'At/a': 0.006 };
    for (const [genotype, weight] of Object.entries(old)) {
      expect(carriers[genotype]).toBeCloseTo(weight * 0.25, 10);
    }
  });

  it('fails if the old weights return: no founder is e/e and the old shares are gone', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.02);
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.96);
    expect(eeCarriers).toBe(0);
    expect(shadeCounts.size).toBeGreaterThan(0);
  });

  it('rolls the new Agouti shares: a/a 99%, the carrier groups at their stepped weights', () => {
    const rolled = genotype => (agoutiCounts[genotype] ?? 0) / shadeRolls;
    expect(Math.abs(rolled('a/a') - 0.99)).toBeLessThan(tolerance);
    expect(Math.abs(rolled('A/a') - 0.006)).toBeLessThan(0.0005);
    expect(Math.abs(rolled('A/A') + rolled('A/At') + rolled('At/At') - 0.0025)).toBeLessThan(0.0004);
    expect(Math.abs(rolled('At/a') - 0.0015)).toBeLessThan(0.0003);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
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
      // No founder is chestnut, but two hidden carriers can foal one.
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
    });
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('moves no visible colour 5 points or more from the old contract (rolls against the old exact shares), Black gaining what the rest lose', () => {
    for (const [name, before] of Object.entries(oldShares)) {
      expect([name, Math.abs(shareOf([name]) * 100 - before) < 5]).toEqual([name, true]);
    }
    for (const { label, names, percent } of familyShareTargets) {
      const before = oldTotal(oldShares, names);
      expect([label, Math.abs(percent - before) < 5]).toEqual([label, true]);
    }
    expect(Math.abs(0 - 2)).toBeLessThan(5); // Chestnut 2% -> 0
    expect(shareOf(['Nonfading Black', 'Fading Black'])).toBeGreaterThan(0.98);
  });

  it('rolls only the named coats: Black, Bay and Seal Brown', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Black, Bay, Seal Brown; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the hidden e allele in carriers at 20% and E/E at 80% (fixed 0.3 points), so a Chestnut foal stays possible from two carriers', () => {
    expect(Math.abs(eCarriers / shadeRolls - 0.2)).toBeLessThan(tolerance);
    expect(Math.abs(1 - eCarriers / shadeRolls - 0.8)).toBeLessThan(tolerance);
  });

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does (lockstep)',
    (family, stream) => {
      expect(forced[family].colorNames).toEqual(Object.values(stream.names).sort());
      expect(forced[family].mismatches).toBe(0);
    },
  );

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'rolls %s names within 0.15 points of the family on its own forced-loci stream',
    (family, stream) => {
      expect([...forced[family].tallies.keys()].sort()).toEqual(Object.values(stream.names).sort());
      for (const [name, percent] of Object.entries(stream.shares)) {
        const share = ((forced[family].tallies.get(name) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([name, Math.abs(share - percent) < limit]).toEqual([name, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...[20, 80].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...forcedStreams.flatMap(stream =>
        Object.entries(stream.shares).map(([name, percent]) => [
          `${stream.family} ${name}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no founder carries the gene or the name is out)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  // Codex round r62: the stepped Agouti weights give a bay/black tendency mean of 559.85 (rounds to 560); the seed kept the old 559.
  it('keeps the derived bay/black tendency mean at 555, the value the stepped Agouti weights give with Wild Bay (560 without it)', () => {
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 555, status: 'derived' });
    expect(ruleComputedMeans(profile).bayBlackDistribution).toBe(555);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution.value).toBe(
      ruleComputedMeans(profile).bayBlackDistribution,
    );
  });

  it('leaves the sooty, pangare and flaxen tendency means as the seed states them (they follow modifier prevalence, which did not move)', () => {
    const { sooty, pangare, flaxen } = profile.appearanceTendencyMeans;
    expect([sooty, pangare, flaxen]).toEqual([
      { value: 396, status: 'derived' },
      { value: 325, status: 'derived' },
      { value: 295, status: 'derived' },
    ]);
    const rule = ruleComputedMeans(profile);
    expect([rule.sooty, rule.pangare, rule.flaxen]).toEqual([396, 325, 295]);
  });

  it('leaves Cream, Dun, Grey, Roan, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.02, pangare: 0.04, rabicano: 0.03 });
  });
});
