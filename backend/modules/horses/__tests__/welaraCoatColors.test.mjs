/**
 * Welara coat colors (Equoria-9t0au, fix round 2). Targets are game estimates, never observations, never shown to
 * players.
 *
 * Welara is an approved Welsh x Arabian crossbreed (owner ruling Q-DESK-813, answered A, 2026-12-15): it carries all
 * Welsh and all Arabian colors, an explicit exception to Q-DESK-760, so parent-breed evidence counts as its own. The
 * Welsh Cob Section D profile allows Rn/rn (0.04), so classic roan stays at the bead's 2 percent of the whole breed.
 * Fix round 1 removed it under Q-DESK-760 and the blind review failed that; this round restores the first fit and keeps
 * only the stricter test standard. Q-DESK-813 adds no other color by itself, and none is added here. Cream (n/Cr 0.118,
 * palomino and buckskin) was accepted by Q-DESK-740 A and is not touched.
 *
 * The bead's targets, as shares of the whole generated breed in exclusive categories:
 *   Bay 35%        Standard 17.15, Golden 3.15, Blood 4.2, Copper 3.15, Mahogany 5.6, Honey 1.75, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Gray 21%       every gray coat together
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Palomino 4%    Classic 1.4, Golden 1, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Roan 2%        every roan coat together
 * Solved in order: gray (G/g 0.21), roan (Rn/rn 0.0253 = 2 / 79 of the non-gray horses), then the E and A loci and
 * cream (n/Cr 0.118) on the remaining 77 percent (0.790 x 0.9747 = 77.0013). Fitted family shares, hard-coded below
 * from the enumeration of E (e/e 0.356, E/e 0.35, E/E 0.294), A (a/a 0.2, At/At plus At/a 0.072 seal brown, the rest
 * bay), cream (0.118) and roan (0.0253): chestnut 24.1778, palomino 3.2346, plain bay 31.9108, seal brown 3.0791,
 * buckskin 4.2693, Seal Buckskin 0.4119, plain black 8.7474, Smoky Black 1.1703, roan 1.9987 (Bay Roan 0.8265, Red Roan
 * 0.6276, Blue Roan 0.2575, Buckskin Roan 0.1106, Palomino Roan 0.0840, Seal Brown Roan 0.0927). A roan keeps the roan
 * category whatever its base, cream on it included, so Seal Buckskin never shows on a roan: it is Seal Brown Roan. No
 * tobiano, dun, splash, sabino, frame or leopard. Breeding keeps any non-lethal genotype whose alleles both belong to
 * the breed, so two grays can foal a G/G, two roans an Rn/Rn and two cream carriers a Cr/Cr; this test covers starting
 * horses only. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. Dark and Liver Chestnut share one
 * shade weight and split it evenly, so the two are tested together.
 *
 * Seal brown (owner ruling Q-DESK-672): 20 percent of the A copies are At, so seal brown is 3.0791 of every 100 horses,
 * taken from inside the bay target (bay 31.9108 plain + seal brown 3.0791 = 34.9899), and cream on it is Seal Buckskin
 * (0.4119, inside the buckskin family). The six seal brown shades are one sixth of the seal share each.
 *
 * KNOWN COST (owner question Q-DESK-740, answered A: accept about 3.2 palomino and 4.7 buckskin): cream rolls
 * independently of base colour, so palomino : buckskin follows chestnut : bay and the bead's palomino 4 / buckskin 4
 * cannot both be hit. Against the bead: chestnut +0.1778, bay with seal brown -0.0101, black with Smoky Black -0.0823,
 * palomino -0.7654, buckskin with Seal Buckskin +0.6812, roan -0.0013. Every family and shade check below compares with
 * the fitted, hard-coded share (never a wider tolerance against the bead's number).
 *
 * Statistics: one stream of 1,000,000 horses (genotype and phenotype shade rolls on separate seeded generators). Every
 * share is hard-coded in percent of the whole breed; every shade check is capped at 0.15 points and every family or
 * genotype check at 0.3, each at 4.2 sampling deviations of its own share or the cap when that is tighter. A meta-test reads
 * the SAME constants the asserts use and fails when any check is under 4 sampling deviations.
 *
 * Coverage table (every family with a shadeBias entry in the seed; tolerances in points; sd multiple is the tolerance
 * over the sampling deviation of its own share, measured from the same constants):
 *   family (shadeBias)  whole-breed share   stream (rolls)                 tolerance      sd multiple
 *   Bay                 31.9108%            6 shades (1.0M)                0.0526-0.1500  4.13-4.20
 *   Seal Brown           3.0791%            6 names, one sixth (1.0M)    0.0278         4.20
 *   Chestnut            24.1778%            5 shade checks (1.0M)          0.0542-0.1122  4.20
 *   Black                8.7474%            2 shades (1.0M)                0.0590-0.1053  4.20
 *   Palomino             3.2346%            6 shades (1.0M)                0.0169-0.0444  4.20
 *   Buckskin             4.2693%            4 shades (1.0M)                0.0273-0.0577  4.20
 *   (no shadeBias entry) Gray 21% (0.1711), Roan 1.9987% (0.0588) and its six names (Seal Brown Roan 0.0927% at 0.0128,
 *   the rarest; Bay Roan 0.0380, Red Roan 0.0332, Blue Roan 0.0213, Buckskin Roan 0.0140, Palomino Roan 0.0122), Smoky Black 1.1703% (0.0452), Seal Buckskin 0.4119% (0.0269). Family checks (cap 0.3): Bay with seal
 *   brown 0.2003, Seal Brown 0.0726, Chestnut 0.1798, Black with Smoky 0.1255, Palomino 0.0743, Buckskin with Seal
 *   Buckskin 0.0887; genotype shares 0.0660-0.2011; all at 4.20 sampling deviations. Halving or doubling the roan
 *   weight moves the roan family by 1.0 or 2.0 points and Seal Brown Roan by 0.046 or 0.093, all outside tolerance.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Buckskin and Seal Brown Roan roll at their shares, the other 31 never roll.
 * Seeds: genotype 20261401, phenotype 20261402 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Genes of the parent breeds (Equoria-fyw3w with Equoria-6d9vi; owner rulings Q-DESK-813, Q-DESK-969 A and
 * chat-1230-no-foal-only-colors; they authorise changing this test). Old contract: base color, cream, gray and roan only, two
 * Creams in foals only, no horse white. New contract: new horses can also have Dun, Silver, W3 (Dominant White), W20 in one
 * copy and two, and two Creams, each rarely. Dun and nd1 come from the Welsh line, W3 and W20 from the Arabian; Silver rests on
 * a lab study of the Welsh Pony (969 A). Frame, sabino, splash, tobiano and leopard never roll.
 * Exact shares before this change, by enumeration: buckskin with Wild Buckskin 4.2692 and plain black 8.7475 (the last digit
 * was off above), Bay Roan 0.8283, Seal Brown Roan 0.0906, Buckskin Roan 0.1108.
 * Exact shares now: bay with Wild Bay 31.4345, seal brown 3.0332, chestnut 23.9366, gray seen 20.8950 (the gene stays 21; a
 * white horse hides it), plain black 8.6169, Smoky Black 1.1167, palomino 3.1020, buckskin 4.0429 and Wild Buckskin 0.0307,
 * Seal Buckskin 0.3950, roan 1.9672, Dominant White 0.5, every name with Dun 0.3914, every Silver name without Dun 0.2492, every
 * double cream 0.2908. Against the bead's targets: bay with seal brown -0.5323, chestnut -0.0634, black with Smoky Black
 * -0.2664, palomino -0.8980, buckskin with Seal and Wild Buckskin +0.4687, roan -0.0328.
 * The tolerance rule is the same, 4.2 sampling deviations under the same caps; it follows each new share. Names too rare for
 * the whole stream are met in a forced stream of 800,000, where the rare genes are common.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalInput, founderPair, olderHorse } from './birthAppearanceTestUtils.mjs';
import { foalPairs, readBreed } from './coatStreamSuite.mjs';
import { noteWrongCreamName } from './doubleCreamsSold.mjs';
import { pairsPickedAt, plainPairsOfWelara } from './welaraFallback.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Welara.txt');
const rolls = 1000000;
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

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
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
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Fitted family shares of the whole breed, percent (see the header); hard-coded, never read from the seed file.
const grayShare = 20.895; // seen: a white horse hides its gray gene
const bayPlainFamily = 31.4345;
const sealBrownShare = 3.0332;
const bayFamily = 34.4677; // Bay plus Seal Brown
const chestnutFamily = 23.9366;
const plainBlackFamily = 8.6169;
const smokyBlack = 1.1167;
const palominoFamily = 3.102;
const buckskinPlainFamily = 4.0429;
const sealBuckskinShare = 0.395;
const buckskinFamily = 4.4687; // Buckskin plus Seal Buckskin and Wild Buckskin
const roanFamily = 1.9672; // every roan coat, cream on a roan included
const roanShares = {
  'Bay Roan': 0.817,
  'Red Roan': 0.6217,
  'Blue Roan': 0.2528, // includes a roan on Smoky Black
  'Buckskin Roan': 0.1057,
  'Palomino Roan': 0.0805,
  'Seal Brown Roan': 0.0894, // roan on the seal brown base, cream on it included
};
const roanNames = Object.keys(roanShares);
// The new names met often enough in the whole stream for a check of their own.
const newNameShares = {
  'Dominant White': 0.5,
  'Bay Dun': 0.158,
  'Silver Bay': 0.158,
  Perlino: 0.1309,
  'Red Dun': 0.1203,
  Cremello: 0.103,
  Grulla: 0.0433,
  'Silver Black': 0.0433,
  'Smoky Cream': 0.0371,
};

/** The 44 names of the forced stream that have no shade names, and below the 30 shade names of the other six colors. */
const namesWithoutShadeNames = [
  'Bay Dun',
  'Bay Dun Roan',
  'Bay Roan',
  'Blue Roan',
  'Buckskin Roan',
  'Cremello',
  'Cremello Dun',
  'Dunalino',
  'Dunskin',
  'Grulla',
  'Grulla Roan',
  'Palomino Roan',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Red Dun',
  'Red Dun Roan',
  'Red Roan',
  'Seal Brown Dunskin',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Perlino',
  'Silver Bay',
  'Silver Bay Dun',
  'Silver Bay Roan',
  'Silver Black',
  'Silver Blue Roan',
  'Silver Buckskin',
  'Silver Dapple Grulla',
  'Silver Dunskin',
  'Silver Grulla',
  'Silver Perlino',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Silver Smoky Black',
  'Silver Smoky Cream',
  'Smoky Black',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Smoky Grulla',
  'Wild Bay',
  'Wild Buckskin',
  'Wild Perlino',
];
const forcedBaseNames = [...namesWithoutShadeNames, 'Bay', 'Black', 'Buckskin', 'Chestnut', 'Palomino', 'Seal Brown'];
const forcedDisplayedNames = [
  ...new Set([
    ...namesWithoutShadeNames,
    ...bayNames,
    ...chestnutNames,
    ...plainBlackNames,
    ...palominoNames,
    ...buckskinNames,
    ...sealBrownNames,
  ]),
];
const isDunName = name => /Dun|Grulla/.test(name);
const isSilverName = name => name.startsWith('Silver ');

// Hard-coded targets from bead Equoria-9t0au ("Equoria profile targets": named shade targets are
// percentages of all generated horses) and the bead's family totals (Bay 35, Chestnut 24, Black 10,
// Palomino 4, Buckskin 4). Expected shares are built from these numbers, never from the table under test.
const beadShade = {
  'Standard Bay': 17.0206,
  'Golden Bay': 3.1262,
  'Blood Bay': 4.1683,
  'Copper Bay': 3.1262,
  'Mahogany Bay': 5.5578,
  'Honey Bay': 1.7368,
  'Standard Chestnut': 6.96,
  'Red Chestnut': 7.68,
  'Light Chestnut': 2.64,
  'Golden Chestnut': 1.68,
  'Dark Chestnut': 2.52,
  'Liver Chestnut': 2.52,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
  'Classic Palomino': 1.4,
  'Golden Palomino': 1,
  'Light Palomino': 0.6,
  'Dark Palomino': 0.48,
  'Chocolate Palomino': 0.32,
  'Isabella Palomino': 0.2,
  'Classic Buckskin': 1.8,
  'Golden Buckskin': 1.12,
  'Buttermilk Buckskin': 0.68,
  'Copper Buckskin': 0.4,
};
const beadFamilyTotal = { Bay: 35, Chestnut: 24, Black: 10, Palomino: 4, Buckskin: 4 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the family's fitted
// percent of the whole breed.
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', familyPercent: bayPlainFamily },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', familyPercent: bayPlainFamily },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', familyPercent: bayPlainFamily },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', familyPercent: bayPlainFamily },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', familyPercent: bayPlainFamily },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', familyPercent: bayPlainFamily },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', familyPercent: chestnutFamily },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', familyPercent: chestnutFamily },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', familyPercent: chestnutFamily },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', familyPercent: chestnutFamily },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', familyPercent: chestnutFamily },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', familyPercent: plainBlackFamily },
  { names: ['Fading Black'], family: 'Black', key: 'faded', familyPercent: plainBlackFamily },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', familyPercent: palominoFamily },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', familyPercent: palominoFamily },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', familyPercent: palominoFamily },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', familyPercent: palominoFamily },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', familyPercent: palominoFamily },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', familyPercent: palominoFamily },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', familyPercent: buckskinPlainFamily },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', familyPercent: buckskinPlainFamily },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', familyPercent: buckskinPlainFamily },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', familyPercent: buckskinPlainFamily },
].map(check => ({ ...check, percent: beadShare(check.names, check.family) * check.familyPercent }));

// Seal brown's six shades, one sixth of the seal share each, and the other named coats, all on the whole stream.
const sealShadeChecks = sealBrownNames.map(name => ({ names: [name], percent: sealBrownShare / 6 }));
const otherNameChecks = [
  { names: ['Smoky Black'], percent: smokyBlack },
  { names: ['Seal Buckskin'], percent: sealBuckskinShare },
  ...roanNames.map(name => ({ names: [name], percent: roanShares[name] })),
  ...Object.entries(newNameShares).map(([name, percent]) => ({ names: [name], percent })),
  { names: forcedBaseNames.filter(isDunName), percent: 0.3914 },
  { names: forcedBaseNames.filter(name => isSilverName(name) && !isDunName(name)), percent: 0.2492 },
  { names: forcedBaseNames.filter(name => /Cremello|Perlino|Smoky Cream/.test(name)), percent: 0.2908 },
];
const familyChecks = [
  { label: 'Bay with seal brown', names: [...bayNames, ...sealBrownNames], percent: bayFamily },
  { label: 'Seal Brown', names: sealBrownNames, percent: sealBrownShare },
  { label: 'Chestnut', names: chestnutNames, percent: chestnutFamily },
  { label: 'Black with Smoky Black', names: blackNames, percent: plainBlackFamily + smokyBlack },
  { label: 'Palomino', names: palominoNames, percent: palominoFamily },
  {
    label: 'Buckskin with Seal Buckskin and Wild Buckskin',
    names: [...buckskinNames, 'Seal Buckskin', 'Wild Buckskin'],
    percent: buckskinFamily,
  },
  { label: 'Roan', names: roanNames, percent: roanFamily },
];
const genotypeChecks = [
  { label: 'e/e', percent: 35.6 },
  { label: 'E/e', percent: 35 },
  { label: 'E/E', percent: 29.4 },
  { label: 'cream carrier', percent: 11.8 },
  { label: 'roan carrier', percent: 2.53 },
  { label: 'a/a', percent: 20 },
  { label: 'gray gene', percent: 21 },
  { label: 'Cr_Cream Cr/Cr', percent: 0.37 },
  { label: 'D_Dun D/nd1', percent: 0.5 },
  { label: 'D_Dun nd1/nd1', percent: 10 },
  { label: 'D_Dun nd1/nd2', percent: 15 },
  { label: 'Z_Silver Z/n', percent: 0.5 },
  { label: 'W_DominantWhite W3/w', percent: 0.5 },
  { label: 'W_DominantWhite W20/w', percent: 0.4 },
  { label: 'W_DominantWhite W20/W20', percent: 0.1 },
];
// Documented cost of the fit (Q-DESK-740 A): the bead's family total, the fitted share, the gap (fit minus bead).
const costOfFit = [
  ['bay with seal brown', 35, bayFamily, -0.5323],
  ['chestnut', 24, chestnutFamily, -0.0634],
  ['black with Smoky Black', 10, plainBlackFamily + smokyBlack, -0.2664],
  ['palomino', 4, palominoFamily, -0.898],
  ['buckskin with Seal and Wild Buckskin', 4, buckskinFamily, 0.4687],
  ['roan', 2, roanFamily, -0.0328],
];

const rollingSealModifierNames = [
  'Seal Buckskin',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Silver Seal',
  'Silver Seal Brown Dun',
];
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
  'Seal Brown Pearl Cream',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
/** The genes with more than one allowed pair. */
const genesWithAChoice = [
  'E_Extension',
  'A_Agouti',
  'Cr_Cream',
  'D_Dun',
  'Z_Silver',
  'G_Gray',
  'Rn_Roan',
  'W_DominantWhite',
];
const knownNames = new Set([
  ...bayNames,
  ...sealBrownNames,
  ...chestnutNames,
  ...blackNames,
  ...palominoNames,
  ...buckskinNames,
  ...roanNames,
  'Seal Buckskin',
  'Wild Buckskin',
  ...Object.keys(newNameShares),
]);

// The forced stream: no gray or white, each Cream pair a third, Dun, Silver and Roan a half each.
const forcedRolls = 800000;
const forcedWeights = {
  G_Gray: { 'g/g': 1 },
  W_DominantWhite: { 'w/w': 1 },
  Cr_Cream: { 'n/n': 1 / 3, 'n/Cr': 1 / 3, 'Cr/Cr': 1 / 3 },
  D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
  Z_Silver: { 'n/n': 0.5, 'Z/n': 0.5 },
  Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
};

describe('Welara coat colors (Equoria-9t0au)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let grays = 0;
  const flags = new Set();
  const wrongCreamNames = new Set();
  const genotypeCounts = {
    'e/e': 0,
    'E/e': 0,
    'E/E': 0,
    'gray gene': 0,
    'cream carrier': 0,
    'roan carrier': 0,
    'a/a': 0,
  };
  const counts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Welara.txt'));
    const rng = seededRng(20261401);
    const shadeRng = seededRng(20261402);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of ['Cr_Cream', 'D_Dun', 'Z_Silver', 'W_DominantWhite']) {
        const label = `${locus} ${genotype[locus]}`;
        genotypeCounts[label] = (genotypeCounts[label] ?? 0) + 1;
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts['gray gene']++;
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        genotypeCounts['cream carrier']++;
      }
      if (genotype.A_Agouti === 'a/a') {
        genotypeCounts['a/a']++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts['roan carrier']++;
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'isBrindle',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        grays++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 300000);

  const shareOf = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) - percent) < shareTolerance(percent, rolls, cap)]).toEqual([names, true]);

  it('reads its own seed file: the parsed breed name is exactly Welara, and only listed genotypes roll', () => {
    expect(breedName).toBe('Welara');
    expect(offList).toBe(0);
  });

  it('rolls only the named coats and the grays, with no pattern or overlay flag but white, roan among them', () => {
    const possible = new Set([...knownNames, ...forcedDisplayedNames]);
    expect(possible.size).toBe(75);
    expect([...counts.keys()].filter(name => !possible.has(name))).toEqual([]);
    expect([...flags]).toEqual(['isWhite']);
    expect([...wrongCreamNames]).toEqual([]);
    for (const name of knownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
    expect(counts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('keeps classic roan from the Welsh line at 2 percent of the whole breed (Q-DESK-813)', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9747, 'Rn/rn': 0.0253 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.356, 'E/e': 0.35, 'E/E': 0.294 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.882, 'n/Cr': 0.1143, 'Cr/Cr': 0.0037 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.79, 'G/g': 0.21 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2,
      'A/a': 0.1901,
      'A/A': 0.3548,
      'A/At': 0.1792,
      'At/At': 0.0224,
      'At/a': 0.048,
      'A+/A': 0.0036,
      'A+/a': 0.0019,
    });
  });

  it('shows gray on 20.895 of the whole breed', () => {
    expect([grays, Math.abs((grays / rolls) * 100 - grayShare) < shareTolerance(grayShare, rolls, familyCap)]).toEqual([
      grays,
      true,
    ]);
  });

  it('rolls the genotype shares at the seed weights (cap 0.3 points)', () => {
    for (const { label, percent } of genotypeChecks) {
      const share = (genotypeCounts[label] / rolls) * 100;
      expect([label, Math.abs(share - percent) < shareTolerance(percent, rolls, familyCap)]).toEqual([label, true]);
    }
  });

  it('rolls each family at the fitted share (cap 0.3 points)', () => {
    for (const { names, percent } of familyChecks) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Smoky Black, Seal Buckskin, each roan and the new colors at their shares', () => {
    for (const { names, percent } of otherNameChecks) {
      near(names, percent, shadeCap);
    }
  });

  it.each(costOfFit)(
    'documents the cost of the fit for %s (Q-DESK-740 A): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 3);
    },
  );

  it('rolls every shade at its share of the whole breed (cap 0.15 points)', () => {
    for (const check of shadeChecks) {
      near(check.names, check.percent, shadeCap);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const { names, percent } of sealShadeChecks) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeChecks.map(({ names, percent }) => [names.join('/'), deviationsInTolerance(percent, rolls, shadeCap)]),
      ...sealShadeChecks.map(({ names, percent }) => [names[0], deviationsInTolerance(percent, rolls, shadeCap)]),
      ...otherNameChecks.map(({ names, percent }) => [names[0], deviationsInTolerance(percent, rolls, shadeCap)]),
      ...familyChecks.map(({ label, percent }) => [label, deviationsInTolerance(percent, rolls, familyCap)]),
      ...genotypeChecks.map(({ label, percent }) => [label, deviationsInTolerance(percent, rolls, familyCap)]),
      ['gray', deviationsInTolerance(grayShare, rolls, familyCap)],
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    expect(shadeChecks.every(check => check.percent > 0)).toBe(true);
  });

  it('keeps every shade tolerance at or under the 0.15 cap and every family tolerance at or under 0.3', () => {
    for (const { names, percent } of [...shadeChecks, ...sealShadeChecks, ...otherNameChecks]) {
      expect([names, shareTolerance(percent, rolls, shadeCap) <= shadeCap]).toEqual([names, true]);
    }
    for (const { names, percent } of familyChecks) {
      expect([names, shareTolerance(percent, rolls, familyCap) <= familyCap]).toEqual([names, true]);
    }
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, counts.has(name)]).toEqual([name, false]);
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

  it('rolls the two common seal brown modifiers, Seal Buckskin and Seal Brown Roan, at their fitted shares', () => {
    expect(counts.get('Seal Buckskin')).toBeGreaterThan(0);
    expect(counts.get('Seal Brown Roan')).toBeGreaterThan(0);
    near(['Seal Buckskin'], sealBuckskinShare, shadeCap);
    near(['Seal Brown Roan'], roanShares['Seal Brown Roan'], shadeCap);
  });

  it('keeps the seed file to base color, cream, gray, roan, dun, silver and two whites: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!genesWithAChoice.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'nd1/nd2', 'nd1/nd1', 'D/nd1']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd2/nd2': 0.745, 'nd1/nd2': 0.15, 'nd1/nd1': 0.1, 'D/nd1': 0.005 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W3/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.99,
      'W3/w': 0.005,
      'W20/w': 0.004,
      'W20/W20': 0.001,
    });
    // The wild pair comes first: it is the fallback for a foal that may not keep its genes.
    for (const [locus, wild] of [
      ['Cr_Cream', 'n/n'],
      ['D_Dun', 'nd2/nd2'],
      ['Z_Silver', 'n/n'],
      ['W_DominantWhite', 'w/w'],
    ]) {
      expect([locus, profile.allowedAlleles[locus][0]]).toEqual([locus, wild]);
    }
    expect(profile.allowedAlleles.A_Agouti).toContain('At/a');
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('has a shade table for every color but Wild Bay and Smoky Black, which are always standard', () => {
    const withoutTable = ['Wild Bay', 'Smoky Black'];
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [...forcedBaseNames, 'Dominant White'].filter(name => !withoutTable.includes(name)).sort(),
    );
    const tables = {
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Silver Seal': { light: 0.333, standard: 0.333, dark: 0.333 },
      'Dominant White': { white: 1 },
    };
    const newNames = forcedBaseNames.filter(name => isSilverName(name) || (isDunName(name) && !(name in tables)));
    for (const name of [...newNames, 'Dunalino', 'Dunskin']) {
      tables[name] ??= { light: 0.3, standard: 0.4, dark: 0.3 };
    }
    expect(Object.keys(tables)).toHaveLength(29);
    for (const [name, table] of Object.entries(tables)) {
      expect([name, profile.shadeBias[name]]).toEqual([name, table]);
    }
  });
});

describe('Welara: the rare colors, in a stream where their genes are common (Equoria-fyw3w)', () => {
  it('rolls each of the 50 colors, under its 74 names, and no other', () => {
    const { profile } = readBreed('Welara');
    const use = { ...profile, alleleWeights: { ...profile.alleleWeights, ...forcedWeights } };
    const rng = seededRng(20270103);
    const shadeRng = seededRng(20270104);
    const baseNames = new Set();
    const displayedNames = new Set();
    const wrongCreamNames = new Set();
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = generateGenotype(use, rng);
      const { colorName } = calculateBreedPhenotype(genotype, use, shadeRng);
      baseNames.add(dilutedColorName(genotype, genotype.Rn_Roan === 'Rn/rn'));
      displayedNames.add(colorName);
      noteWrongCreamName(wrongCreamNames, genotype, colorName);
    }
    expect([forcedBaseNames.length, forcedDisplayedNames.length]).toEqual([50, 74]);
    expect([...baseNames].sort()).toEqual([...forcedBaseNames].sort());
    expect([...displayedNames].sort()).toEqual([...forcedDisplayedNames].sort());
    expect([...wrongCreamNames]).toEqual([]);
  }, 300000);
});

describe('Welara: the genes of its parent breeds (Q-DESK-813)', () => {
  const allelesOf = (profile, locus) => profile.allowedAlleles[locus].flatMap(pair => pair.split('/'));
  const parents = ['Welsh Cob Section D', 'Arabian'].map(name => readBreed(name).profile);
  const { profile } = readBreed('Welara');

  it('has every Dun pair from a parent breed', () => {
    const fromParents = parents.flatMap(parent => parent.allowedAlleles.D_Dun);
    expect(profile.allowedAlleles.D_Dun.filter(pair => !fromParents.includes(pair))).toEqual([]);
  });

  it('has one gene that no parent file has, Silver, which a lab study found in the Welsh Pony (Q-DESK-969 A)', () => {
    const notInAParent = Object.keys(profile.allowedAlleles).flatMap(locus => {
      const fromParents = parents.flatMap(parent => allelesOf(parent, locus));
      const own = new Set(allelesOf(profile, locus).filter(allele => !fromParents.includes(allele)));
      return [...own].map(allele => `${locus} ${allele}`);
    });
    expect(notInAParent).toEqual(['Z_Silver Z']);
  });
});

describe('Welara foals and the new genes (Equoria-fyw3w)', () => {
  const { profile } = readBreed('Welara');

  it.each([
    ['D_Dun', 'D/nd1', ['D/D', 'D/nd1', 'nd1/nd1']],
    ['Z_Silver', 'Z/n', ['Z/Z', 'Z/n', 'n/n']],
    ['W_DominantWhite', 'W20/w', ['W20/W20', 'W20/w', 'w/w']],
    // Two W3 are never born (q430).
    ['W_DominantWhite', 'W3/w', ['W3/w', 'w/w']],
  ])('two parents with %s %s have foals with %j, in the live rule and in the new birth code', (locus, pair, born) => {
    expect(foalPairs(profile, locus, pair, 20270105)).toEqual(born);
    const { sire, dam } = founderPair('Welara', 0x250);
    const parents = { sire: olderHorse(sire, { [locus]: pair }), dam: olderHorse(dam, { [locus]: pair }) };
    const births = Array.from({ length: 80 }, (_, i) => foalBirthAppearance(foalInput('Welara', parents, 0x900 + i)));
    expect(births.filter(birth => birth.source !== 'new')).toEqual([]);
    expect([...new Set(births.map(birth => birth.colorGenotype[locus]))].sort()).toEqual(born);
  });

  it('a white parent and one with W20 can have a foal with both, in the live rule and in the new birth code', () => {
    const genes = [{ W_DominantWhite: 'W3/w' }, { W_DominantWhite: 'W20/w' }];
    const born = ['W20/w', 'W3/W20', 'W3/w', 'w/w'];
    const rng = seededRng(20270106);
    const live = Array.from({ length: 400 }, () => inheritColorGenotype(...genes, profile, rng).W_DominantWhite);
    expect([...new Set(live)].sort()).toEqual(born);
    const { sire, dam } = founderPair('Welara', 0x260);
    const parents = { sire: olderHorse(sire, genes[0]), dam: olderHorse(dam, genes[1]) };
    const births = Array.from({ length: 80 }, (_, i) => foalBirthAppearance(foalInput('Welara', parents, 0xa00 + i)));
    expect([...new Set(births.map(birth => birth.colorGenotype.W_DominantWhite))].sort()).toEqual(born);
  });

  it('two parents without the new genes never have a foal with one', () => {
    const parent = { Cr_Cream: 'n/Cr', G_Gray: 'G/g', Rn_Roan: 'Rn/rn', E_Extension: 'E/e', A_Agouti: 'At/a' };
    const rng = seededRng(20270107);
    for (let i = 0; i < 400; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      expect([foal.D_Dun, foal.Z_Silver, foal.W_DominantWhite]).toEqual(['nd2/nd2', 'n/n', 'w/w']);
    }
  });

  it.each([
    ['a sire', null],
    ['a sire', {}],
    ['a dam', null],
    ['a dam', {}],
  ])('a foal of %s with the genes %j gets the genes of a new Welara, not of any horse', (who, missing) => {
    const withGenes = { E_Extension: 'E/e' };
    const parents = who === 'a sire' ? [missing, withGenes] : [withGenes, missing];
    const foal = inheritColorGenotype(...parents, profile, () => 0.998);
    expect(foal).toEqual(pairsPickedAt(profile, 0.998));
    expect(foal).toMatchObject(plainPairsOfWelara);
  });
});
