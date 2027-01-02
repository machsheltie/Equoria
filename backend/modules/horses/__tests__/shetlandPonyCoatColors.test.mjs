/**
 * Shetland pony coat colors (Equoria-7r8mj). The bead's targets (game estimates: the British studbook
 * allows every coat except spotted and the research gives no counts; never shown to players), as shares
 * of the whole generated breed, in nine exclusive categories that sum to 100:
 *   Black 40%      Nonfading 30.8, Fading 9.2
 *   Bay 15%        Standard 7.35, Golden 1.35, Blood 1.8, Copper 1.35, Mahogany 2.4, Honey 0.75, Wild 0
 *   Chestnut 14%   Standard 4.06, Red 4.48, Light 1.54, Golden 0.98, Dark 2.1, Liver 0.84
 *   Pinto 12%      any tobiano flag, over any other coat
 *   Gray 6%        every gray coat that is not pinto
 *   Dun 5%         every dun name (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, Seal Dun)
 *   Roan 3%        every roan name (Blue Roan, Red Roan, Seal Brown Roan)
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 2%    Classic 0.9, Golden 0.56, Buttermilk 0.34, Copper 0.2
 * The categories are classified in the order pinto, gray, roan, dun, then the plain base coat; the seed
 * file solves its loci in the same order (tobiano 0.12, gray 6/88, roan 3/82, dun 5/79, base mix over
 * the 74 left).
 *
 * KNOWN COST (queued as an owner question): cream (n/Cr 0.146) is independent of base colour, so
 * palomino : buckskin is fixed near chestnut : bay (17 : 17), and the bead asks 3 : 2. The least-squares
 * rate gives Palomino 2.42 (target 3) and Buckskin 2.55 (target 2). Cream also turns black into Smoky
 * Black (5.84 of the 40), counted in the black family, so plain black is 34.13 and the bead's Nonfading
 * 30.8 / Fading 9.2 fall by the same 14.6 percent to 26.28 / 7.85 (the shade weights keep the exact
 * 0.77 / 0.23). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Seal brown (owner ruling Q-DESK-672): 20% of the A copies became At, so 14.737% of the bay family
 * (0.0448 of 0.304) rolls as seal brown and 85.263% stays plain Bay. On a seal brown base a roan, dun
 * or tobiano keeps its own name (Seal Brown Roan, Seal Dun, Seal Brown Dunskin) and its own category:
 * seal brown horses are 3.476 of every 100 (E_ and At/At or At/a), so 0.104 of the 3 roan and 0.174 of
 * the 5 dun are seal-based. Cream on seal brown is Seal Buckskin, counted in the buckskin family.
 *
 * Expected shares below are hard-coded constants from the bead's targets and the documented cost
 * (family target x shade fraction x leak factor), never computed from the seed file. Three seeded
 * streams: the family shares come from a 100,000-roll stream; the shade shares (tolerance at most 0.15
 * points, each smaller than the shift a 0.05 change of its own weight would cause) come from their own,
 * larger stream; the seal-modifier names are counted in a third stream.
 *
 * Drives the real generator and color engine with the breed's real seed file profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Rare genes (Equoria-rpdov, 2026-12-22; Q-DESK-681 A and Q-DESK-969 A authorise changing this test). Old contract: no
 * double cream, W20, frame, sabino or splash. New contract: each starts on 1 pony in 200, one copy only except double
 * cream. Double cream comes out of the ponies with no cream (0.854 -> 0.849), so the plain families shrink by 0.59 percent
 * of themselves and the figures above for them are the old ones. Percent of all horses, old -> new: black family 40 ->
 * 39.766, bay family 14.908 -> 14.820, seal brown 2.197 -> 2.184, chestnut 14.156 -> 14.072, plain black 34.13 -> 33.931,
 * plain double cream 0 -> 0.371. Single cream coats do not move. No tolerance changed.
 *
 * Coverage of the new checks (share, rolls, tolerance, sampling deviations): frame, sabino and splash 0.5 each, 300,000,
 * 0.054, 4.2; W20 0.5, 300,000, 0.054, 4.2; plain double cream 0.371, 300,000, 0.047, 4.2; within double cream (every pony
 * forced to Cr/Cr, 450,000) Smoky Cream 39.965 (0.3, 4.1), Cremello 16.575 (0.237, 4.2), Perlino 14.757 (0.223, 4.2), Seal Perlino
 * 2.746 (0.105, 4.2). Their shades use evenly spaced rolls, exact to 0.024 points.
 * Five other seed sets were run by script over these new checks and none failed: worst 0.128 points, 2.43 deviations (Perlino).
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Mushroom (Equoria-ohvry, owner ruling Q-DESK-1089 B, 2026-12-23: add mushroom now, accepting that it looks wrong until
 * the color update; it authorises changing this test). Old contract: no mushroom, N/N only. New contract: 1 pony in 200
 * starts with one copy, never two, and one copy shows as a Mushroom name. Those ponies leave the plain families. Percent of
 * all horses, old -> new: black family 39.766 -> 39.567, bay family 14.820 -> 14.746, seal brown 2.184 -> 2.173, chestnut
 * 14.072 -> 14.002, plain black 33.931 -> 33.761, Smoky Black 5.836 -> 5.806, palomino 2.420 -> 2.408, plain buckskin 2.173
 * -> 2.162, plain Mushroom 0 -> 0.366. Dun, gray, roan, Seal Buckskin and double cream do not move. No tolerance changed.
 * Coats with no Mushroom name on her list (Grulla, Seal Buckskin, the double creams) keep their plain name.
 * Coverage of the new checks (share, rolls, tolerance, sampling deviations; measured miss on this seed and the worst of five
 * other seeds): carriers 0.5, 300,000, 0.052, 4.0; 0.0067 and 0.0233 (1.8). Plain Mushroom 0.366, 300,000, 0.0445, 4.0;
 * 0.0033 and 0.0180 (1.6). All eleven Mushroom shade tables: 10,000 evenly spaced rolls each, exact. The moved family
 * shares were re-measured on the same six seeds and none failed: worst 3.1 deviations (Standard Bay, on this seed).
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old
 * contract: one copy only of splash and W20 in a new pony. New contract: a fifth of the carriers of each have two copies, 0.1
 * percent of all ponies; no more ponies carry either, and no coat share moves. This replaces any line above that says
 * otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Shetland pony.txt');
const familyRolls = 100000;
const shadeRolls = 300000;
const sealRolls = 300000;
const doubleCreamRolls = 450000;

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
const blackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// The Mushroom names met on a pony that is not tobiano, gray, dun or roan.
const plainMushroomNames = [
  'Mushroom Chestnut',
  'Mushroom Palomino',
  'Mushroom Black',
  'Mushroom Smoky Black',
  'Mushroom Bay',
  'Mushroom Buckskin',
  'Mushroom Seal Brown',
];

// Hard-coded model constants (percent of all horses): the bay family without cream is 14.746, of which
// 14.737% is seal brown (bayKept 0.85263); chestnut without cream 14.002; palomino 2.408; buckskin
// family (with Seal Buckskin) 2.538 of which 0.3756 is Seal Buckskin; Smoky Black 5.806.
const bayFamily = 14.746;
const bayKept = 0.85263;
const sealFamily = 2.173;
const chestnutFamily = 14.002;
const palominoFamily = 2.408;
const buckskinFamily = 2.538;
const sealBuckskin = 0.3756;
const plainBuckskin = 2.162;
const plainBlack = 33.761;
const blackFamily = 39.567;
const plainMushroom = 0.366;
const doubleCream = 0.371;
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream', 'Seal Perlino', 'Wild Perlino'];

const rollBreed = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive overlay categories
  const sealOverlay = { roan: 0, dun: 0 };
  const unexpected = new Set();
  const flags = { tobiano: 0, frame: 0, sabino: 0, splash: 0, w20: 0, twoSplash: 0, twoW20: 0, mushroom: 0, other: 0 };
  let offList = 0;
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isWhite || phenotype.isBrindle || phenotype.isAppaloosa) {
      unexpected.add(phenotype.colorName);
    }
    if (phenotype.hasTobiano) {
      flags.tobiano++;
    }
    flags.frame += phenotype.hasFrameOvero ? 1 : 0;
    flags.sabino += phenotype.hasSabino ? 1 : 0;
    flags.splash += phenotype.hasSplash ? 1 : 0;
    flags.w20 += genotype.W_DominantWhite !== 'w/w' ? 1 : 0;
    flags.twoSplash += genotype.SW_SplashWhite === 'SW1/SW1' ? 1 : 0;
    flags.twoW20 += genotype.W_DominantWhite === 'W20/W20' ? 1 : 0;
    flags.mushroom += genotype.MFSD12_Mushroom === 'M/N' ? 1 : 0;
    if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
      flags.other++;
    }
    const name = phenotype.colorName;
    if (phenotype.hasTobiano) {
      bump(categories, 'pinto');
    } else if (phenotype.isGrey) {
      bump(categories, 'gray');
    } else if (phenotype.isRoan || name.includes('Roan')) {
      bump(categories, 'roan');
      if (name.includes('Seal')) {
        sealOverlay.roan++;
      }
    } else if (name.includes('Dun') || name.includes('Grulla')) {
      bump(categories, 'dun');
      if (name.includes('Seal')) {
        sealOverlay.dun++;
      }
    } else {
      bump(counts, name);
    }
  }
  return { counts, categories, sealOverlay, unexpected, flags, offList, rolls };
};

describe('Shetland pony coat colors (Equoria-7r8mj)', () => {
  let profile;
  let family;
  let shade;
  let seal;
  let creamy;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Shetland pony.txt'));
    family = rollBreed(profile, 20261215, familyRolls);
    shade = rollBreed(profile, 20261216, shadeRolls);
    seal = rollBreed(profile, 20261217, sealRolls);
    const allDoubleCream = { ...profile.alleleWeights, Cr_Cream: { 'Cr/Cr': 1 } };
    creamy = rollBreed({ ...profile, alleleWeights: allDoubleCream }, 20262202, doubleCreamRolls);
  }, 200000);

  const category = (sample, key) => ((sample.categories.get(key) ?? 0) / sample.rolls) * 100;
  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  const near = (sample, names, target, tolerance) =>
    expect([names, Math.abs(share(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (pinto 12, gray 6, dun 5, roan 3)', () => {
    expect(Math.abs(category(family, 'pinto') - 12)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'gray') - 6)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'dun') - 5)).toBeLessThan(0.3);
    expect(Math.abs(category(family, 'roan') - 3)).toBeLessThan(0.3);
  });

  it('builds pinto from tobiano, 12 of all horses; frame, sabino and splash are rare, about 1.49 together', () => {
    expect(Math.abs((family.flags.tobiano / familyRolls) * 100 - 12)).toBeLessThan(0.3);
    // 1 - 0.995 cubed is 1.4925 percent.
    expect(Math.abs((shade.flags.other / shadeRolls) * 100 - 1.4925)).toBeLessThan(0.093);
  });

  it('rolls frame, sabino, splash and W20 on about 1 pony in 200 each', () => {
    for (const gene of ['frame', 'sabino', 'splash', 'w20']) {
      expect([gene, Math.abs((shade.flags[gene] / shadeRolls) * 100 - 0.5) < 0.054]).toEqual([gene, true]);
    }
  });

  it('rolls two splash genes and two W20 copies on 1 pony in 1,000 each', () => {
    for (const gene of ['twoSplash', 'twoW20']) {
      // 4.2 sampling deviations of 0.1 percent in this stream.
      expect([gene, Math.abs((shade.flags[gene] / shadeRolls) * 100 - 0.1) < 0.0243]).toEqual([gene, true]);
    }
  });

  it('rolls plain double cream on 0.371 of all horses, split by base color', () => {
    near(shade, doubleCreamNames, doubleCream, 0.047);
    // Every pony of this stream has two creams; a pinto, gray or roan one is counted in its own category. A dun Seal Perlino keeps the plain name, so it is counted here.
    near(creamy, ['Smoky Cream'], 39.965, 0.3);
    near(creamy, ['Cremello'], 16.575, 0.237);
    near(creamy, ['Perlino'], 14.757, 0.223);
    near(creamy, ['Seal Perlino'], 2.746, 0.105);
  });

  it.each([
    ['Smoky Cream', 'a/a', 'E/e', { standard: 50, dark: 50 }],
    ['Cremello', 'a/a', 'e/e', { light: 30, standard: 40, dark: 30 }],
    ['Perlino', 'A/a', 'E/e', { light: 30, standard: 40, dark: 30 }],
    ['Seal Perlino', 'At/a', 'E/e', { light: 30, standard: 40, dark: 30 }],
  ])('rolls the %s shades at their weights', (color, agouti, extension, split) => {
    const genotype = { ...genericDefaults, E_Extension: extension, A_Agouti: agouti, Cr_Cream: 'Cr/Cr' };
    const steps = 4200;
    const met = {};
    for (let i = 0; i < steps; i++) {
      const { colorName, shade: word } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
      expect(colorName).toBe(color);
      met[word] = (met[word] ?? 0) + 100 / steps;
    }
    expect(Object.keys(met).sort()).toEqual(Object.keys(split).sort());
    for (const [word, percent] of Object.entries(split)) {
      expect([word, Math.abs(met[word] - percent) < 0.15]).toEqual([word, true]);
    }
  });

  it('rolls mushroom on about 1 pony in 200, 0.366 of all horses in a plain Mushroom coat', () => {
    expect(Math.abs((shade.flags.mushroom / shadeRolls) * 100 - 0.5)).toBeLessThan(0.052);
    near(shade, plainMushroomNames, plainMushroom, 0.0445);
  });

  it.each([
    ['Mushroom Chestnut', { E_Extension: 'e/e' }],
    ['Mushroom Palomino', { E_Extension: 'e/e', Cr_Cream: 'n/Cr' }],
    ['Mushroom Red Dun', { E_Extension: 'e/e', D_Dun: 'D/nd2' }],
    ['Mushroom Red Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }],
    ['Mushroom Black', { A_Agouti: 'a/a' }],
    ['Mushroom Smoky Black', { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }],
    ['Mushroom Bay', { A_Agouti: 'A/a' }],
    ['Mushroom Buckskin', { A_Agouti: 'A/a', Cr_Cream: 'n/Cr' }],
    ['Mushroom Bay Dun', { A_Agouti: 'A/a', D_Dun: 'D/nd2' }],
    ['Mushroom Bay Roan', { A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' }],
    ['Mushroom Seal Brown', { A_Agouti: 'At/a' }],
  ])('rolls %s light, standard and dark at 30, 40 and 30 in 100', (color, loci) => {
    const genes = { ...loci, MFSD12_Mushroom: 'M/N' };
    const genotype = { ...genericDefaults, ...genes };
    const steps = 10000;
    const met = {};
    for (let i = 0; i < steps; i++) {
      const { colorName, shade: word } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
      expect(colorName).toBe(color);
      met[word] = (met[word] ?? 0) + 1;
    }
    expect(met).toEqual({ light: 3000, standard: 4000, dark: 3000 });
  });

  it('two mushroom carriers can have a foal with one copy or with both', () => {
    const parent = { ...genericDefaults, E_Extension: 'e/e', MFSD12_Mushroom: 'M/N' };
    const rng = seededRng(20262301);
    const foals = new Set();
    for (let i = 0; i < 200; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      foals.add(foal.MFSD12_Mushroom);
      expect(calculatePhenotype(foal).colorName.startsWith('Mushroom')).toBe(foal.MFSD12_Mushroom !== 'N/N');
    }
    expect([...foals].sort()).toEqual(['M/M', 'M/N', 'N/N']);
  });

  it('rolls the base families near the fitted shares: black 39.567, bay 14.746 (with seal brown), chestnut 14.002', () => {
    near(family, [...blackNames, 'Smoky Black'], blackFamily, 0.3);
    near(family, [...bayNames, ...sealBrownNames], bayFamily, 0.3);
    near(family, sealBrownNames, sealFamily, 0.3);
    near(family, chestnutNames, chestnutFamily, 0.3);
  });

  it('rolls palomino and buckskin at the documented cream fit, short of palomino 3 and over buckskin 2', () => {
    near(family, palominoNames, palominoFamily, 0.3);
    near(family, [...buckskinNames, 'Seal Buckskin'], buckskinFamily, 0.3);
    near(family, ['Smoky Black'], 5.806, 0.3);
    // the cost: one cream rate serves both, so the bead's 3 : 2 cannot be met
    expect(share(family, palominoNames)).toBeLessThan(3);
    expect(share(family, [...buckskinNames, 'Seal Buckskin'])).toBeGreaterThan(2);
  });

  it('rolls each bay shade at its bead share of the whole breed (seal brown taken out)', () => {
    near(shade, ['Standard Bay'], 7.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Golden Bay'], 1.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Blood Bay'], 1.8 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Copper Bay'], 1.35 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Mahogany Bay'], 2.4 * (bayFamily / 15) * bayKept, 0.15);
    near(shade, ['Honey Bay'], 0.75 * (bayFamily / 15) * bayKept, 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near(shade, [name], sealFamily / 6, 0.08);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shade.counts.has('Wild Bay')).toBe(true);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its bead share of the whole breed (Dark and Liver together)', () => {
    near(shade, ['Standard Chestnut'], 4.06 * (chestnutFamily / 14), 0.15);
    near(shade, ['Red Chestnut'], 4.48 * (chestnutFamily / 14), 0.15);
    near(shade, ['Light Chestnut'], 1.54 * (chestnutFamily / 14), 0.15);
    near(shade, ['Golden Chestnut'], 0.98 * (chestnutFamily / 14), 0.15);
    near(shade, ['Dark Chestnut', 'Liver Chestnut'], 2.94 * (chestnutFamily / 14), 0.15);
  });

  it('rolls the black shades at the bead split of plain black: nonfading 26.00, fading 7.77', () => {
    near(shade, ['Nonfading Black'], 0.77 * plainBlack, 0.15);
    near(shade, ['Fading Black'], 0.23 * plainBlack, 0.15);
    // the bead's Nonfading 30.8 / Fading 9.2 cannot both be met: Smoky Black takes 14.6 percent
    expect(share(shade, ['Nonfading Black'])).toBeLessThan(30.8);
    expect(share(shade, ['Fading Black'])).toBeLessThan(9.2);
  });

  it('rolls each palomino and buckskin shade at its bead fraction of the documented family', () => {
    near(shade, ['Classic Palomino'], 0.35 * palominoFamily, 0.1);
    near(shade, ['Golden Palomino'], 0.25 * palominoFamily, 0.1);
    near(shade, ['Light Palomino'], 0.15 * palominoFamily, 0.1);
    near(shade, ['Dark Palomino'], 0.12 * palominoFamily, 0.1);
    near(shade, ['Chocolate Palomino'], 0.08 * palominoFamily, 0.1);
    near(shade, ['Isabella Palomino'], 0.05 * palominoFamily, 0.1);
    near(shade, ['Classic Buckskin'], 0.45 * plainBuckskin, 0.1);
    near(shade, ['Golden Buckskin'], 0.28 * plainBuckskin, 0.1);
    near(shade, ['Buttermilk Buckskin'], 0.17 * plainBuckskin, 0.1);
    near(shade, ['Copper Buckskin'], 0.1 * plainBuckskin, 0.1);
    near(shade, ['Seal Buckskin'], sealBuckskin, 0.1);
  });

  it('keeps every shade tolerance below the shift a 0.05 change of its own weight would cause', () => {
    const shift = (familyShare, mapName, key) => {
      const weights = profile.shadeBias[mapName];
      const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
      expect(weights[key]).toBeGreaterThan(0);
      return (familyShare * 0.05) / total;
    };
    // [family share of all horses, map, key, tolerance used above]
    const checks = [
      [bayFamily * bayKept, 'Bay', 'honey', 0.15],
      [bayFamily * bayKept, 'Bay', 'standard', 0.15],
      [sealFamily, 'Seal Brown', 'standard', 0.08],
      [chestnutFamily, 'Chestnut', 'golden', 0.15],
      [plainBlack, 'Black', 'faded', 0.15],
      [palominoFamily, 'Palomino', 'isabella', 0.1],
      [plainBuckskin, 'Buckskin', 'copper', 0.1],
    ];
    for (const [familyShare, mapName, key, tolerance] of checks) {
      expect([mapName, key, tolerance < shift(familyShare, mapName, key)]).toEqual([mapName, key, true]);
    }
  });

  it('counts a roan or dun on a seal brown base in its own category, named Seal, never Bay Roan or Bay Dun', () => {
    // 3.476 of every 100 horses are seal brown based: 0.104 of the 3 roan and 0.174 of the 5 dun
    expect(Math.abs((seal.sealOverlay.roan / sealRolls) * 100 - 0.104)).toBeLessThan(0.06);
    expect(Math.abs((seal.sealOverlay.dun / sealRolls) * 100 - 0.174)).toBeLessThan(0.06);
    expect(seal.sealOverlay.roan).toBeGreaterThan(0);
    expect(seal.sealOverlay.dun).toBeGreaterThan(0);
  });

  it('rolls only the named plain coats, never white, brindle or leopard, and no genotype outside the list', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
      ...doubleCreamNames,
      ...plainMushroomNames,
    ]);
    for (const sample of [family, shade, seal, creamy]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.unexpected]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, no leopard, silver or O/O', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    // Q-DESK-1089 B: one copy only at the start.
    expect(profile.allowedAlleles.MFSD12_Mushroom).toEqual(['N/N', 'M/N']);
    expect(profile.alleleWeights.MFSD12_Mushroom).toEqual({ 'N/N': 0.995, 'M/N': 0.005 });
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
