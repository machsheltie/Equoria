/**
 * Monterufolino founder colors and white markings (Equoria-3ejh8, Q-DESK-783 A and Q-DESK-682 B). Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed on master): face none 0.50, star 0.22, strip 0.14, blaze 0.06, snip 0.08; per-leg chance 0.25, max four
 * legs; leg type weights coronet 0.36, pastern 0.30, sock 0.20, stocking 0.14.
 * New ruling: Dot's audit cites the Italian AIA technical norms (p. 4): Black or dark Bay, and broad white on the head and
 * medium or high stockings are disfavored or excluded for registration. Our broad and high white (strip and blaze on the
 * face; sock and stocking on the legs) is larger than the breed's, so Q-DESK-783 A lowers it one small step, 5 points each:
 *   face: none 0.50 -> 0.55 (+0.05), from strip 0.14 -> 0.11 (-0.03) and blaze 0.06 -> 0.04 (-0.02); star 0.22 and snip 0.08
 *         are small marks and do not change.
 *   legs: legsGeneralProbability stays 0.25, maxLegsMarked stays 4. Within the leg type weights 5 points move from the high
 *         marks to the low marks: sock 0.20 -> 0.17 (-0.03) and stocking 0.14 -> 0.12 (-0.02), given to coronet 0.36 -> 0.38
 *         (+0.02) and pastern 0.30 -> 0.33 (+0.03).
 * Chestnut step (Q-DESK-682 B, "move only in the direction research shows, one small fixed 5-point step"): Dot's audit cites the
 * norms' Black or dark Bay scope, which routine visible Chestnut conflicts with, so visible Chestnut (E_Extension e/e) falls one
 * 5-point step, 0.25 -> 0.20, and the 5 points go to E/E (no Chestnut gene) 0.30 -> 0.35; hidden red-factor carriers E/e stay
 * 0.45 (the audit says not to infer carriers are absent). Chestnut 25% -> 20%, Bay 38.4 -> 40.96, Seal Brown 6.6 -> 7.04, Black
 * 30 -> 32; no family moves over 5 points. Eligibility (allowedAlleles), the A, D and other weights, shade weights and modifier
 * prevalences stay exactly as the seed states them.
 *
 * Colors by name (enumerated through the real namer; the D weights name nothing because only nd alleles are allowed):
 * Chestnut 20% = Light 6, Red 8, Dark or Liver (together) 6; Bay 40.96% = Golden 8.192, Standard 16.384, Mahogany 16.384;
 * six Seal Brown shades 7.04% together (1.173333 each); Nonfading Black 16 and Fading Black 16. No Grey, Cream, Dun, Roan,
 * Silver, Champagne, pattern or white coat can roll. Every share is a hard-coded percent of the whole breed; never read from
 * the seed. Every shade check is capped at 0.15 points, every family check at 0.3, each at no less than 4 sampling
 * deviations of its own share (see the meta-test).
 *
 * Coverage table (every shadeBias family: Chestnut, Bay, Seal Brown, Black; 1.0M whole-breed rolls, seed 20263231):
 *   family      founder share   check
 *   Chestnut    20.0000%        family (0.3 cap) and Light, Red, Dark+Liver shades (0.15 cap)
 *   Bay         40.9600%        family and Golden, Standard, Mahogany shades
 *   Seal Brown   7.0400%        family and each of 7 names (1.005714%)
 *   Black       32.0000%        family and Nonfading, Fading
 *   Genotype shares, fixed 0.3 points: e/e 20, E/e 45, E/E 35, a/a 40.
 *
 * Documented cost: the real breed's white frequency is unpublished; one step is the most the audit's evidence supports
 * (Q-DESK-783 A), so broad and high white may still be commoner than the breed's; later steps await Stacey.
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
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Monterufolino.txt');
const tolerance = 0.003;
const wholeRolls = 1000000;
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
const wholeSeed = 20263231;
// Percent of the whole breed, hard-coded (Seal Brown 7.04 / 7 = 1.005714 each).
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 2.2 },
  { names: ['Red Chestnut'], percent: 6.4 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.2 },
  { names: ['Standard Chestnut'], percent: 5.8 },
  { names: ['Golden Chestnut'], percent: 1.4 },
  { names: ['Golden Bay'], percent: 6.009 },
  { names: ['Standard Bay'], percent: 12.0181 },
  { names: ['Mahogany Bay'], percent: 12.0181 },
  { names: ['Blood Bay'], percent: 4.8722 },
  { names: ['Copper Bay'], percent: 3.6541 },
  { names: ['Honey Bay'], percent: 2.0301 },
  { names: ['Wild Bay'], percent: 0.3584 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1733 })),
  { names: ['Nonfading Black'], percent: 16 },
  { names: ['Fading Black'], percent: 16 },
];
const familyShareTargets = [
  {
    label: 'Chestnut',
    names: [
      'Light Chestnut',
      'Red Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 20,
  },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 40.96,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.04 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 32 },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 20 },
  { label: 'Chestnut carrier E/e', percent: 45 },
  { label: 'No Chestnut gene E/E', percent: 35 },
  { label: 'Agouti a/a', percent: 40 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). The breed has no
// gene for any of them (no Dun, Roan, Cream, Pearl, Champagne, Silver, Snowdrop, Sunshine or Mushroom). The lockstep test below
// enumerates the namer, so a name added to or dropped from it fails here until this list is updated.
const sealModifierNames = [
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
  'Seal Brown Roan',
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
const knownNames = new Set(shadeTargets.flatMap(target => target.names));

describe('Monterufolino coat colors and white markings (Equoria-3ejh8)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0 };
  const shadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Monterufolino.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.A_Agouti === 'a/a') {
        genotypeCounts['a/a']++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Monterufolino, and only listed genotypes roll', () => {
    expect(breedName).toBe('Monterufolino');
    expect(offList).toBe(0);
  });

  it('holds the Chestnut step (e/e 0.20, E/e 0.45, E/E 0.35) and keeps every other coat weight, shade weight and modifier', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4,
      'A/a': 0.3168,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.08,
      'A+/A': 0.0013,
      'A+/a': 0.0032,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const locus of ['Cr_Cream', 'G_Gray', 'Rn_Roan', 'Z_Silver', 'Ch_Champagne', 'W_DominantWhite']) {
      expect(Object.values(profile.alleleWeights[locus])).toEqual([1]);
    }
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.148,
      standard: 0.296,
      dark: 0.296,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias['Seal Brown']).toEqual(
      Object.fromEntries(['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(key => [key, 0.167])),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.08, pangare: 0.1, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 546, status: 'derived' });
  });

  it('holds the white markings at the Q-DESK-783 A step: small white stays, nothing is prohibited', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.11, blaze: 0.04, snip: 0.08 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.38,
      pastern: 0.33,
      sock: 0.17,
      stocking: 0.12,
    });
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });

  it('moves each white group exactly 5 points: broad face marks and high leg marks down, small marks kept or raised', () => {
    // Old: face none 0.50 strip 0.14 blaze 0.06 star 0.22 snip 0.08; legs coronet 0.36 pastern 0.30 sock 0.20 stocking 0.14.
    const { face, legSpecificProbabilities: legs } = profile.markingBias;
    expect(0.14 + 0.06 - (face.strip + face.blaze)).toBeCloseTo(0.05, 12);
    expect(face.none - 0.5).toBeCloseTo(0.05, 12);
    expect(face.star).toBe(0.22);
    expect(face.snip).toBe(0.08);
    expect(0.2 + 0.14 - (legs.sock + legs.stocking)).toBeCloseTo(0.05, 12);
    expect(legs.coronet + legs.pastern - 0.66).toBeCloseTo(0.05, 12);
  });

  it('moves visible Chestnut exactly one 5-point step and keeps the hidden red-factor carriers', () => {
    // Old: e/e 0.25, E/e 0.45, E/E 0.30.
    const weights = profile.alleleWeights.E_Extension;
    expect(0.25 - weights['e/e']).toBeCloseTo(0.05, 12);
    expect(weights['E/e']).toBeGreaterThanOrEqual(0.45);
    expect(weights['E/E'] - 0.3).toBeCloseTo(0.05, 12);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Agouti a/a': genotypeCounts['a/a'],
    })[label] / wholeRolls;

  it('rolls the Extension genotypes at the Chestnut step (e/e 20, E/e 45, E/E 35) and Agouti where it was', () => {
    for (const { label, percent } of genotypeShareTargets) {
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every shade and Seal Brown name within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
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
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        (tolerance * 100) / sampleDeviation(percent, wholeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(sealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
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
    const named = new Set();
    let genotypes = [{ E_Extension: 'E/e' }];
    for (const [locus, values] of Object.entries(choices)) {
      genotypes = genotypes.flatMap(genotype => values.map(value => ({ ...genotype, [locus]: value })));
    }
    for (const genotype of genotypes) {
      expect(getBaseColor(genotype)).toBe('sealBrown');
      for (const roanShows of [false, true]) {
        named.add(dilutedColorName(genotype, roanShows));
      }
    }
    const checked = new Set(['Seal Brown', ...sealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('never rolls Grey, Dun, Roan or Cream coats', () => {
    const unwanted = [...shadeCounts.keys()].filter(name =>
      /Grey|Dun|Roan|Grulla|Cream|Cremello|Palomino|Buckskin/.test(name),
    );
    expect(unwanted).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
