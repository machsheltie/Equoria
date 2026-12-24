/**
 * Croatian Coldblood founder colors (Equoria-gmou6, Q-DESK-682, Q-DESK-681). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): G_Gray g/g 0.95, G/g 0.05 (5% Grey carriers); E_Extension e/e 0.20, E/e 0.45, E/E 0.35; A_Agouti a/a 0.25,
 * A/a 0.36, A/A 0.192, A/At 0.096, At/At 0.012, At/a 0.09; D_Dun nd1/nd1 0.10, nd1/nd2 0.15, nd2/nd2 0.75 (unchanged).
 * Evidence: Cacic, Stocarstvo 65 (2011) 45-54, Grafikon 4: the counted 2008 home studbook, n=5202 registered mares, grey types (sivac 396,
 * tamni sivac 95, dorati sivac 57, alat sivac 18 = 566) 10.9%; dam-line subset n=2608, 11.4%. Purebred, counted, typed gene (G), so the
 * direction applies; it sets the direction only, never a quoted number. Kulas (4 of 5202 = 0.08%, below the 1 in 200 floor) and Pinto
 * (no pattern gene typed) are NOT added. Chestnut and black are not touched.
 * New ruling (Q-DESK-682): ONE 5-point step on G_Gray: G/g 0.05 -> 0.10 and g/g 0.95 -> 0.90. The E, A, D and every other weight map, the
 * allowed pairs, markings (Equoria-cjkuq, already stepped), modifiers, shade maps, ratings and temperaments are unchanged. Existing horses
 * keep their coats (no horses row is touched).
 *
 * Colors by name (the engine names them; Grey covers the base): Chestnut shades (Red, Light, Dark, Liver), Bay shades (Standard, Golden,
 * Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades and six Grey names. The profile has only nd1 and nd2 at the Dun
 * locus (neither is Dun), rn/rn only at Roan and no Cream, Silver, Champagne, Pearl, Mushroom or pattern gene, so every Seal
 * Brown modifier name the namer has (sealBrownModifierNames.mjs), plus every Dun, Cream, Silver, Roan, Smoky, Champagne and
 * Brindle name, has its own never-rolls check; the six plain Seal Brown shades each roll by their own name.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every E, A, D
 * and G genotype combination of the real generator, with the shade rolled at each of 1400 equal steps through the real namer (1400 is a
 * multiple of every shade slot count), never read from the seed under test. Old shares by the same script: Standard Bay and Mahogany Bay
 * 17.9052 each, Golden Bay 13.4377, Red Chestnut 7.6, Light Chestnut 5.7, Dark Chestnut 4.4072, Liver Chestnut 1.2928, Nonfading and Fading
 * Black 9.5 each, Seal Brown shades 1.1074 each, Grey names 5.0 in all (Dapple 0.9208, Steel 0.45, Rose 1.2323, White 1.8138, Fleabitten
 * 0.243, Light Dapple 0.3402). New shares: as the constants below (every non-grey family scales by 0.90/0.95; Grey doubles). Seal Brown rolls
 * six equal slots (16.6667 each of the family). Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a
 * shade or name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The G weight map (and every other map) and the shade maps
 * are also pinned exactly, so a weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, plus the unlisted Grey; shares of the whole breed; rolls and tolerances in
 * points; "worst" is the largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66
 * added to every seed, against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            18%            whole-breed names, 4 (1.5M)              0.0377-0.0886   4.20         2.59
 *                                      whole-breed family, plain (1.5M)         0.1317          4.20         2.18
 *   Bay                 46.656%        whole-breed names, 3 (1.5M)              0.1143-0.1287   4.20         1.98
 *                                      whole-breed family, plain (1.5M)         0.1711          4.20         1.58
 *   Seal Brown          7.3437%        whole-breed names, 7 (1.5M)              0.0349          4.20         2.45
 *                                      whole-breed family, plain (1.5M)         0.0895          4.20         1.83
 *                                      direct selectShade, within family (2.0M) 0.1039          4.20         1.96
 *   Black               18%            whole-breed names, 2 (1.5M)              0.0981          4.20         1.69
 *                                      whole-breed family, plain (1.5M)         0.1317          4.20         1.46
 *   Grey (none)        10%             whole-breed names, 6 (1.5M)              0.0238-0.0641   4.20         3.50
 *                                      whole-breed family (1.5M)                0.1029          4.20         2.12
 *                                      G/g genotype share (1.5M)                0.3 (fixed)     12.25        2.12
 * Every forced-loci family is rolled by the real selectShade on the seed weights; a lockstep check of 30,000 horses, drawn by the real
 * generator with the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's (zero
 * mismatches). Seeds: whole-breed 20268701, forced Seal Brown 20268702, fixed before any run; the six offset seeds are a scratch sweep, not
 * committed. Largest deviation over all seven seeds and every check: 3.50 sampling deviations (Dapple Grey name), under 4.2.
 *
 * Documented cost (constants only, Q-DESK-682): the counted studbook gives 10.9% grey types, so the game's 10% is one step from 5% and below
 * that figure; chestnut and black stay above the counted shares (alat types about 6.3%, black about 14.7%) because this bead moves only Grey.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Croatian Coldblood.txt');
const tolerance = 0.003;
const shadeRolls = 1500000;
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const greyShares = {
  'Dapple Grey': 2.2222,
  'Steel Grey': 1.1111,
  'Rose Grey': 3.3334,
  'White Grey': 1.1111,
  'Fleabitten Grey': 1.1111,
  'Light Dapple Grey': 1.1111,
};

// Equoria-gmou6: the one forced-loci stream is Seal Brown (7.3437% of the breed), each shade checked within its family. Each share is a
// hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call calculateBreedPhenotype makes;
// a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci forced and named by the real namer, proves
// the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20268702,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
];
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne, Roan or pattern coat that this
// profile has no gene for (nd1 and nd2 are not Dun; Rn_Roan is rn/rn only; Cream, Silver, Champagne, Pearl, Mushroom and every
// white pattern gene are absent).
const neverRollNames = [
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Red Roan',
  'Bay Roan',
  'Blue Roan',
  'Sable',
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
// Equoria-gmou6: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 13.6925 },
  { names: ['Golden Bay'], percent: 8.5578 },
  { names: ['Mahogany Bay'], percent: 11.981 },
  { names: ['Blood Bay'], percent: 5.551 },
  { names: ['Copper Bay'], percent: 4.1633 },
  { names: ['Honey Bay'], percent: 2.3129 },
  { names: ['Wild Bay'], percent: 0.3974 },
  { names: ['Red Chestnut'], percent: 5.76 },
  { names: ['Light Chestnut'], percent: 1.98 },
  { names: ['Dark Chestnut'], percent: 1.89 },
  { names: ['Liver Chestnut'], percent: 1.89 },
  { names: ['Standard Chestnut'], percent: 5.22 },
  { names: ['Golden Chestnut'], percent: 1.26 },
  { names: ['Nonfading Black'], percent: 9 },
  { names: ['Fading Black'], percent: 9 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2239 })),
  ...greyNames.map(name => ({ names: [name], percent: greyShares[name] })),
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
    percent: 18,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 46.656,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.3437 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 18 },
  { label: 'Grey (all names)', names: greyNames, percent: 10 },
];
// Genotype shares of the founder draw: Grey carriers (G/g) and the non-grey remainder (g/g).
const genotypeTargets = [
  { label: 'Grey carriers (G/g)', percent: 10 },
  { label: 'Non-grey (g/g)', percent: 90 },
];

describe('Croatian Coldblood coat colors (Equoria-gmou6)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Croatian Coldblood.txt'));
    const rng = seededRng(20268701);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotype.G_Gray);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, loci, by } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = by === 'name' ? sealNameOfShade[shade] : shade;
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal rolls prove the direct stream above is the namer's own stream.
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
        const expectedName = by === 'name' ? sealNameOfShade[shade] : family;
        if (phenotype.shade !== (by === 'name' ? 'standard' : shade) || phenotype.colorName !== expectedName) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Croatian Coldblood, and only listed genotypes roll', () => {
    expect(breedName).toBe('Croatian Coldblood');
    expect(offList).toBe(0);
  });

  it('takes Grey G/g from 0.05 to 0.10 (one 5-point step), and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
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
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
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
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weight returns: the old Grey share (5) does not roll', () => {
    expect(profile.alleleWeights.G_Gray['G/g']).not.toBe(0.05);
    expect(Math.abs((genotypeCounts['G/g'] / shadeRolls) * 100 - 5)).toBeGreaterThan(4);
  });

  it('moves Grey exactly one 5-point step from the old contract (5), read from the seed', () => {
    // Q-DESK-682: one 5-point step in the direction the counted 2008 studbook shows (Cacic, Stocarstvo 65 (2011), n=5202 mares,
    // grey types 10.9%); the five points come out of g/g, so every other colour family shrinks by the factor 0.90/0.95.
    const g = profile.alleleWeights.G_Gray;
    expect(g['G/g'] * 100 - 5).toBeCloseTo(5, 10);
    expect(g['g/g'] * 100 - 95).toBeCloseTo(-5, 10);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Bay: { light: 0.185, standard: 0.296, dark: 0.259, blood: 0.12, copper: 0.09, honey: 0.05 },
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

  it('rolls the Grey genotype shares within 0.3 points of the hard-coded shares', () => {
    const counts = {
      'Grey carriers (G/g)': genotypeCounts['G/g'],
      'Non-grey (g/g)': genotypeCounts['g/g'],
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
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each([...sealNames, ...greyNames])('rolls %s by its own name', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  for (const { family, by, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { colorNames, tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      const expectedNames = by === 'name' ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, (tolerance * 100) / sampleDeviation(percent, shadeRolls)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no gene for it in this profile)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves markings and modifiers as they were (Equoria-cjkuq markings)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.45, star: 0.22, strip: 0.15, blaze: 0.09, snip: 0.09 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.2, pangare: 0.08, rabicano: 0.05 });
  });
});
