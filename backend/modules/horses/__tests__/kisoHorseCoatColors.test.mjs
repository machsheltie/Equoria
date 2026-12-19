/**
 * Kiso horse founder colors (Equoria-upc1k, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master 7b20a0582): E_Extension e/e 0.10, E/e 0.40, E/E 0.50; A_Agouti a/a 0.10, A/a 0.36, A/A 0.288,
 * A/At 0.144, At/At 0.018, At/a 0.09. Before Dun and Cream that was Chestnut 10, Black 9 and Bay family 81 percent.
 * Evidence: Nakamura et al. 2019 (J Vet Med Sci 81, tables 2-3) typed 149 Kiso horses registered 2009-2015: 140 Bay, three
 * Chestnut and six Buckskin; Takasu et al. 2011 lists 116 of 125 as Bay or Dark Bay, four Chestnut and five called buckskin dun,
 * with a small historical comparison naming Black. Both studies tested Extension, Agouti and Cream, not TBX3.
 * New ruling (Q-DESK-682 B: move only in the direction the research shows, one 5-point step per color, never to a quoted
 * number): Chestnut 10 -> 5 (e/e 0.10 -> 0.05, E/e 0.40, E/E 0.50 -> 0.55) and Black 9 -> 4 (a/a 0.10 -> 0.0421, so Black is
 * 0.95 x 0.0421 = 3.9995 percent). The freed ten points go to the Bay and Seal Brown family the studies show is typical (81 ->
 * 91.0005 percent before Dun and Cream; all of it Bay family, none to Chestnut, Black or Dun). The other A_Agouti genotypes
 * are scaled together and keep the Q-DESK-672 splits (A/A 0.64, A/At 0.32, At/At 0.04 of the A_ group; A/a 0.8, At/a 0.2 of the
 * second group): A/a 0.3832, A/A 0.3064, A/At 0.1533, At/At 0.0192, At/a 0.0958 (rounded to four places, sum 1). The family
 * received two steps because two colors gave up one step each; Bay itself rises from 54.7430 to 61.4980 percent of the breed and
 * Seal Brown from 7.4649 to 8.3904. True Dun (20 percent, D/nd1 and D/nd2), the single Cream (4 percent), white markings,
 * modifiers, shade maps, ratings and temperaments are unchanged: neither study tested TBX3, so routine Dun is left for Dot's
 * research. Existing horses keep their coats.
 *
 * Colors by name (the engine names them): Standard Chestnut (no shade map), Standard, Golden and Mahogany Bay, Nonfading and
 * Fading Black, seven Seal Brown shades, Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, Smoky Black, three Buckskin
 * and three Palomino names, and on the seal brown base Seal Dun, Seal Buckskin and Seal Brown Dunskin, each checked by its own
 * name. The breed has no Grey, Roan, Silver, Champagne, Pearl, Mushroom or pattern gene and a single Cream copy only, so no
 * other name rolls; every other seal brown modifier the namer can produce has a never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over
 * every E, A, Cr and D genotype of the real generator, with the shade rolled at every slot of the real namer (70,000 slots per
 * genotype), never read from the seed under test. Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15
 * points for a name or shade and 0.3 for a family or genotype. The E, A, D and Cream weight maps and the shade maps are also
 * pinned exactly, so a weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; shares of the whole breed; rolls and
 * tolerances in points; "worst" is the largest deviation in sampling deviations over the committed seed and six more, offsets
 * 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Bay                61.4980%       whole-breed names, 3 (1.6M)              0.1288-0.1430   4.20         1.81
 *                                     whole-breed family, plain (1.6M)         0.1616          4.20         1.30
 *   Bay Dun            15.3745%       whole-breed name (1.6M)                  0.1198          4.20         0.96
 *                                     direct selectShade, 3 shades (2.0M)      0.1361-0.1455   4.20         2.83
 *   Seal Brown         8.3904%        whole-breed names, 7 (1.6M)              0.0361          4.20         2.54
 *                                     whole-breed family, plain (1.6M)         0.0921          4.20         2.16
 *                                     direct selectShade, 7 names (2.0M)       0.1039          4.20         2.07
 *   Black              3.0716%        whole-breed names, 2 (1.6M)              0.0408          4.20         2.21
 *                                     whole-breed family, plain (1.6M)         0.0573          4.20         1.64
 *                                     direct selectShade, 2 names (2.0M)       0.1485          4.20         1.04
 *   Buckskin           2.5424%        whole-breed names, 3 (1.6M)              0.0290-0.0334   4.20         2.30
 *                                     direct selectShade, 3 names (2.0M)       0.1361-0.1455   4.20         2.86
 *   Palomino           0.1600%        whole-breed names, 3 (1.6M)              0.0073-0.0084   4.20         1.73
 *                                     direct selectShade, 3 names (2.0M)       0.1361-0.1455   4.20         1.59
 *   Grulla             0.7679%        whole-breed name (1.6M)                  0.0290          4.20         2.14
 *                                     direct selectShade, 5 shades (2.0M)      0.1188          4.20         1.78
 *   Red Dun            0.9600%        whole-breed name (1.6M)                  0.0324          4.20         1.93
 *                                     direct selectShade, 3 shades (2.0M)      0.1361-0.1455   4.20         2.41
 *   Smoky Black        0.1280%        whole-breed name (1.6M)                  0.0119          4.20         1.81
 *                                     lockstep only, 1 shade (2.0M)            exact           -            -
 *   No shadeBias entry, whole-breed names (1.6M), all 4.20 sampling deviations: Standard Chestnut 3.8400% (0.0638, worst 1.00),
 *   Seal Dun 2.0976% (0.0476, 1.18), Dunskin 0.6406% (0.0265, 1.35), Seal Buckskin 0.3496% (0.0196, 2.64), Seal Brown Dunskin
 *   0.0874% (0.0098, 2.37), Dunalino 0.0400% (0.0066, 2.13), Smoky Grulla 0.0320% (0.0059, 2.83).
 *   Dun names 20% (0.1328, 4.20, worst 0.72) and the twelve one-Cream names 4% (0.0651, 4.20, worst 2.54), both whole-breed.
 *   Genotype shares on the same stream (4.20, worst 2.54 over all seven seeds): e/e 5 (0.0724), Black E_ with a/a 3.9995 (0.0651),
 *   Bay family 91.0005 (0.0950), Cream carriers 4 (0.0651), true Dun 20 (0.1328).
 * Worst deviation over all checks and the seven seeds: 2.86 sampling deviations (Buckskin, Classic Buckskin, offset 33).
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's
 * shade and color name equal the direct roll's on the same random numbers (zero mismatches). Smoky Black has one shade (standard
 * 1), so its forced stream only proves the lockstep and its share is checked on the whole-breed stream. Standard Chestnut,
 * Seal Dun, Dunskin, Seal Buckskin, Seal Brown Dunskin, Dunalino and Smoky Grulla have no shade split, so there is nothing to
 * force inside them; each is a whole-breed name check at 4.2 sampling deviations of its own tiny share (halving or doubling it
 * fails). Seeds: whole-breed 20261501, forced 20261502 to 20261509. The committed seeds were fixed before any run.
 *
 * Documented cost (constants only, Q-DESK-682 B): Nakamura's 149 horses are 93.96 percent Bay, 2.01 percent Chestnut and 4.03
 * percent Buckskin; after one step the seed's visible Chestnut-based coats (Standard Chestnut, Red Dun, Palomino, Dunalino) are
 * 5 percent and its plain Black 3.0716 percent, and true Dun stays at 20 percent (Takasu: five of 125 called buckskin dun).
 * Later steps, and the TBX3 question, await Stacey and Dot.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Kiso horse.txt');
const wholeRolls = 1600000;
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
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  sealskin: 'Sealskin',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const blackNameOfShade = { standard: 'Nonfading Black', faded: 'Fading Black' };
const buckskinNameOfShade = { burnished: 'Classic Buckskin', golden: 'Golden Buckskin', cream: 'Buttermilk Buckskin' };
const palominoNameOfShade = { copper: 'Dark Palomino', golden: 'Golden Palomino', pale: 'Light Palomino' };

// Equoria-upc1k: forced-loci streams for every family with a shade split under about 6 percent of the breed (Seal Brown,
// Black, Buckskin, Palomino, Grulla, Red Dun) plus Bay Dun and Smoky Black. Each share is a hard-coded percent of the family.
// The roll is the engine's own selectShade on the seed weights, the call calculateBreedPhenotype makes.
const common = { G_Gray: 'g/g', Rn_Roan: 'rn/rn' };
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261502,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: sealNameOfShade,
    shares: Object.fromEntries(sealNames.map(name => [name, 14.2857])),
  },
  {
    family: 'Black',
    seed: 20261503,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: blackNameOfShade,
    shares: { 'Nonfading Black': 50, 'Fading Black': 50 },
  },
  {
    family: 'Buckskin',
    seed: 20261504,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: buckskinNameOfShade,
    shares: { 'Classic Buckskin': 30, 'Golden Buckskin': 40, 'Buttermilk Buckskin': 30 },
  },
  {
    family: 'Palomino',
    seed: 20261505,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: palominoNameOfShade,
    shares: { 'Dark Palomino': 30, 'Golden Palomino': 40, 'Light Palomino': 30 },
  },
  {
    family: 'Grulla',
    seed: 20261506,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261507,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Bay Dun',
    seed: 20261508,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Smoky Black',
    seed: 20261509,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    shares: { standard: 100 },
  },
];
// Seal brown modifiers the profile can roll: Dun (D/nd1, D/nd2) and one Cream copy on the seal brown base.
const rollingSealModifierNames = ['Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];
// Every other name the namer gives a seal brown base: the profile has no gene (or no double Cream) for it.
const absentSealModifierNames = [
  'Seal Brown Roan',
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
// Double-Cream and other base colors the profile cannot produce (one Cream copy at most, no Grey, Roan or pattern).
const neverRollNames = ['Perlino', 'Cremello', 'Smoky Cream', 'Brindle', 'Champagne', 'Silver Bay'];
// Equoria-upc1k: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 24.59919 },
  { names: ['Golden Bay'], percent: 18.4494 },
  { names: ['Mahogany Bay'], percent: 18.4494 },
  { names: ['Standard Chestnut'], percent: 3.84 },
  { names: ['Nonfading Black'], percent: 1.53581 },
  { names: ['Fading Black'], percent: 1.53581 },
  ...sealNames.map(name => ({ names: [name], percent: 1.19863 })),
  { names: ['Bay Dun'], percent: 15.3745 },
  { names: ['Red Dun'], percent: 0.96 },
  { names: ['Grulla'], percent: 0.7679 },
  { names: ['Seal Dun'], percent: 2.0976 },
  { names: ['Dunskin'], percent: 0.6406 },
  { names: ['Dunalino'], percent: 0.04 },
  { names: ['Smoky Grulla'], percent: 0.032 },
  { names: ['Seal Brown Dunskin'], percent: 0.0874 },
  { names: ['Golden Buckskin'], percent: 1.02497 },
  { names: ['Buttermilk Buckskin'], percent: 0.76872 },
  { names: ['Classic Buckskin'], percent: 0.76872 },
  { names: ['Seal Buckskin'], percent: 0.3496 },
  { names: ['Smoky Black'], percent: 0.12798 },
  { names: ['Golden Palomino'], percent: 0.064 },
  { names: ['Light Palomino'], percent: 0.048 },
  { names: ['Dark Palomino'], percent: 0.048 },
];
const familyShareTargets = [
  { label: 'Chestnut (plain)', names: ['Standard Chestnut'], percent: 3.84 },
  { label: 'Bay (plain)', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 61.49799 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 8.39041 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 3.07162 },
  {
    label: 'Dun (all names)',
    names: ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun', 'Dunskin', 'Dunalino', 'Smoky Grulla', 'Seal Brown Dunskin'],
    percent: 20,
  },
  {
    label: 'Cream, one copy (all names)',
    names: [
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Classic Buckskin',
      'Seal Buckskin',
      'Smoky Black',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Dunskin',
      'Dunalino',
      'Smoky Grulla',
      'Seal Brown Dunskin',
    ],
    percent: 4,
  },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 5 },
  { label: 'Black (E_ with a/a)', percent: 3.9995 },
  { label: 'Bay family (E_ with A_)', percent: 91.0005 },
  { label: 'Cream carriers (n/Cr)', percent: 4 },
  { label: 'true Dun (D/nd1, D/nd2)', percent: 20 },
];
const knownNames = new Set(shadeTargets.flatMap(target => target.names));
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Kiso horse coat colors (Equoria-upc1k)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const flags = new Set();
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Kiso horse.txt'));
    const rng = seededRng(20261501);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        bump('chestnut');
      } else if (genotype.A_Agouti === 'a/a') {
        bump('black');
      } else {
        bump('bayFamily');
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        bump('cream');
      }
      if (genotype.D_Dun.includes('D/')) {
        bump('dun');
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, loci, nameOfShade } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = nameOfShade ? nameOfShade[shade] : shade;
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
        const expectedName = nameOfShade ? nameOfShade[shade] : family;
        if (phenotype.shade !== (nameOfShade ? 'standard' : shade) || phenotype.colorName !== expectedName) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Kiso horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Kiso horse');
    expect(offList).toBe(0);
  });

  it('takes Chestnut and Black one 5-point step each (Q-DESK-682 B) and keeps every weight map summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.4, 'E/E': 0.55 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.0421,
      'A/a': 0.3832,
      'A/A': 0.3064,
      'A/At': 0.1533,
      'At/At': 0.0192,
      'At/a': 0.0958,
    });
    for (const locus of ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // Old e/e 0.10: exactly one 5-point step; old Black 9: 0.95 x 0.0421 = 3.9995, one 5-point step (not the 3.1 of Nakamura).
    expect(0.1 - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 12);
    const black = (1 - profile.alleleWeights.E_Extension['e/e']) * profile.alleleWeights.A_Agouti['a/a'];
    expect(0.09 - black).toBeCloseTo(0.05, 3);
  });

  it('keeps the Q-DESK-672 seal brown splits of the A_ group (0.64, 0.32, 0.04) and of the second group (0.8, 0.2)', () => {
    const weights = profile.alleleWeights.A_Agouti;
    const p = weights['A/A'] + weights['A/At'] + weights['At/At'];
    const q = weights['A/a'] + weights['At/a'];
    expect(weights['A/A'] / p).toBeCloseTo(0.64, 3);
    expect(weights['A/At'] / p).toBeCloseTo(0.32, 3);
    expect(weights['At/At'] / p).toBeCloseTo(0.04, 2);
    expect(weights['A/a'] / q).toBeCloseTo(0.8, 3);
    expect(weights['At/a'] / q).toBeCloseTo(0.2, 3);
  });

  it('fails if the old weights return: neither the old E_Extension nor the old A_Agouti map is the seed', () => {
    expect(profile.alleleWeights.E_Extension).not.toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.1);
    expect(Math.abs((genotypeCounts.chestnut / wholeRolls) * 100 - 10)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.black / wholeRolls) * 100 - 9)).toBeGreaterThan(4);
  });

  it('leaves true Dun, Cream, every other locus, the shade maps and the white markings as they were', () => {
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.1,
      'D/nd2': 0.1,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.15,
      'nd2/nd2': 0.55,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.04 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const locus of ['G_Gray', 'Rn_Roan', 'Z_Silver', 'Ch_Champagne', 'Prl_Pearl']) {
      expect([locus, Object.values(profile.alleleWeights[locus])]).toEqual([locus, [1]]);
    }
    expect(profile.shadeBias).toEqual({
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      Bay: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown': {
        standard: 0.143,
        dark: 0.143,
        light: 0.143,
        sealskin: 0.143,
        black: 0.143,
        mahogany: 0.143,
        chocolate: 0.143,
      },
      Black: { standard: 0.5, faded: 0.5 },
      Buckskin: { cream: 0.3, golden: 0.4, burnished: 0.3 },
      Palomino: { pale: 0.3, golden: 0.4, copper: 0.3 },
      'Smoky Black': { standard: 1 },
    });
    expect(profile.markingBias.face).toEqual({ none: 0.58, star: 0.18, strip: 0.12, blaze: 0.04, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0.04 });
  });

  it('documents the cost of one step as constants: the studies stay ahead of the seed', () => {
    const nakamura = { horses: 149, bay: 140, chestnut: 3, buckskin: 6 };
    const seed = { chestnutBased: 5, plainBlack: 3.07162, dun: 20 };
    expect(nakamura.bay + nakamura.chestnut + nakamura.buckskin).toBe(nakamura.horses);
    expect((nakamura.chestnut / nakamura.horses) * 100).toBeCloseTo(2.01, 2);
    expect(seed.chestnutBased - (nakamura.chestnut / nakamura.horses) * 100).toBeCloseTo(2.99, 2);
    // Visible Chestnut-based coats: Standard Chestnut 3.84 + Red Dun 0.96 + Palomino 0.16 + Dunalino 0.04 = 5.
    expect(3.84 + 0.96 + 0.16 + 0.04).toBeCloseTo(seed.chestnutBased, 10);
    // Before the step they were 7.68 + 1.92 + 0.32 + 0.08 = 10.
    expect(7.68 + 1.92 + 0.32 + 0.08).toBeCloseTo(10, 10);
    // Plain Black was 6.912 percent (3.456 + 3.456) and is 3.0716 percent: lowered by 3.84, within one 5-point step.
    expect(6.912 - seed.plainBlack).toBeCloseTo(3.84, 2);
    expect(seed.dun).toBe(20);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls the genotype families within their tolerance of the hard-coded shares', () => {
    const counts = {
      'Chestnut carriers (e/e)': genotypeCounts.chestnut,
      'Black (E_ with a/a)': genotypeCounts.black,
      'Bay family (E_ with A_)': genotypeCounts.bayFamily,
      'Cream carriers (n/Cr)': genotypeCounts.cream,
      'true Dun (D/nd1, D/nd2)': genotypeCounts.dun,
    };
    for (const { label, percent } of genotypeTargets) {
      const share = (counts[label] / wholeRolls) * 100;
      expect([label, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, familyCap)]).toEqual([
        label,
        true,
      ]);
    }
  });

  it('rolls only the named coats: no Grey, Roan, Silver, Champagne, Pearl, Mushroom, pattern or white', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
    expect([...flags]).toEqual([]);
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Chestnut, Bay, Seal Brown, Black, Dun, Cream; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(rollingSealModifierNames)('rolls %s by its own name (the modifier on the seal brown base)', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  for (const { family, nameOfShade, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { colorNames, tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      const expectedNames = nameOfShade ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = percent === 100 ? 0 : shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) <= limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares)
          .filter(([, percent]) => percent < 100)
          .map(([key, percent]) => [`${family} ${key}`, deviationsInTolerance(percent, forcedRolls, shadeCap)]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each([...neverRollNames, ...absentSealModifierNames])(
    'never rolls %s (no gene or no second Cream copy for it in this profile)',
    name => {
      expect([name, shadeCounts.has(name)]).toEqual([name, false]);
    },
  );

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
    const checked = new Set(['Seal Brown', ...rollingSealModifierNames, ...absentSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
