/**
 * Sandalwood Pony coat colors (Equoria-f9ys0). The bead's targets are game estimates from a 102-pony Central
 * Sumba survey, never shown to players, as shares of the whole generated breed in eleven exclusive categories:
 *   Bay 22.55   Chestnut 18.63   Black 14.71   Cremello appearance 12.75 (double cream)   Brown 10.78 (Seal Brown,
 *   owner ruling Q-DESK-672)   Palomino 9.8   Dark gray 4.9 + Gray 1.96 (one gray family, 6.86)   Skewbald 0.98
 *   (tobiano, flag on any coat)   Roan 0.98   White (mechanism unknown) 1.96
 * Shade targets inside Bay, Chestnut, Black and Palomino are the bead's fractions of their family.
 *
 * Old contract (before this bead round): white 1.96 was mapped to one-copy dominant white W4/w 0.0196, W4/W4
 * disallowed. New ruling, owner Q-DESK-743 B and Q-DESK-744 (2026-12-14): the unsupported dominant-white stand-in is
 * removed (W_DominantWhite is w/w only; the real white gene is not identified) and its 2 percent is redistributed
 * proportionally over every other coat, each share scaled by 100 / 98.04 (an owner-set exception to the 5-point step
 * rule). Because every other locus was fitted on the horses white leaves, dropping the locus pair alone scales every
 * share by that factor and no other weight moves. Known colors keep the balanced fit; gray stays combined; tobiano
 * (skewbald) is UNVERIFIED and kept as it was, with no exclusion. The white markings take the one Q-DESK-783 A step
 * (survey: a face mark on 8 of 102 ponies, a leg mark on 8 of 102).
 *
 * Redistributed bead targets (bead / 0.9804, percent of all horses): Bay 23.0008, Chestnut 19.0024, Black 15.0041,
 * Cremello family 13.0049, Seal Brown 10.9955, Palomino 9.9959, gray 6.9971, tobiano 0.9996, Roan 0.9996.
 *
 * KNOWN COST (seed header; owner questions Q-DESK-743 and 744 answered): cream is independent of base colour and the
 * 20% At rule caps Seal Brown at one fifth of the bay-type horses, so the exact coat-name enumeration of the 144
 * allowed genotypes (hard-coded below, never read from the seed) is: Bay 24.2176, Chestnut 21.1959, plain Black 13.3723
 * plus Smoky Black 2.5268, Cremello family 13.9026 (Perlino 5.1531, Cremello 4.5654, Smoky Cream 2.8803, Seal Perlino
 * 1.3038), Seal Brown 6.0533, Palomino 4.0051, unlisted Buckskin 4.5760 and Seal Buckskin 1.1438, Roan 1.0073, gray
 * 6.9993, tobiano 1.0000. Bay, Chestnut, Black and Cremello run above their targets; Seal Brown and Palomino fall short.
 * Each shade keeps the bead's exact fraction of its family; the black shades are fractions of PLAIN black.
 *
 * Classified in the order tobiano, gray, then the coat name. Modifiers on the seal brown base have their own names:
 * Seal Buckskin, Seal Perlino and Seal Brown Roan roll; the other 30 names the real namer can produce never roll (no
 * gene for them). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight. W4 (any dominant white) never rolls.
 *
 * Streams (one whole-breed stream through the real generator and namer; the generator costs about 70 microseconds a
 * horse under jest). Stream sizes are hard-coded constants; the sizing test reads those same constants and fails below
 * a literal 4 sampling deviations, so cutting the stream fails it. Every tolerance is the smaller of the cap (0.15
 * points for a shade or name, 0.3 for a family or locus pair) and 4.2 sampling deviations of its own share.
 * Coverage (percent of all horses; tolerance in points; sd multiple at 800,000 horses, seed 20261401):
 *   family            share    checks                                              tolerance      sd multiple
 *   Bay               24.2176  family; 6 shades 1.2109-11.8666                     0.2012; 0.0514-0.15   4.20; 4.15-4.20
 *   Chestnut          21.1959  family; 5 shades 1.4837-6.7827                       0.1919; 0.0568-0.1181 4.20
 *   Black (plain)     13.3723  family; 2 shades 3.0756 and 10.2967                  0.1598; 0.0811-0.1427 4.20
 *   Palomino           4.0051  family; 6 shades 0.2003-1.4018                       0.0921; 0.0210-0.0552 4.20
 *   Seal Brown         6.0533  family; 7 equal shades 0.8648                        0.1120; 0.0435        4.20
 *   Buckskin (plain)   4.5760  family; 4 shades 0.4576-2.0592                       0.0981; 0.0317-0.0667 4.20
 *   Smoky Black        2.5268  name                                                0.0737                4.20
 *   (no shadeBias entry) Cremello family 13.9026 (0.1625) and its four names (Perlino 5.1531 at 0.1038 and the rest),
 *   Roan 1.0073 (0.0469) and its seven names (Seal Brown Roan 0.0882 at 0.0139), Seal Buckskin 1.1438 (0.0499), gray
 *   6.9993 (0.1198), tobiano 1.0000 (0.0467); nine locus-pair shares (cap 0.3, e.g. E e/e 32.69 at 0.2203); all 4.20.
 * Runtime: about 60 s for this file; beforeAll limit 150 s.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sandalwood Pony.txt');
const wholeSeed = 20261401;
// Hard-coded stream size: the 4 sampling deviation need of the tightest check (Standard Bay 11.8666 at 0.15 points
// is about 744,000 horses). The sizing test reads this same constant.
const wholeRolls = 800000;
const spaceGenotypes = 192;
const spaceDraws = 40;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;

const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
// One tolerance function for every check: the cap, or 4.2 sampling deviations of the share if that is smaller.
const shareTolerance = (percent, cap) => Math.min(cap, sigmas * sampleDeviation(percent, wholeRolls));

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealBrownKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
];
const cremelloNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const roanNames = [
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Palomino Roan',
  'Buckskin Roan',
  'Perlino Roan',
];

// The bead's targets scaled by 100 / 98.04 (Q-DESK-743 B), percent of all horses.
const redistributed = {
  bay: 23.0008,
  chestnut: 19.0024,
  black: 15.0041,
  cremello: 13.0049,
  sealBrown: 10.9955,
  palomino: 9.9959,
  gray: 6.9971,
  tobiano: 0.9996,
  roan: 0.9996,
};
// Exact enumeration of the 144 allowed genotypes through the real namer, percent of all horses (see the header).
const exact = {
  bay: 24.2176,
  bayShaded: 23.9776, // bay without Wild Bay, which has no shade weight
  chestnut: 21.1959,
  blackPlain: 13.3723,
  smokyBlack: 2.5268,
  cremello: 13.9026,
  sealBrown: 6.0533,
  palomino: 4.0051,
  buckskinPlain: 4.576,
  buckskinShaded: 4.5307, // buckskin without Wild Buckskin
  sealBuckskin: 1.1438,
  roan: 1.0073,
  gray: 6.9993,
  tobiano: 1.0,
};
const blackFamily = 15.8991; // plain black 13.3723 + Smoky Black 2.5268
const buckskinFamily = 5.7198; // Buckskin 4.5760 + Seal Buckskin 1.1438

// Each shade check: names counted (percent of all horses = bead fraction x exact family), and the family and
// shadeBias key whose weight sets it.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 11.749, family: 'Bay', key: 'standard', familyPercent: exact.bayShaded },
  { names: ['Golden Bay'], percent: 2.158, family: 'Bay', key: 'light', familyPercent: exact.bayShaded },
  { names: ['Blood Bay'], percent: 2.8773, family: 'Bay', key: 'blood', familyPercent: exact.bayShaded },
  { names: ['Copper Bay'], percent: 2.158, family: 'Bay', key: 'copper', familyPercent: exact.bayShaded },
  { names: ['Mahogany Bay'], percent: 3.8364, family: 'Bay', key: 'dark', familyPercent: exact.bayShaded },
  { names: ['Honey Bay'], percent: 1.1989, family: 'Bay', key: 'honey', familyPercent: exact.bayShaded },
  { names: ['Standard Chestnut'], percent: 6.1468, family: 'Chestnut', key: 'standard', familyPercent: exact.chestnut },
  { names: ['Red Chestnut'], percent: 6.7827, family: 'Chestnut', key: 'medium', familyPercent: exact.chestnut },
  { names: ['Light Chestnut'], percent: 2.3316, family: 'Chestnut', key: 'light', familyPercent: exact.chestnut },
  { names: ['Golden Chestnut'], percent: 1.4837, family: 'Chestnut', key: 'golden', familyPercent: exact.chestnut },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 4.4511,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: exact.chestnut,
  },
  { names: ['Nonfading Black'], percent: 10.2967, family: 'Black', key: 'standard', familyPercent: exact.blackPlain },
  { names: ['Fading Black'], percent: 3.0756, family: 'Black', key: 'faded', familyPercent: exact.blackPlain },
  { names: ['Classic Palomino'], percent: 1.4018, family: 'Palomino', key: 'standard', familyPercent: exact.palomino },
  { names: ['Golden Palomino'], percent: 1.0013, family: 'Palomino', key: 'golden', familyPercent: exact.palomino },
  { names: ['Light Palomino'], percent: 0.6008, family: 'Palomino', key: 'light', familyPercent: exact.palomino },
  { names: ['Dark Palomino'], percent: 0.4806, family: 'Palomino', key: 'dark', familyPercent: exact.palomino },
  {
    names: ['Chocolate Palomino'],
    percent: 0.3204,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: exact.palomino,
  },
  { names: ['Isabella Palomino'], percent: 0.2003, family: 'Palomino', key: 'isabella', familyPercent: exact.palomino },
  // seal brown: no bead shade targets, six equal shades (owner ruling) of the exact seal brown share
  ...sealBrownNames.map((name, index) => ({
    names: [name],
    percent: 1.0089,
    family: 'Seal Brown',
    key: sealBrownKeys[index],
    familyPercent: exact.sealBrown,
  })),
  // the unlisted single-cream buckskin coat keeps the documented default shade map every cream breed uses
  {
    names: ['Classic Buckskin'],
    percent: 2.0388,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Golden Buckskin'],
    percent: 1.2686,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: 0.7702,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Copper Buckskin'],
    percent: 0.4531,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: exact.buckskinShaded,
  },
];

// Name checks that have no shadeBias map: the cremello family's four names, every roan name, Smoky Black and Seal
// Buckskin (the seal brown modifiers Seal Perlino and Seal Brown Roan are in these lists).
const nameChecks = [
  { names: ['Perlino'], percent: 5.102 },
  { names: ['Cremello'], percent: 4.5654 },
  { names: ['Smoky Cream'], percent: 2.8803 },
  { names: ['Seal Perlino'], percent: 1.3038 },
  { names: ['Bay Roan'], percent: 0.2966 },
  { names: ['Red Roan'], percent: 0.2596 },
  { names: ['Blue Roan'], percent: 0.1947 },
  { names: ['Seal Brown Roan'], percent: 0.0882 },
  { names: ['Palomino Roan'], percent: 0.0491 },
  { names: ['Buckskin Roan'], percent: 0.056 },
  { names: ['Perlino Roan'], percent: 0.0631 },
  { names: ['Smoky Black'], percent: exact.smokyBlack },
  { names: ['Seal Buckskin'], percent: 1.1437 },
  // Wild Bay and its cream coats come from the A+ allele, not from a shade weight (Equoria-j6cg4).
  { names: ['Wild Bay'], percent: 0.24 },
  { names: ['Wild Buckskin'], percent: 0.0454 },
  { names: ['Wild Perlino'], percent: 0.0511 },
];

// Family checks (cap 0.3) on the whole stream: names counted and the exact percent.
const familyChecks = [
  { label: 'bay', names: bayNames, percent: exact.bay },
  { label: 'chestnut', names: chestnutNames, percent: exact.chestnut },
  { label: 'plain black', names: plainBlackNames, percent: exact.blackPlain },
  { label: 'black with Smoky Black', names: blackNames, percent: blackFamily },
  { label: 'cremello family', names: cremelloNames, percent: exact.cremello },
  { label: 'seal brown', names: sealBrownNames, percent: exact.sealBrown },
  { label: 'palomino', names: palominoNames, percent: exact.palomino },
  {
    label: 'buckskin with Seal Buckskin',
    names: [...buckskinNames, 'Seal Buckskin'],
    percent: buckskinFamily,
  },
  { label: 'plain buckskin', names: buckskinNames, percent: exact.buckskinPlain },
  { label: 'roan (every roan name)', names: roanNames, percent: exact.roan },
];
// Category checks (cap 0.3): tobiano and gray are counted before the coat name.
const categoryChecks = [
  { label: 'tobiano (skewbald)', key: 'tobiano', percent: exact.tobiano },
  { label: 'gray (dark gray + gray)', key: 'gray', percent: exact.gray },
];
// Locus-pair shares (percent of all horses, cap 0.3): the seed's weights as the breed starts.
const locusChecks = [
  { label: 'E e/e', test: g => g.E_Extension === 'e/e', percent: 32.69 },
  { label: 'A a/a', test: g => g.A_Agouti === 'a/a', percent: 30.64 },
  { label: 'A A/a', test: g => g.A_Agouti === 'A/a', percent: 54.94 },
  { label: 'A A+/a', test: g => g.A_Agouti === 'A+/a', percent: 0.55 },
  { label: 'A At/a', test: g => g.A_Agouti === 'At/a', percent: 13.87 },
  { label: 'cream n/Cr', test: g => g.Cr_Cream === 'n/Cr', percent: 13.48 },
  { label: 'cream Cr/Cr', test: g => g.Cr_Cream === 'Cr/Cr', percent: 15.18 },
  { label: 'gray G/g', test: g => g.G_Gray === 'G/g', percent: 7.07 },
  { label: 'roan Rn/rn', test: g => g.Rn_Roan === 'Rn/rn', percent: 1.21 },
  { label: 'tobiano TO/to', test: g => g.TO_Tobiano === 'TO/to', percent: 1.0 },
];

// Seal brown modifier names the real namer can produce besides the plain family (Seal Brown, named by shade): the
// three the breed's cream and roan genes roll, and the 30 it has no gene for. The lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Perlino', 'Seal Brown Roan'];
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
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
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

const flagNames = ['isAppaloosa', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'isWhite'];

const knownNames = new Set([
  'Wild Perlino',
  ...bayNames,
  ...sealBrownNames,
  ...chestnutNames,
  ...blackNames,
  ...palominoNames,
  ...buckskinNames,
  ...cremelloNames,
  ...roanNames,
  'Seal Buckskin',
]);

const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

describe('Sandalwood Pony coat colors (Equoria-f9ys0)', () => {
  let profile;
  let breedName;
  let space;
  const counts = new Map(); // coats that are not tobiano or gray, by colour name
  const categories = new Map(); // tobiano / gray
  const grayNames = new Set();
  const flags = new Set();
  const seen = new Set();
  const locusCounts = locusChecks.map(() => 0);
  let offList = 0;
  let nonWhiteLocus = 0; // genotypes whose W_DominantWhite pair is not w/w (W4 or any other)
  let whiteHorses = 0;
  let named; // the allowed genotype space, named once through the real namer

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sandalwood Pony.txt'));
    space = allowedGenotypeSpace(profile);

    const genotypeRng = seededRng(wholeSeed);
    const phenotypeRng = seededRng(wholeSeed + 1);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      seen.add(space.signature(genotype));
      locusChecks.forEach(({ test }, index) => {
        if (test(genotype)) {
          locusCounts[index]++;
        }
      });
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.W_DominantWhite !== 'w/w') {
        nonWhiteLocus++;
      }
      if (phenotype.isWhite) {
        whiteHorses++;
      }
      for (const flag of flagNames) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        bump(categories, 'tobiano');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
        grayNames.add(phenotype.colorName);
      } else {
        bump(counts, phenotype.colorName);
      }
    }

    // Every genotype the generator can mint, named by the real namer over many shade draws: the complete name set and
    // pattern flags of the allowed space, however rare a genotype rolls.
    const spaceRng = seededRng(wholeSeed + 2);
    named = { names: new Set(), flagged: new Set(), white: 0, nonWhiteLocus: 0, offList: 0 };
    for (const genotype of space.genotypes) {
      if (genotype.W_DominantWhite !== 'w/w') {
        named.nonWhiteLocus++;
      }
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          named.offList++;
        }
      }
      for (let i = 0; i < spaceDraws; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, spaceRng);
        if (phenotype.isWhite) {
          named.white++;
        }
        if (flagNames.some(flag => phenotype[flag])) {
          named.flagged.add(phenotype.colorName);
        }
        if (!phenotype.isGrey) {
          named.names.add(phenotype.colorName);
        }
      }
    }
  }, 150000);

  const sharePercent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / wholeRolls) * 100;
  const within = (value, percent, cap) => Math.abs(value - percent) < shareTolerance(percent, cap);
  const near = (names, percent, cap) =>
    expect([names, within(sharePercent(names), percent, cap)]).toEqual([names, true]);
  const category = key => ((categories.get(key) ?? 0) / wholeRolls) * 100;

  it('reads its own seed file: the parsed breed name is Sandalwood Pony and only listed genotypes roll', () => {
    expect(breedName).toBe('Sandalwood Pony');
    expect(offList).toBe(0);
    expect(wholeRolls).toBe(800000);
  });

  it('rolls tobiano (skewbald) and gray (dark gray + gray) at the exact shares, scaled up from the bead 0.98 and 6.86', () => {
    for (const { label, key, percent } of categoryChecks) {
      expect([label, within(category(key), percent, familyCap)]).toEqual([label, true]);
    }
    // the exact shares are the bead targets scaled by 100 / 98.04 (Q-DESK-743 B), within 0.01 points
    expect(Math.abs(exact.tobiano - redistributed.tobiano)).toBeLessThan(0.01);
    expect(Math.abs(exact.gray - redistributed.gray)).toBeLessThan(0.01);
    expect(Math.abs(exact.roan - redistributed.roan)).toBeLessThan(0.02);
  });

  it('rolls every roan name, counting Seal Brown Roan, at the exact share and at each name', () => {
    near(roanNames, exact.roan, familyCap);
    for (const { names, percent } of nameChecks.filter(check => check.names[0].endsWith('Roan'))) {
      near(names, percent, shadeCap);
    }
    expect(counts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(counts.get('Perlino Roan')).toBeGreaterThan(0);
  });

  it('rolls each family and the cremello family at the exact enumeration (cap 0.3 points)', () => {
    for (const { names, percent } of familyChecks) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the cremello names, Smoky Black and Seal Buckskin at their exact shares (cap 0.15 points)', () => {
    for (const { names, percent } of nameChecks) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each bay, chestnut, black, palomino, seal brown and buckskin shade at its share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeChecks) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each locus pair at the seed weights (cap 0.3 points)', () => {
    locusChecks.forEach(({ label, percent }, index) => {
      const share = (locusCounts[index] / wholeRolls) * 100;
      expect([label, within(share, percent, familyCap)]).toEqual([label, true]);
    });
  });

  it('states the cost against the redistributed bead: bay, chestnut, black and cremello run high, seal brown and palomino short', () => {
    expect(sharePercent(bayNames)).toBeGreaterThan(redistributed.bay);
    expect(sharePercent(chestnutNames)).toBeGreaterThan(redistributed.chestnut);
    expect(sharePercent(blackNames)).toBeGreaterThan(redistributed.black);
    expect(sharePercent(cremelloNames)).toBeGreaterThan(redistributed.cremello);
    // the 20% At rule caps seal brown near one fifth of the bay-type horses
    expect(sharePercent(sealBrownNames)).toBeLessThan(redistributed.sealBrown);
    expect(sharePercent(palominoNames)).toBeLessThan(redistributed.palomino);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(named.names.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('never rolls W4 or any dominant white: no horse, no genotype of the allowed space, no white name', () => {
    expect(nonWhiteLocus).toBe(0);
    expect(whiteHorses).toBe(0);
    expect(named.nonWhiteLocus).toBe(0);
    expect(named.white).toBe(0);
    expect(space.varying).not.toContain('W_DominantWhite');
    expect(space.genotypes.every(genotype => genotype.W_DominantWhite === 'w/w')).toBe(true);
    expect([...seen].filter(signature => signature.includes('W4'))).toEqual([]);
    expect(counts.has('Dominant White')).toBe(false);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('rolls only the named coats and no pattern: no dun, silver, champagne, leopard, off-list genotype or other white', () => {
    expect([...counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...grayNames].filter(name => !greyColorNames.includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect([...named.flagged]).toEqual([]);
    expect(named.offList).toBe(0);
    expect([...named.names].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, counts.has(name)]).toEqual([name, false]);
    expect([name, named.names.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s, named by the allowed genotype space', name => {
    expect([name, counts.has(name)]).toEqual([name, true]);
    expect([name, named.names.has(name)]).toEqual([name, true]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const producedNames = new Set();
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
                        producedNames.add(dilutedColorName(genotype, roanShows));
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
    expect(rollingSealModifierNames).toHaveLength(3);
    expect(absentSealModifierNames).toHaveLength(30);
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...producedNames].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !producedNames.has(name)).sort()).toEqual([]);
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...seen].filter(signature => !signatures.has(signature))).toEqual([]);
    expect(space.varying.sort()).toEqual(['A_Agouti', 'Cr_Cream', 'E_Extension', 'G_Gray', 'Rn_Roan', 'TO_Tobiano']);
  });

  it('keeps every shade and name tolerance at 0.15 points or less and every family tolerance at 0.3 or less', () => {
    for (const { names, percent } of [...shadeChecks, ...nameChecks]) {
      expect([names, shareTolerance(percent, shadeCap) <= 0.15]).toEqual([names, true]);
    }
    for (const { label, percent } of [...familyChecks, ...categoryChecks, ...locusChecks]) {
      expect([label, shareTolerance(percent, familyCap) <= 0.3]).toEqual([label, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, percent, family: shadeFamily, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      // the hard-coded share is the seed's own share, so the shift is measured from the right place
      expect([names, Math.abs(base - percent) < 0.001]).toEqual([names, true]);
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, shareTolerance(percent, shadeCap) < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants the asserts use', () => {
    const multiples = [
      ...shadeChecks.map(({ names, percent }) => [
        names.join('/'),
        shareTolerance(percent, shadeCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...nameChecks.map(({ names, percent }) => [
        names.join('/'),
        shareTolerance(percent, shadeCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...[...familyChecks, ...categoryChecks, ...locusChecks].map(({ label, percent }) => [
        label,
        shareTolerance(percent, familyCap) / sampleDeviation(percent, wholeRolls),
      ]),
    ];
    expect(multiples.length).toBeGreaterThan(60);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
    // the tallied horses equal the constant the sizes were computed from
    const tallied =
      [...counts.values()].reduce((sum, value) => sum + value, 0) +
      [...categories.values()].reduce((sum, value) => sum + value, 0);
    expect(tallied).toBe(wholeRolls);
  });

  it('keeps the seed file honest: only E, A, cream, roan, gray and tobiano vary; the A split is the 20% At rule', () => {
    const varying = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'Rn_Roan', 'G_Gray', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!varying.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A+/A', 'A+/A+', 'A+/At', 'A+/a', 'A/a', 'At/a', 'a/a']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Black',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('holds the white markings at the Q-DESK-783 A step: small white stays, nothing is prohibited', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.2, strip: 0.1, blaze: 0.04, snip: 0.06 });
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    // Old: none 0.55, strip 0.12, blaze 0.05, snip 0.08, legs 0.25; the cut is 5 points together, none gains 5.
    expect(0.12 + 0.05 + 0.08 - (0.1 + 0.04 + 0.06)).toBeCloseTo(0.05, 12);
  });
});
// throwaway: run by name for Equoria-lvdh1
