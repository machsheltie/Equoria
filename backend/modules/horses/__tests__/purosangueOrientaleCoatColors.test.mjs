/**
 * Purosangue Orientale founder colors, Sabino1 out (Equoria-y1fgr, Q-DESK-760). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): SB1_Sabino1 n/n 0.97, SB1/n 0.03 (allowed pairs n/n and SB1/n), so about 3% of founders carried one copy of
 * Sabino1 (50,926 of 1,700,000 on the committed seed, 2.996%). New ruling (Q-DESK-760, only colours actively in the pure breed): the breed has
 * no typed Sabino1 result or count; the Arabian 0/186 result does not transfer, ordinary white and qualified Arabian ancestry are not
 * molecular evidence, and the P.S.O. section also admits Arabian sires. Sabino1 comes out as Maremmano's Roan and Grey did: SB1/n 0.03 -> 0,
 * n/n 0.97 -> 1, and SB1/n leaves the allowed pairs so breeding cannot produce it. Extension, Agouti, Dun (nd only), Grey, markings, modifiers,
 * shade maps, ratings and temperaments do not move. Existing horses keep their genomes (no horses row is touched; a foal of SB1/n parents in
 * this breed is written n/n, see purosangueOrientaleColors.integration.test.mjs).
 *
 * Sabino1 names no colour (it shapes white markings only), so the founder colour families do not move: exact products of the weight maps,
 * Grey 0.45; non-grey 0.55 x E_Extension (e/e 0.22 Chestnut; E dominant 0.78 x Agouti: a/a 0.25 Black, A/a + A/A + A/At 0.648 Bay,
 * At/a + At/At 0.102 Seal Brown):
 *   Chestnut 12.1   Bay 27.7992   Black 10.725   Seal Brown 4.3758   Grey 45 (percent of founders, old and new).
 * The six Grey names are chosen by a hash of the whole genotype, which includes the Sabino1 locus, so they re-split a little (old contract,
 * measured by script on the same seed and 1,700,000 rolls: Dapple 9.9271, White 14.2814, Rose 11.4902, Light Dapple 2.898, Steel 3.6041,
 * Fleabitten 2.7909; new: Dapple 9.9213, White 14.6211, Rose 11.5761, Light Dapple 2.7392, Steel 3.4367, Fleabitten 2.6973; largest move
 * White Grey +0.34). No colour moves anywhere near 5 points.
 *
 * Expected shares below are hard-coded percents of the whole breed, measured by script on 8,000,000 rolls of the real generator and namer
 * (seed 20262490, a different seed from the test's; one sampling deviation of the largest name is 0.0125 points), never read from the seed under
 * test. The family shares and the E_Extension genotype shares are exact products of the weight maps. Every tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The
 * Sabino1, E_Extension, Agouti, Grey and shade maps are also pinned exactly, so a weight moved by 0.05 fails even where rounding would roll
 * the same names.
 *
 * Colors by name (the engine names them): four Chestnut names (Light, Red, Dark, Liver), Bay shades (Standard, Golden, Mahogany), Black
 * shades (Nonfading, Fading), six Seal Brown shades and the six Grey names. The profile has only nd1 and nd2 at the Dun locus (neither is
 * Dun), rn/rn only at Roan and no Cream, Silver, Champagne, Pearl, Mushroom or pattern gene, so Seal Dun, Seal Buckskin, Seal Brown Dunskin,
 * Seal Perlino, Seal Brown Roan, Seal Pearl, Mushroom Seal Brown, Sable, Seal Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun and every
 * Dun, Cream, Silver and Roan name have their own never-rolls check. The 22 names above were the only names on all eight measuring runs.
 *
 * Coverage table (every family with a shadeBias entry in the seed, plus Grey, which rolls by genotype; shares of the whole breed; tolerances in
 * points; every number measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the committed
 * seed 20262431 plus offsets 11, 22, 33, 44, 55 and 66, 1,700,000 rolls each, against a limit of 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance        sd multiple  seed 20262431 (sd)  worst of 7 (sd)
 *   Chestnut            12.1%          whole-breed names, 4 (1.7M)              0.0291-0.0692    4.20         0.18-2.00           2.51 (Light Chestnut)
 *                                      whole-breed family (1.7M)                0.1051           4.20         0.52                2.16
 *                                      E_Extension e/e genotype, 22% (1.7M)     0.3 (fixed)      9.4          1.02                1.02
 *   hidden carriers     40%            E/e genotype share (1.7M)                0.3 (fixed)      8.0          0.50                1.49
 *   E/E                 38%            E/E genotype share (1.7M)                0.3 (fixed)      8.3          1.38                1.38
 *   Bay                 27.7992%       whole-breed names, 3 (1.7M)              0.0890-0.1013    4.20         0.56-0.72           1.51
 *                                      whole-breed family, plain (1.7M)         0.1443           4.20         0.08                1.69
 *   Seal Brown          4.3758%        whole-breed names, 7 (1.7M)              0.0253-0.0255    4.20         0.68-2.66           2.66 (Chocolate)
 *   (under 5%)                         whole-breed family, plain (1.7M)         0.0659           4.20         0.13                2.28
 *                                      direct selectShade, within family (2.0M) 0.1039           4.20         0.22-2.29           2.29 (Chocolate)
 *   Black               10.725%        whole-breed names, 2 (1.7M)              0.0725-0.0726    4.20         0.17-0.31           1.68
 *                                      whole-breed family, plain (1.7M)         0.0997           4.20         0.16                1.88
 *   Grey (no shadeBias) 45%            whole-breed names, 6 (1.7M)              0.0521-0.1141    4.20         0.58-2.80           2.80 (White Grey)
 *                                      whole-breed family (1.7M)                0.1603           4.20         0.22                2.09
 *   Sabino1 carriers    0%             founders over all 1.7M rolls             exactly 0        --           0 (old: 50,926)     0 on all seven seeds
 * The Seal Brown forced stream is rolled by the real selectShade on the seed weights (seed 20262432); a lockstep check of 30,000 horses, drawn by
 * the real generator with the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's (zero
 * mismatches). Seeds: whole-breed 20262431, forced Seal Brown 20262432, fixed before any run; the six offset seeds are a scratch sweep, not
 * committed. Largest deviation over all seven seeds and every check: 2.80 sampling deviations (White Grey); no check is within 4.2. Every
 * seal-brown modifier the profile can produce has a named check: the six plain shades (Standard, Dark, Light, Black, Mahogany,
 * Chocolate Seal Brown) roll by name; Seal Buckskin, Seal Dun, Seal Brown Dunskin, Seal Perlino, Seal Pearl, Mushroom Seal Brown, Sable, Seal
 * Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun and Seal Brown Roan cannot roll and each has its own never-rolls check.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Purosangue Orientale.txt');
const tolerance = 0.003;
const shadeRolls = 1700000;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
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
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const greyNames = ['Dapple Grey', 'White Grey', 'Rose Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];

// Equoria-y1fgr: Seal Brown is 4.3758% of the breed, so it gets a forced-loci within-family stream, rolled by the engine's own selectShade on
// the seed weights; a lockstep check of 30,000 horses, drawn by the real generator with the family's loci forced and named by the real namer,
// proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStream = {
  family: 'Seal Brown',
  seed: 20262432,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
  shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
};
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne, Roan or pattern coat that this profile has no
// gene for (nd1 and nd2 are not Dun; Rn_Roan is rn/rn only; no Cream, Silver, Champagne, Pearl or Mushroom gene).
const neverRollNames = [
  'Seal Brown Roan',
  'Red Roan',
  'Bay Roan',
  'Blue Roan',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Seal Dun',
  'Seal Dun Roan',
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Silver Bay',
  'Brindle',
];
// Equoria-y1fgr: percent of the whole breed, hard-coded (measured by script on 8,000,000 rolls, seed 20262490; see the header).
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 1.3326 },
  { names: ['Red Chestnut'], percent: 3.8766 },
  { names: ['Dark Chestnut'], percent: 1.272 },
  { names: ['Liver Chestnut'], percent: 1.272 },
  { names: ['Standard Chestnut'], percent: 3.5132 },
  { names: ['Golden Chestnut'], percent: 0.848 },
  { names: ['Standard Bay'], percent: 13.5109 },
  { names: ['Golden Bay'], percent: 2.4816 },
  { names: ['Mahogany Bay'], percent: 4.4117 },
  { names: ['Blood Bay'], percent: 3.3088 },
  { names: ['Copper Bay'], percent: 2.4816 },
  { names: ['Honey Bay'], percent: 1.3787 },
  { names: ['Wild Bay'], percent: 0.2369 },
  { names: ['Nonfading Black'], percent: 5.3677 },
  { names: ['Fading Black'], percent: 5.3559 },
  { names: ['Standard Seal Brown'], percent: 0.7297 },
  { names: ['Dark Seal Brown'], percent: 0.7297 },
  { names: ['Light Seal Brown'], percent: 0.7297 },
  { names: ['Black Seal Brown'], percent: 0.7297 },
  { names: ['Mahogany Seal Brown'], percent: 0.7297 },
  { names: ['Chocolate Seal Brown'], percent: 0.7297 },
  { names: ['Dapple Grey'], percent: 9.9941 },
  { names: ['White Grey'], percent: 4.997 },
  { names: ['Rose Grey'], percent: 14.9911 },
  { names: ['Light Dapple Grey'], percent: 4.997 },
  { names: ['Steel Grey'], percent: 4.997 },
  { names: ['Fleabitten Grey'], percent: 4.997 },
];
// Family shares are exact products of the weight maps (Grey 0.45; non-grey 0.55 x E dominant and e/e from E_Extension, x Agouti group).
const familyShareTargets = [
  { label: 'Chestnut (visible, after Grey)', names: chestnutNames, percent: 12.1 },
  { label: 'Bay (plain)', names: bayNames, percent: 27.7992 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.3758 },
  { label: 'Black (plain)', names: blackNames, percent: 10.725 },
  { label: 'Grey (any name)', names: greyNames, percent: 45 },
];
// Genotype shares of the founder draw: hidden carriers (E/e look like E/E) are checked here, the visible Chestnut share above.
const genotypeTargets = [
  { label: 'Chestnut (e/e)', percent: 22 },
  { label: 'Hidden chestnut carriers (E/e)', percent: 40 },
  { label: 'Non-carrier black-based (E/E)', percent: 38 },
];

describe('Purosangue Orientale coat colors (Equoria-y1fgr)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sabinoFounders = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Purosangue Orientale.txt'));
    const rng = seededRng(20262431);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.SB1_Sabino1 !== 'n/n') {
        sabinoFounders++;
      }
      genotypeCounts[genotype.E_Extension] = (genotypeCounts[genotype.E_Extension] ?? 0) + 1;
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const { family, seed, loci } = forcedStream;
    const rollRng = seededRng(seed);
    const tallies = new Map();
    for (let i = 0; i < forcedRolls; i++) {
      const name = sealNameOfShade[selectShade(family, profile.shadeBias, 0, rollRng)];
      tallies.set(name, (tallies.get(name) ?? 0) + 1);
    }
    // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the direct roll.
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
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Purosangue Orientale, and only listed genotypes roll', () => {
    expect(breedName).toBe('Purosangue Orientale');
    expect(offList).toBe(0);
  });

  it('takes Sabino1 out of the founder draw and the allowed pairs, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.22, 'E/e': 0.4, 'E/E': 0.38 });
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
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.55, 'G/g': 0.38, 'G/G': 0.07 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'SB1_Sabino1']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it(`no founder rolls Sabino1 over all ${shadeRolls} rolls (the old 0.03 would give about 51,000 carriers)`, () => {
    expect(profile.alleleWeights.SB1_Sabino1['SB1/n']).toBeUndefined();
    expect(sabinoFounders).toBe(0);
    // A roll of exactly 1 minus epsilon still lands on n/n: the only entry left.
    expect(generateGenotype(profile, () => 0.999999999).SB1_Sabino1).toBe('n/n');
    expect(generateGenotype(profile, () => 0.97).SB1_Sabino1).toBe('n/n');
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
    });
  });

  it('rolls the E_Extension genotype shares within 0.3 points of the hard-coded shares (hidden carriers included)', () => {
    const counts = {
      'Chestnut (e/e)': genotypeCounts['e/e'],
      'Hidden chestnut carriers (E/e)': genotypeCounts['E/e'],
      'Non-carrier black-based (E/E)': genotypeCounts['E/E'],
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / shadeRolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, Pearl, Mushroom, Roan, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    for (const name of known) {
      expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (visible Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(sealNames)('rolls %s by its own name (every shade of the seal brown base)', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  it(`names every Seal Brown horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
    const { colorNames, tallies, mismatches } = forced;
    expect(mismatches).toBe(0);
    expect(colorNames).toEqual(Object.keys(forcedStream.shares).sort());
    expect([...tallies.keys()].sort()).toEqual(Object.keys(forcedStream.shares).sort());
    for (const [name, percent] of Object.entries(forcedStream.shares)) {
      const share = ((tallies.get(name) ?? 0) / forcedRolls) * 100;
      const limit = shareTolerance(percent, forcedRolls, shadeCap);
      expect([name, Math.abs(share - percent) < limit]).toEqual([name, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, (tolerance * 100) / sampleDeviation(percent, shadeRolls)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...Object.entries(forcedStream.shares).map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no gene for it in this profile)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.28,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.2,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.1, flaxen: 0.06, pangare: 0.05, rabicano: 0.03 });
  });
});
