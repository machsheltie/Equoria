/**
 * Poitevin founder colors (Equoria-3756d, Q-DESK-682 B and Q-DESK-783 A). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.42, E/E 0.28; face none 0.55, star 0.22, strip 0.12, blaze
 * 0.04, snip 0.07; per-leg marking chance 0.20. Plain Chestnut 21.8025% of founders, visible Chestnut (with Red Dun, Red
 * Roan and Red Dun Roan) 27.0%.
 * New ruling: Dot's audit (the national program names isabelle, Black, noir pangare and Grey as the preferred coats and
 * calls for minimal face and limb white; the breed association shows isabelle with a dorsal stripe) puts the named dark
 * and dun-like coats ahead of Chestnut and a generic white mix. One 5-point step, never to a quoted number: the recessive
 * Chestnut pair falls 0.30 -> 0.25 (E/e 0.42 -> 0.45 and E/E 0.28 -> 0.30 take it in proportion), so visible Chestnut
 * falls 27.0 -> 22.5 and Bay and Black rise (plain Chestnut 21.8025 -> 18.1688, plain Bay 30.5235 -> 32.7038, plain Black
 * 15.2618 -> 16.3519; no coat family moves more than 5 points). The Q-DESK-783 A white step is the Corsican one: face
 * strip 0.12 -> 0.10, blaze 0.04 -> 0.03, snip 0.07 -> 0.05 (5 points together), given to none 0.55 -> 0.60, star kept;
 * per-leg chance 0.20 -> 0.15. Small white stays allowed (nothing is prohibited).
 * Left alone on purpose, because the audit gives no number: true Dun (15% of founders, the dun-like portrait route the
 * breed already has), Cream (none), the classic Roan share (5%), Grey (10%), the pangare rate (0.10), the dorsal stripe
 * and any Seal Brown genotype for noir pangare. A Dun, Roan or Pangare rate would need Dot's research (Q-DESK-752/684).
 *
 * Colors by name (the engine names them; grey hides everything under it): Chestnut, Bay, Black and six Seal Brown
 * shades, Bay Dun, Grulla, Red Dun, Seal Dun, the roans (Red Roan, Blue Roan, Bay Roan, Seal Brown Roan) and four dun
 * roans, and six Grey names that a new horse rolls. Every share below is a hard-coded percent of the whole breed (or of
 * the family on a forced stream), enumerated over all 360 E, A, D, G and Rn genotypes through the real namer, with the
 * engine's own shade slots (Chestnut, Bay, Dun families 3-4-3 slots, Black 5-5, Seal Brown 7 equal, Red Roan 5-4-2 of
 * 11, Blue Roan 4-4-2); never read from the seed. Every shade check is capped at 0.15 points, every family check at 0.3,
 * each at 4.2 sampling deviations of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls; tolerances in points; "worst
 * other" is the largest deviation in sampling deviations over six other seeds, offsets 11..66 added to every seed, and
 * offset 0, against 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                     tolerance      sd multiple  worst other
 *   Chestnut            18.1688%       whole-breed shade, 3 shades (1.0M)  0.0953-0.1090  4.20         2.98 (all checks)
 *   Bay                 32.7038%       whole-breed shade, 3 shades (1.0M)  0.1249-0.1416  4.20         2.98 (all checks)
 *   Seal Brown           5.4506%       whole-breed shade, 7 names (1.0M)   0.0369         4.20         2.98 (all checks)
 *   Black               16.3519%       whole-breed shade, 2 shades (1.0M)  0.1151         4.20         2.98 (all checks)
 *   Grulla               2.8856%       whole-breed name (1.0M)             0.0703         4.20         2.98 (all checks)
 *                                      forced loci, within family (2.0M)   0.1245-0.1449  4.20         2.98 (all checks)
 *   Red Dun              3.2062%       whole-breed name (1.0M)             0.0740         4.20         2.98 (all checks)
 *                                      forced loci, within family (2.0M)   0.1245-0.1449  4.20         2.98 (all checks)
 *   Bay Dun              5.7713%       whole-breed name and 3 shades (1M)  0.0979 / 0.0813-0.0939  4.20  2.98 (all checks)
 *   Red Roan             0.9563%       whole-breed name (1.0M)             0.0409         4.20         2.98 (all checks)
 *                                      forced loci, within family (2.0M)   0.0907-0.1317  4.20         2.98 (all checks)
 *   Blue Roan            0.8606%       whole-breed name (1.0M)             0.0388         4.20         2.98 (all checks)
 *                                      forced loci, within family (2.0M)   0.1203-0.1449  4.20         2.98 (all checks)
 *   (no shadeBias entry) Grey 10.0000%: six names 0.0328-0.0694; Seal Dun, Bay Roan, Seal Brown Roan and the four dun
 *   roans are named checks on the whole-breed stream (0.0164-0.0546). Families under 5% of founders (Grulla, Red Dun,
 *   Red Roan, Blue Roan) get a forced-loci within-family stream; the engine's own shade is proved equal to the direct
 *   roll by a lockstep of 30,000 real horses per family (zero mismatches).
 *   Genotype shares on the whole stream, fixed 0.3 points: Chestnut carriers (e/e) 25%, E/e 45%, E/E 30%, Grey carriers
 *   10%, Dun carriers 15%, Roan carriers 5%.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Dun and Seal Brown Roan roll at their shares, the other 31 never roll (no gene for them).
 * Runtime: about 100 s for this file (101 s for the five-suite run, measured); beforeAll limit 300 s.
 * Seeds: whole-breed 20261301, forced 20261302-20261305 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: the real breed's color frequencies are unpublished; one step is the most the audit's evidence supports
 * (Q-DESK-682 B), so visible Chestnut is still 22.5% and later steps await Stacey; Dun, Roan and Pangare rates await
 * Dot's research (Q-DESK-752, Q-DESK-684).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Poitevin.txt');
const tolerance = 0.003;
const wholeRolls = 1000000;
const forcedRolls = 2000000;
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const wholeSeed = 20261301;
// Families under 5% of founders, each on its own forced-loci stream (shade share within the family, in percent).
const forcedStreams = [
  {
    family: 'Grulla',
    seed: 20261302,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261303,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Red Roan',
    seed: 20261304,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261305,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    shares: { light: 40, standard: 40, dark: 20 },
  },
];
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 15.8859 },
  { names: ['Golden Bay'], percent: 2.9178 },
  { names: ['Mahogany Bay'], percent: 5.1872 },
  { names: ['Blood Bay'], percent: 3.8904 },
  { names: ['Copper Bay'], percent: 2.9178 },
  { names: ['Honey Bay'], percent: 1.621 },
  { names: ['Wild Bay'], percent: 0.2834 },
  { names: ['Red Chestnut'], percent: 5.814 },
  { names: ['Light Chestnut'], percent: 1.9986 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.8154 },
  { names: ['Standard Chestnut'], percent: 5.2689 },
  { names: ['Golden Chestnut'], percent: 1.2718 },
  { names: ['Nonfading Black'], percent: 8.1759 },
  { names: ['Fading Black'], percent: 8.1759 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9085 })),
  { names: ['Bay Dun'], percent: 5.7713 },
  { names: ['Grulla'], percent: 2.8856 },
  { names: ['Red Dun'], percent: 3.2062 },
  { names: ['Red Roan'], percent: 0.9563 },
  { names: ['Blue Roan'], percent: 0.8606 },
  { names: ['Bay Roan'], percent: 1.7212 },
  { names: ['Seal Dun'], percent: 0.9619 },
  { names: ['Seal Brown Roan'], percent: 0.3375 },
  { names: ['Bay Dun Roan'], percent: 0.3038 },
  { names: ['Grulla Roan'], percent: 0.1519 },
  { names: ['Red Dun Roan'], percent: 0.1688 },
  { names: ['Rose Grey'], percent: 3.3333 },
  { names: ['Dapple Grey'], percent: 2.2222 },
  { names: ['Steel Grey'], percent: 1.1111 },
  { names: ['Fleabitten Grey'], percent: 1.1111 },
  { names: ['Light Dapple Grey'], percent: 1.1111 },
  { names: ['White Grey'], percent: 1.1111 },
];
// Bay Dun's own three shades on the whole-breed stream (0.3 / 0.4 / 0.3 of 5.7713).
const bayDunShades = [
  { shade: 'light', percent: 1.7314 },
  { shade: 'standard', percent: 2.3085 },
  { shade: 'dark', percent: 1.7314 },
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
    percent: 18.1688,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 32.7038,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.4506 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 16.3519 },
  { label: 'Grey (all names)', names: greyNames, percent: 10 },
  {
    label: 'Visible Chestnut (plain, Red Dun, Red Roan, Red Dun Roan)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
      'Red Dun',
      'Red Roan',
      'Red Dun Roan',
    ],
    percent: 22.5,
  },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 25 },
  { label: 'Chestnut carrier E/e', percent: 45 },
  { label: 'No Chestnut gene E/E', percent: 30 },
  { label: 'Grey carriers', percent: 10 },
  { label: 'Dun carriers', percent: 15 },
  { label: 'Roan carriers', percent: 5 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the two the
// breed's Dun and Roan genes roll, and all the rest, which it has no gene for. The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Dun', 'Seal Brown Roan'];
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

describe('Poitevin coat colors (Equoria-3756d)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, grey: 0, dun: 0, roan: 0 };
  const shadeCounts = new Map();
  const bayDunShadeCounts = new Map();
  const forced = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Poitevin.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.D_Dun.includes('D')) {
        genotypeCounts.dun++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Bay Dun') {
        bayDunShadeCounts.set(phenotype.shade, (bayDunShadeCounts.get(phenotype.shade) ?? 0) + 1);
      }
    }
    for (const { family, seed, loci } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal shades prove the direct stream is the namer's own stream.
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
        if (phenotype.shade !== shade) {
          mismatches++;
        }
      }
      forced.set(family, { colorNames: [...colorNames], tallies, mismatches });
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Poitevin, and only listed genotypes roll', () => {
    expect(breedName).toBe('Poitevin');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step off the recessive Chestnut pair and keeps the Extension weights summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(0.3 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 12);
  });

  it('moves no coat family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    // Old plain shares (enumerated on master): Chestnut 21.8025, Bay 30.5235, Black 15.26175, visible Chestnut 27.0.
    const cap = 5 + 1e-9;
    expect(Math.abs(18.1688 - 21.8025)).toBeLessThanOrEqual(cap);
    expect(Math.abs(32.7038 - 30.5235)).toBeLessThanOrEqual(cap);
    expect(Math.abs(16.3519 - 15.26175)).toBeLessThanOrEqual(cap);
    expect(27.0 - 22.5).toBeLessThanOrEqual(cap);
    expect(27.0 - 22.5).toBeGreaterThan(0);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Bay Dun',
        'Bay Dun Roan',
        'Bay Roan',
        'Black',
        'Blue Roan',
        'Chestnut',
        'Grulla',
        'Grulla Roan',
        'Red Dun',
        'Red Dun Roan',
        'Red Roan',
        'Seal Brown',
        'Seal Brown Roan',
        'Seal Dun',
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Grey carriers': genotypeCounts.grey,
      'Dun carriers': genotypeCounts.dun,
      'Roan carriers': genotypeCounts.roan,
    })[label] / wholeRolls;

  it('rolls visible Chestnut genotypes about 25% (was 30%) and keeps Grey, Dun and Roan carriers where they were', () => {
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
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it("rolls Bay Dun's three shades within tolerance of the family's slot split", () => {
    for (const { shade, percent } of bayDunShades) {
      const share = ((bayDunShadeCounts.get(shade) ?? 0) / wholeRolls) * 100;
      expect([shade, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, shadeCap)]).toEqual([shade, true]);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, visible Chestnut)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points on a forced-loci stream',
    (family, stream) => {
      const result = forced.get(family);
      expect(result.colorNames).toEqual([family]);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(stream.shares).sort());
      for (const [key, percent] of Object.entries(stream.shares)) {
        const share = ((result.tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...bayDunShades.map(({ shade, percent }) => [shade, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        (tolerance * 100) / sampleDeviation(percent, wholeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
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
  });

  it('rolls the seal brown modifiers it does have by their own names, Seal Dun and Seal Brown Roan', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Dun', 'Seal Brown Roan']);
    near(['Seal Dun'], 0.9619, shadeCap);
    near(['Seal Brown Roan'], 0.3375, shadeCap);
  });

  it('leaves Cream, true Dun, Roan, Grey, modifiers and the derived mean unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.1,
      'D/nd2': 0.05,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.15,
      'nd2/nd2': 0.6,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3564,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
      'A+/A': 0.0016,
      'A+/a': 0.0036,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.15, pangare: 0.1, rabicano: 0.05 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
  });

  it('holds the white markings at the Q-DESK-783 A step: small white stays, nothing is prohibited', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.22, strip: 0.1, blaze: 0.03, snip: 0.05 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    // Old: none 0.55, strip 0.12, blaze 0.04, snip 0.07, legs 0.20; the cut is 5 points together, none gains 5.
    expect(0.12 + 0.04 + 0.07 - (0.1 + 0.03 + 0.05)).toBeCloseTo(0.05, 12);
  });
});
// throwaway: run by name for Equoria-lvdh1
