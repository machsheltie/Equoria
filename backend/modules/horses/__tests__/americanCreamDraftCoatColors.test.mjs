/**
 * American Cream Draft coat colors (Equoria-2nchm, owner ruling Q-DESK-693 with Q-DESK-681). Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed on master before this round): Cr_Cream n/n 0.98, n/Cr 0.02 (a documented default, owner question
 * queued), so 1.6192% of starters read Gold Cream Champagne. New ruling: about 0.5% single Cream carriers and no double
 * Cream founders, so n/Cr 0.005 and n/n 0.995; Cr/Cr stays out of the allowed list. Gold Cream Champagne falls 1.6192 ->
 * 0.4048 (the Cream carriers on the 92% with Champagne and a red base). Nothing else in the seed moves: the Champagne
 * starter mix (Q-DESK-680) and the one-copy Sabino 1 flag (Q-DESK-683) stay as they were and wait on Dot's research.
 *
 * Colors by name (the engine names them; no Grey, Roan, Dun, Tobiano or white-pattern gene rolls): Gold, Classic, Amber and
 * Sable Champagne, four Chestnut names, Bay and Black names, six Seal Brown shades, the one-Cream names (Gold, Classic,
 * Amber and Sable Cream Champagne, Classic Palomino, Classic Buckskin, Smoky Black, Seal Buckskin). Every share below is a
 * hard-coded percent of the whole breed (or of the family on a forced stream), enumerated over all 648 genotypes through
 * the real namer with the engine's own shade slots (Gold Champagne 3-5-3 of 11, Amber and Classic Champagne 3-4-3 of 10);
 * never read from the seed. Every name check is capped at 0.15 points (the Gold Champagne family at 0.3), each at 4.2
 * sampling deviations of its own share.
 *
 * Coverage table (every family with a shadeBias entry in the seed; rolls; tolerances in points; "worst other" is the
 * largest deviation in sampling deviations over six other seeds, offsets 11..66 added to every seed, and offset 0,
 * against 4.2):
 *   family (shadeBias)   share of breed  stream (rolls)                          tolerance                    sd multiple  worst other
 *   Chestnut            7.0047%         whole-breed names, 4 names (500k)       0.0363-0.0980 (family 0.1516)4.20         under 4.2 (all six pass)
 *   Bay                 0.3667%         whole-breed names, 3 names (500k)       0.0197-0.0227 (family 0.0359)4.20         under 4.2 (all six pass)
 *   Seal Brown          0.0630%         whole-breed plain family, 7 names       0.0056 each (family 0.0149)  4.20         under 4.2 (all six pass)
 *   Black               0.5254%         whole-breed names, 2 names (500k)       0.0304 (family 0.0429)       4.20         under 4.2 (all six pass)
 *   Gold Champagne      80.5552%        whole-breed name (500k)                 0.2351                       4.20         under 4.2 (all six pass)
 *                                       forced loci, 3 shades, within (2.0M)    0.1323-0.1479                4.20         under 4.2 (all six pass)
 *   Classic Champagne   6.0416%         whole-breed name (500k)                 0.1415                       4.20         under 4.2 (all six pass)
 *                                       forced loci, 3 shades, within (2.0M)    0.1361-0.1455                4.20         under 4.2 (all six pass)
 *   Amber Champagne     4.2182%         whole-breed name (500k)                 0.1194                       4.20         under 4.2 (all six pass)
 *                                       forced loci, 3 shades, within (2.0M)    0.1361-0.1455                4.20         under 4.2 (all six pass)
 *   (no shadeBias entry) Sable Champagne 0.7250%, the Cream names (0.0003-0.4048%), Bay and Black names are named checks
 *   on the whole-breed stream. The engine's own shade is proved equal to the direct roll by a lockstep of 30,000 real
 *   horses per Champagne family (zero mismatches).
 *   Genotype shares on the whole stream: Cream carriers (n/Cr) 0.5%, no Cream (n/n) 99.5%, Champagne n/n 8%, Ch/n 55%,
 *   Ch/Ch 37%, red base (e/e) 88%, Sabino 1 carriers 15%, each at 4.2 sampling deviations (cap 0.3 points).
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Sable Champagne, Sable Cream Champagne and Seal Buckskin roll at their shares, the other 30 never
 * roll (no gene for them).
 * Runtime: about 60 s for this file (66.5 s with the real-DB file, measured through the lock); beforeAll limit 300 s.
 * Seeds: whole-breed 20261401, forced 20261402-20261404 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: the real breed's color frequencies are unpublished; the single-Cream rate is the owner's
 * "about 0.5 percent" (Q-DESK-693), the Champagne starter mix and the Sabino 1 flag wait on Dot's research.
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
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Cream Draft.txt');
const wholeRolls = 500000;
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
const wholeSeed = 20261401;
// The three Champagne families, each on its own forced-loci stream (shade share within the family, in percent).
const forcedStreams = [
  {
    family: 'Gold Champagne',
    seed: 20261402,
    loci: { E_Extension: 'e/e', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 27.2727, standard: 45.4545, dark: 27.2727 },
  },
  {
    family: 'Amber Champagne',
    seed: 20261403,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/A', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 30, standard: 70 },
  },
  {
    family: 'Classic Champagne',
    seed: 20261404,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 30, standard: 40, dark: 30 },
  },
];
// Percent of the whole breed, hard-coded (see the header for the arithmetic). Gold Champagne's three shades are checked on
// its forced stream, so the whole stream checks the name.
const nameTargets = [
  { names: ['Gold Champagne'], percent: 80.5552, cap: familyCap },
  { names: ['Classic Champagne'], percent: 6.0416, cap: shadeCap },
  { names: ['Amber Champagne'], percent: 4.1808, cap: shadeCap },
  { names: ['Wild Amber Champagne'], percent: 0.0373, cap: shadeCap },
  { names: ['Red Chestnut'], percent: 2.2415, cap: shadeCap },
  { names: ['Light Chestnut'], percent: 0.7705, cap: shadeCap },
  { names: ['Dark Chestnut'], percent: 0.7355, cap: shadeCap },
  { names: ['Liver Chestnut'], percent: 0.7355, cap: shadeCap },
  { names: ['Standard Chestnut'], percent: 2.0314, cap: shadeCap },
  { names: ['Golden Chestnut'], percent: 0.4903, cap: shadeCap },
  { names: ['Sable Champagne'], percent: 0.725, cap: shadeCap },
  { names: ['Gold Cream Champagne'], percent: 0.4048, cap: shadeCap },
  { names: ['Fading Black'], percent: 0.2627, cap: shadeCap },
  { names: ['Nonfading Black'], percent: 0.2627, cap: shadeCap },
  { names: ['Standard Bay'], percent: 0.1781, cap: shadeCap },
  { names: ['Golden Bay'], percent: 0.0327, cap: shadeCap },
  { names: ['Mahogany Bay'], percent: 0.0582, cap: shadeCap },
  { names: ['Blood Bay'], percent: 0.0436, cap: shadeCap },
  { names: ['Copper Bay'], percent: 0.0327, cap: shadeCap },
  { names: ['Honey Bay'], percent: 0.0182, cap: shadeCap },
  { names: ['Wild Bay'], percent: 0.0032, cap: shadeCap },
  { names: ['Classic Palomino'], percent: 0.01232, cap: shadeCap },
  { names: ['Golden Palomino'], percent: 0.0088, cap: shadeCap },
  { names: ['Light Palomino'], percent: 0.00528, cap: shadeCap },
  { names: ['Dark Palomino'], percent: 0.004224, cap: shadeCap },
  { names: ['Chocolate Palomino'], percent: 0.002816, cap: shadeCap },
  { names: ['Isabella Palomino'], percent: 0.00176, cap: shadeCap },
  { names: ['Classic Cream Champagne'], percent: 0.0304, cap: shadeCap },
  { names: ['Amber Cream Champagne'], percent: 0.021009, cap: shadeCap },
  { names: ['Wild Amber Cream Champagne'], percent: 0.000188, cap: shadeCap },
  ...sealNames.map(name => ({ names: [name], percent: 0.0105, cap: shadeCap })),
  { names: ['Sable Cream Champagne'], percent: 0.0036, cap: shadeCap },
  { names: ['Smoky Black'], percent: 0.0026, cap: shadeCap },
  { names: ['Classic Buckskin'], percent: 0.000822, cap: shadeCap },
  { names: ['Golden Buckskin'], percent: 0.000512, cap: shadeCap },
  { names: ['Buttermilk Buckskin'], percent: 0.000311, cap: shadeCap },
  { names: ['Copper Buckskin'], percent: 0.000183, cap: shadeCap },
  // Seal Buckskin and Wild Buckskin are a handful of horses in a million: one check each group.
  { names: ['Seal Buckskin'], percent: 0.0003, cap: shadeCap },
  { names: ['Buttermilk Buckskin', 'Wild Buckskin'], percent: 0.00033, cap: shadeCap },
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
    percent: 7.0047,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 0.3667,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 0.063 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 0.5254 },
  {
    label: 'Cream carriers on Champagne (Gold, Classic, Amber, Sable Cream Champagne)',
    names: ['Gold Cream Champagne', 'Classic Cream Champagne', 'Amber Cream Champagne', 'Sable Cream Champagne'],
    percent: 0.46,
  },
  {
    label: 'Cream carriers without Champagne (Classic Palomino, Classic Buckskin, Smoky Black, Seal Buckskin)',
    names: [
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
      'Classic Buckskin',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Copper Buckskin',
      'Wild Buckskin',
      'Smoky Black',
      'Seal Buckskin',
    ],
    percent: 0.0399,
  },
];
const genotypeShareTargets = [
  { label: 'Cream carriers (n/Cr)', percent: 0.5 },
  { label: 'No Cream (n/n)', percent: 99.5 },
  { label: 'No Champagne (n/n)', percent: 8 },
  { label: 'One Champagne copy (Ch/n)', percent: 55 },
  { label: 'Two Champagne copies (Ch/Ch)', percent: 37 },
  { label: 'Red base (e/e)', percent: 88 },
  { label: 'Sabino 1 carriers', percent: 15 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the three the
// breed's Champagne and Cream genes roll, and all the rest, which it has no gene for (Seal Dun and Seal Brown Roan among
// them: no Dun or Roan gene). The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Sable Champagne', 'Sable Cream Champagne', 'Seal Buckskin'];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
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
// Two-Cream names on any base: Cr/Cr is not allowed, so none of them can roll.
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream', 'Ivory Champagne'];
const knownNames = new Set(nameTargets.flatMap(target => target.names));

describe('American Cream Draft coat colors (Equoria-2nchm)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {
    creamCarrier: 0,
    noCream: 0,
    champagneNone: 0,
    champagneOne: 0,
    champagneTwo: 0,
    redBase: 0,
    sabino: 0,
  };
  const shadeCounts = new Map();
  const forced = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Cream Draft.txt'));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.Cr_Cream === 'n/Cr' ? 'creamCarrier' : 'noCream']++;
      genotypeCounts[
        { 'n/n': 'champagneNone', 'Ch/n': 'champagneOne', 'Ch/Ch': 'champagneTwo' }[genotype.Ch_Champagne]
      ]++;
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts.redBase++;
      }
      if (genotype.SB1_Sabino1.includes('SB1')) {
        genotypeCounts.sabino++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSplash', 'hasTobiano', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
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

  it('reads its own seed file: the parsed breed name is exactly American Cream Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('American Cream Draft');
    expect(offList).toBe(0);
  });

  it('allows one Cream copy and no Cream pair, at about 0.5 percent single Cream carriers (Q-DESK-693)', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
    const sum = Object.values(profile.alleleWeights.Cr_Cream).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // The old default was 0.02 (Gold Cream Champagne 1.6192%); the ruling lowers it, never raises it.
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBeLessThan(0.02);
  });

  it('keeps the Champagne starter mix, the Sabino 1 flag and the other loci as they were (deferred)', () => {
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.08, 'Ch/n': 0.55, 'Ch/Ch': 0.37 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.85, 'SB1/n': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.88, 'E/e': 0.1, 'E/E': 0.02 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.2376,
      'A/A': 0.095,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.06,
      'A+/A': 0.001,
      'A+/a': 0.0024,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 });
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
    expect(profile.shadeBias['Gold Champagne']).toEqual({ light: 0.25, standard: 0.5, dark: 0.25 });
    expect(profile.shadeBias['Amber Champagne']).toEqual({ light: 0.3, standard: 0.7 });
    expect(profile.shadeBias['Classic Champagne']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Amber Champagne',
        'Bay',
        'Black',
        'Chestnut',
        'Classic Champagne',
        'Gold Champagne',
        'Seal Brown',
        'Amber Cream Champagne',
        'Buckskin',
        'Classic Cream Champagne',
        'Cremello',
        'Gold Cream Champagne',
        'Ivory Champagne',
        'Palomino',
        'Perlino',
        'Sable Champagne',
        'Sable Cream Champagne',
        'Seal Buckskin',
        'Seal Perlino',
        'Smoky Cream',
        'Wild Amber Champagne',
        'Wild Amber Cream Champagne',
        'Wild Buckskin',
        'Wild Perlino',
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Cream carriers (n/Cr)': genotypeCounts.creamCarrier,
      'No Cream (n/n)': genotypeCounts.noCream,
      'No Champagne (n/n)': genotypeCounts.champagneNone,
      'One Champagne copy (Ch/n)': genotypeCounts.champagneOne,
      'Two Champagne copies (Ch/Ch)': genotypeCounts.champagneTwo,
      'Red base (e/e)': genotypeCounts.redBase,
      'Sabino 1 carriers': genotypeCounts.sabino,
    })[label] / wholeRolls;

  it('rolls single Cream carriers at 0.5 percent and keeps the Champagne, base and Sabino 1 shares where they were', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap) / 100;
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < limit]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    expect(shadeCounts.get('Gold Cream Champagne')).toBeGreaterThan(0);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points; Gold Champagne 0.3)', () => {
    for (const { names, percent, cap } of nameTargets) {
      near(names, percent, cap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, Cream with and without Champagne)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Gold Cream Champagne, the single-Cream route on a red base, at 0.4048 of the breed (was 1.6192)', () => {
    near(['Gold Cream Champagne'], 0.4048, shadeCap);
    expect(shareOf(['Gold Cream Champagne']) * 100).toBeLessThan(0.6);
  });

  it('rolls no pattern flag but Sabino 1, and no horse reads white, Appaloosa, Tobiano, Frame, Splash or Brindle', () => {
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.85, 'SB1/n': 0.15 });
    expect([...flags]).toEqual([]);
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

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (name, shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...nameTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, cap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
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

  it.each(doubleCreamNames)('never rolls the two-Cream coat %s (Cr/Cr is not allowed)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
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
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
  });

  it('rolls the seal brown modifiers it does have by their own names, Sable Champagne, Sable Cream Champagne and Seal Buckskin', () => {
    expect(rollingSealModifierNames).toEqual(['Sable Champagne', 'Sable Cream Champagne', 'Seal Buckskin']);
    for (const name of rollingSealModifierNames) {
      const { names, percent } = nameTargets.find(target => target.names.includes(name));
      near(names, percent, shadeCap);
    }
  });

  it('keeps the white markings and modifier prevalences as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.15, star: 0.22, strip: 0.16, blaze: 0.3, snip: 0.17 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.55);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.1, flaxen: 0.2, pangare: 0.1, rabicano: 0.03 });
  });
});
