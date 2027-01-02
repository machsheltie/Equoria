/**
 * American Miniature Horse coat colors (Equoria-bgzgl). The bead's targets (game estimates: the
 * research gives no counts and the AMHA accepts every colour and pattern; never shown to players),
 * as shares of the whole generated breed, in twelve exclusive categories that sum to 100:
 *   Bay 18%        Standard 8.82, Golden 1.62, Blood 2.16, Copper 1.62, Mahogany 2.88, Honey 0.9, Wild 0
 *   Chestnut 17%   Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55, Liver 1.02
 *   Black 12%      Nonfading 9.24, Fading 2.76
 *   Gray 6%        every gray coat that is not pinto
 *   Pinto 22%      any tobiano, frame overo or sabino flag, over any other coat
 *   Leopard 9%     leopard complex (LP) coats that are neither pinto nor gray
 *   Palomino 5%    Classic 1.75, Golden 1.25, Light 0.75, Dark 0.6, Chocolate 0.4, Isabella 0.25
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Roan 2%, Dun 2%, Silver 2%, Champagne 1%
 * The categories are classified in the order pinto, gray, leopard, champagne, roan, dun, silver, then
 * the plain base coat; the seed file solves its loci in the same order. Dun counts every dun name
 * (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla) and silver every silver name; a
 * champagne, roan or dun horse can carry cream, which keeps it in its own category.
 *
 * KNOWN COST: cream (n/Cr 0.2045) is independent of base colour, so palomino : buckskin is fixed
 * near chestnut : bay and one rate serves both: the least-squares optimum is bay 17.4 (target 18),
 * buckskin 4.5 (4), chestnut 17.5 (17), palomino 4.5 (5). Cream also turns black into Smoky Black
 * (about 2.4), counted in the black family here, so plain black is about 9.7 of the family's 12.1 and
 * the bead's Nonfading 9.24 / Fading 2.76 split cannot both be met: the shade weights 0.84 / 0.16
 * minimise the squared error and give Nonfading about 8.2 and Fading about 1.5. Dark and Liver Chestnut share one
 * shade weight and split it evenly, so the two are tested together.
 * Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Equoria-tknio (Q-DESK-683, Dot color batch 03). OLD contract: no dominant white, so the shares above
 * covered every horse. NEW contract: W13, the one-copy dominant white the game names Dominant White
 * Sabino, on 1.25 percent of starters (W13/w 0.0125: 1 of 80 American Miniatures in a random draw of
 * banked DNA with unknown phenotypes, Genes 12:1985 Tables 1 and 4; a small sample that Dot calls a
 * provisional benchmark). Those horses take the Dominant White Sabino coat and hide every other flag,
 * so each share above is multiplied by 0.9875: pinto 21.725, gray 5.925, leopard 8.8875, roan, dun
 * and silver 1.975, champagne 0.9875; tobiano 11.85, frame overo 4.9375, sabino 6.6163. Sabino 1 stays
 * 0.067 (6.0 percent of 416 tested carry it, inside the cohort figure). Splash White 1 has its own paragraph below.
 * W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test). Old contract: no W20 (w/w 0.9875).
 * New contract: W20/w on 1 in 200 founders (w/w 0.9825; 7.7 percent of 415 tested carry it). It only adds white to the
 * markings, so W13 stays 1.25 percent and no share moves.
 *
 * Splash White 1 (Equoria-bbxnj, Q-DESK-969 A, 2026-12-29; authorises changing this test). Old contract: no splash, so the
 * pinto category also counted a splash flag that never came. New contract: SW1/n on 1 in 200 founders, 0.4938 percent of all
 * horses (0.5 x 0.9875; a white horse hides it). One copy leaves the coat its own color name and is never named to the player
 * (Q-DESK-1139 A), so such a horse is counted by its coat; pinto stays tobiano, frame and sabino, as defined above. No share
 * moves.
 *
 * Targets are hard-coded constants, never read from the seed under test. The family and shade fits
 * below were measured once over 3000000 seeded rolls of the new seed (sd under 0.03 points), as
 * percent of all horses. Family stream: 400000 rolls on its own seed, tolerance at most 0.3 and at
 * least 4 sampling deviations. Shade stream: 600000 rolls on another seed, tolerance 0.15 and at least
 * 4 deviations. Five other seeds (1-5) each passed before these two seeds were fixed.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 * Equoria-5bb5p checks all 19 reachable seal brown modifier names individually (14 before Equoria-qjrqr). Fourteen use a
 * separate 40000-roll stream that draws the seed's positive Dun, Silver and Champagne pairs
 * equally within each locus. It checks reachability while the original streams measure breed
 * frequencies. The shared namer list supplies the other 14 names, checked across all three streams.
 * The probability of missing any of the 19 names in the supplemental sample is bounded at
 * less than one in 100 million by summing the unmasked genotype routes to each name.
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
 * Two Creams and two leopard copies (Equoria-qjrqr; owner ruling 2026-12-30, chat-1230-no-foal-only-colors: "ALL American
 * Miniature Horses have a chance at coming in these colors from the store"; it authorises changing this test). Old contract:
 * new horses had at most one copy of either gene, so fifteen colors, Fewspot Leopard and Snowcap came only in foals. New
 * contract: two copies are as frequent as the breed's own share of horses without the gene implies, and they come out of the
 * share of horses with one copy. So every coat without Cream keeps its share, and so does the leopard category. Horses with
 * one Cream are 0.9428 of what they were (0.1928 for 0.2045): palomino 4.45 to 4.2, buckskin 4.5 to 4.24, Smoky Black 2.41
 * to 2.27. That puts palomino further from its bead target and buckskin nearer; the sum of the squared gaps is smaller than
 * with the two-copy horses taken from those without the gene.
 *
 * Two copies of W20 and of Splash White 1 (Equoria-dklvd.1; same ruling, which authorizes changing this test). Old contract:
 * one copy only in a new horse. New contract: a fifth of the carriers have two; no more horses carry either gene, and no share moves.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Miniature Horse.txt');
const familyRolls = 400000;
const shadeRolls = 600000;
const sealModifierRolls = 40000;
const familyTolerance = 0.3;
const shadeTolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so about 15.1% of the bay share rolls as seal brown (the brown end
// of the bay range).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const wholeBreedSealModifierNames = [
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
];
const supplementalSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
];
const absentSealModifierNames = absentSealBrownModifierNames([
  ...wholeBreedSealModifierNames,
  ...supplementalSealModifierNames,
]);
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const doubleCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino', 'Smoky Cream'];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const white = 'Dominant White Sabino';

function sealModifierSamplingProfile(profile) {
  const alleleWeights = { ...profile.alleleWeights };
  for (const locus of ['D_Dun', 'Z_Silver', 'Ch_Champagne']) {
    const pairs = Object.entries(alleleWeights[locus] ?? {});
    const positivePairCount = pairs.filter(([, weight]) => weight > 0).length;
    alleleWeights[locus] = Object.fromEntries(
      pairs.map(([pair, weight]) => [pair, weight > 0 ? 1 / positivePairCount : weight]),
    );
  }
  return { ...profile, alleleWeights };
}

function roll(profile, seed, rolls, generationProfile = profile) {
  const rng = seededRng(seed);
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const counts = new Map(); // plain base coats by colour name
  const named = new Map(); // every coat by colour name, whatever its category
  const categories = new Map(); // the exclusive categories
  const flagCounts = { tobiano: 0, frame: 0, sabino: 0, splash: 0 };
  const unexpected = new Set();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(generationProfile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if ((phenotype.isWhite && phenotype.colorName !== white) || phenotype.isBrindle) {
      unexpected.add(phenotype.colorName);
    }
    for (const [key, flag] of [
      ['tobiano', 'hasTobiano'],
      ['frame', 'hasFrameOvero'],
      ['sabino', 'hasSabino'],
      ['splash', 'hasSplash'],
    ]) {
      if (phenotype[flag]) {
        flagCounts[key]++;
      }
    }
    const name = phenotype.colorName;
    bump(named, name);
    if (phenotype.hasTobiano || phenotype.hasFrameOvero || phenotype.hasSabino) {
      bump(categories, 'pinto');
    } else if (phenotype.isGrey) {
      bump(categories, 'gray');
    } else if (phenotype.isAppaloosa) {
      bump(categories, 'leopard');
    } else if (name.includes('Champagne')) {
      bump(categories, 'champagne');
    } else if (phenotype.isRoan || name.includes('Roan')) {
      bump(categories, 'roan');
    } else if (name.includes('Dun') || name.includes('Grulla')) {
      bump(categories, 'dun');
    } else if (name.includes('Silver')) {
      bump(categories, 'silver');
    } else {
      bump(counts, name);
    }
  }
  return { counts, named, categories, flagCounts, unexpected, offList, rolls };
}

describe('American Miniature Horse coat colors (Equoria-bgzgl, Equoria-tknio)', () => {
  let name;
  let profile;
  let family;
  let shade;
  let sealModifiers;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Miniature Horse.txt'));
    family = roll(profile, 20261217, familyRolls);
    shade = roll(profile, 20261218, shadeRolls);
    sealModifiers = roll(profile, 20261225, sealModifierRolls, sealModifierSamplingProfile(profile));
  }, 90000);

  const category = (stream, key) => ((stream.categories.get(key) ?? 0) / stream.rolls) * 100;
  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, target, tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('reads the seed and pins W13 at 1 in 80 and W20 and SW1 at 1 in 200, with no other dominant white or splash', () => {
    expect(name).toBe('American Miniature Horse');
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W13/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.9825,
      'W13/w': 0.0125,
      'W20/w': 0.004,
      'W20/W20': 0.001,
    });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.933, 'SB1/n': 0.067 });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
  });

  it('rolls Dominant White Sabino on 1.25 percent of starters (was 0), and no other white coat', () => {
    near(family, [white], 1.25, 0.1);
    near(shade, [white], 1.25, 0.1);
    expect([...family.unexpected, ...shade.unexpected]).toEqual([]);
  });

  it('rolls every overlay category near its bead target times 0.9875 (pinto, gray, leopard, roan, dun, silver, champagne)', () => {
    // 22 x 0.9875 = 21.725 and so on; the 1.25 percent white horses carry none of these flags.
    expect(Math.abs(category(family, 'pinto') - 21.725)).toBeLessThan(familyTolerance);
    expect(Math.abs(category(family, 'gray') - 5.925)).toBeLessThan(familyTolerance);
    expect(Math.abs(category(family, 'leopard') - 8.8875)).toBeLessThan(familyTolerance);
    expect(Math.abs(category(family, 'roan') - 1.975)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'dun') - 1.975)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'silver') - 1.975)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'champagne') - 0.9875)).toBeLessThan(0.1);
  });

  it('builds pinto from three patterns: tobiano 11.85, frame overo 4.9375, sabino 6.6163 of all horses; splash 0.4938 beside it', () => {
    const pct = count => (count / family.rolls) * 100;
    expect(Math.abs(pct(family.flagCounts.tobiano) - 11.85)).toBeLessThan(familyTolerance);
    expect(Math.abs(pct(family.flagCounts.frame) - 4.9375)).toBeLessThan(familyTolerance);
    expect(Math.abs(pct(family.flagCounts.sabino) - 6.6163)).toBeLessThan(familyTolerance);
    // 0.05 is at least 4.5 sampling deviations in both streams, and a tenth of the share.
    for (const { flagCounts, rolls } of [family, shade]) {
      expect(Math.abs((flagCounts.splash / rolls) * 100 - 0.4938)).toBeLessThan(0.05);
    }
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the measured fit', () => {
    near(family, [...bayNames, ...sealBrownNames], 17.28, familyTolerance);
    near(family, sealBrownNames, 2.6, familyTolerance);
    near(family, chestnutNames, 17.25, familyTolerance);
    near(family, [...blackNames, 'Smoky Black'], 11.7, familyTolerance);
    near(family, palominoNames, 4.2, familyTolerance);
    near(family, [...buckskinNames, 'Seal Buckskin'], 4.24, familyTolerance);
    near(family, ['Seal Buckskin'], 0.68, familyTolerance);
    near(family, ['Smoky Black'], 2.27, familyTolerance);
  });

  // 0.0572 (0.0117 for 0.2045) of the old one-Cream shares: palomino 4.45, buckskin 4.5, Smoky Black 2.41. The tolerance is
  // at least 5 sampling deviations of the largest.
  it('rolls the coats with two Creams at their shares, each of them in the whole-breed sample (Equoria-qjrqr)', () => {
    near(shade, ['Cremello'], 0.25, 0.05);
    near(shade, ['Perlino', 'Seal Perlino', 'Wild Perlino'], 0.26, 0.05);
    near(shade, ['Smoky Cream'], 0.14, 0.05);
    expect(doubleCreamNames.filter(coat => !shade.counts.has(coat))).toEqual([]);
  });

  it('rolls Fewspot Leopard and Snowcap, and allows and weighs the two-copy pairs (Equoria-qjrqr)', () => {
    expect(['Fewspot Leopard', 'Snowcap'].filter(coat => !shade.named.has(coat))).toEqual([]);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.7955, 'n/Cr': 0.1928, 'Cr/Cr': 0.0117 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.875, 'LP/lp': 0.1208, 'LP/LP': 0.0042 });
  });

  it('keeps the documented cream cost off the bead targets, constants only (Equoria-bgzgl; W13 adds 1.25 percent)', () => {
    // [measured fit, bead target, largest gap]: cream is independent of base colour, and the 1.25 percent
    // white horses leave each family a little short of its bead target.
    const costs = [
      { family: 'bay', fit: 17.28, target: 18, gap: 0.8 },
      { family: 'chestnut', fit: 17.25, target: 17, gap: 0.5 },
      // Equoria-qjrqr: one-Cream horses gave way to those with two, so palomino is further off and buckskin nearer.
      { family: 'black with smoky', fit: 11.7, target: 12, gap: 0.31 },
      { family: 'palomino', fit: 4.2, target: 5, gap: 0.81 },
      { family: 'buckskin', fit: 4.24, target: 4, gap: 0.3 },
    ];
    for (const { family: label, fit, target, gap } of costs) {
      expect([label, Math.abs(fit - target) < gap]).toEqual([label, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(shade, ['Standard Bay'], 7.2, shadeTolerance);
    near(shade, ['Golden Bay'], 1.33, shadeTolerance);
    near(shade, ['Blood Bay'], 1.76, shadeTolerance);
    near(shade, ['Copper Bay'], 1.33, shadeTolerance);
    near(shade, ['Mahogany Bay'], 2.32, shadeTolerance);
    near(shade, ['Honey Bay'], 0.73, shadeTolerance);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shade.counts.has('Wild Bay')).toBe(true);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 3.61)', () => {
    near(shade, ['Standard Chestnut'], 5.01, shadeTolerance);
    near(shade, ['Red Chestnut'], 5.52, shadeTolerance);
    near(shade, ['Light Chestnut'], 1.89, shadeTolerance);
    near(shade, ['Golden Chestnut'], 1.22, shadeTolerance);
    near(shade, ['Dark Chestnut', 'Liver Chestnut'], 3.61, shadeTolerance);
  });

  it('rolls the black shades at the least-squares fit: nonfading 7.9, fading 1.52, never the bead 9.24 / 2.76', () => {
    near(shade, ['Nonfading Black'], 7.9, shadeTolerance);
    near(shade, ['Fading Black'], 1.52, shadeTolerance);
    // constants only: the bead's Nonfading 9.24 / Fading 2.76 cannot both be met (Smoky Black takes the rest)
    expect(7.9).toBeLessThan(9.24);
    expect(1.52).toBeLessThan(2.76);
  });

  it('splits palomino and buckskin into their shades by the bead shares within each family', () => {
    const palomino = share(shade, palominoNames);
    const buckskin = share(shade, buckskinNames);
    const within = (names, familyShare, target) =>
      expect([names, Math.abs(share(shade, names) / familyShare - target) < 0.06]).toEqual([names, true]);
    within(['Classic Palomino'], palomino, 0.35);
    within(['Golden Palomino'], palomino, 0.25);
    within(['Light Palomino'], palomino, 0.15);
    within(['Dark Palomino'], palomino, 0.12);
    within(['Chocolate Palomino'], palomino, 0.08);
    within(['Isabella Palomino'], palomino, 0.05);
    within(['Classic Buckskin'], buckskin, 0.45);
    within(['Golden Buckskin'], buckskin, 0.28);
    within(['Buttermilk Buckskin'], buckskin, 0.17);
    within(['Copper Buckskin'], buckskin, 0.1);
  });

  it.each(wholeBreedSealModifierNames)('rolls %s in the whole-breed sample', modifier => {
    expect(shade.named.get(modifier) ?? 0).toBeGreaterThan(0);
  });

  it.each(supplementalSealModifierNames)('rolls %s in the supplemental seal brown sample', modifier => {
    expect(sealModifiers.named.get(modifier) ?? 0).toBeGreaterThan(0);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s', modifier => {
    for (const stream of [family, shade, sealModifiers]) {
      expect(stream.named.get(modifier) ?? 0).toBe(0);
    }
  });

  it('rolls only the named plain coats and Dominant White Sabino, never brindle, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...doubleCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
      white,
    ]);
    for (const stream of [family, shade]) {
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect(stream.offList).toBe(0);
    }
  });

  it('keeps the seed file honest: frame overo O/O is the only listed lethal, breeding may still give other pairs', () => {
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'] });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.allowedAlleles.O_FrameOvero.sort()).toEqual(['O/n', 'n/n']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp', 'LP/lp', 'LP/LP']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
