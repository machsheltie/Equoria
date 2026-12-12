/**
 * Sandalwood Pony coat colors (Equoria-f9ys0). The bead's targets (game estimates from a 102-pony
 * Central Sumba survey, never shown to players), as shares of the whole generated breed in eleven
 * exclusive categories that sum to 100:
 *   Bay 22.55        Standard 11.0495, Golden 2.0295, Blood 2.706, Copper 2.0295, Mahogany 3.608, Honey 1.1275, Wild 0
 *   Chestnut 18.63   Standard 5.4027, Red 5.9616, Light 2.0493, Golden 1.3041, Dark 2.7945 + Liver 1.1178
 *   Black 14.71      Nonfading 11.3267, Fading 3.3833
 *   Cremello appearance 12.75   mapped to double cream (Cremello, Perlino, Seal Perlino, Smoky Cream)
 *   Brown (type unresolved) 10.78   mapped to Seal Brown (owner ruling Q-DESK-672)
 *   Palomino 9.8     Classic 3.43, Golden 2.45, Light 1.47, Dark 1.176, Chocolate 0.784, Isabella 0.49
 *   Dark gray 4.9 + Gray 1.96   one gray family, 6.86 (the engine names grays by a genotype hash)
 *   White (mechanism unknown) 1.96   mapped to one-copy dominant white W4/w (interim, owner question queued)
 *   Skewbald pattern 0.98   mapped to tobiano, a flag on any coat
 *   Roan 0.98        every roan name (Bay, Red, Blue, Seal Brown, Palomino, Buckskin, Perlino Roan)
 * Classified in the order white, tobiano, gray, then the coat name; the seed solves its loci in the same order.
 *
 * KNOWN COST (documented in the seed header; owner questions queued): cream is independent of base colour and
 * the 20% At rule caps Seal Brown at one fifth of the bay-type horses, so one least-squares fit over the exact
 * coat names leaves (percent of all horses, bead target in brackets): Bay 23.74 (22.55), Chestnut 20.78
 * (18.63), Black incl. Smoky Black 15.59 (14.71; plain black 13.11, Smoky Black 2.48), Cremello family 13.63
 * (12.75), Seal Brown 5.94 (10.78), Palomino 3.93 (9.8), Roan 0.99 (0.98) and the unlisted single-cream coats
 * Buckskin 4.49 plus Seal Buckskin 1.12 (not in the bead). White 1.96, tobiano 0.98 and gray 6.86 are exact.
 * The fit values are hard-coded here from the exact enumeration of the genotypes; the bead's targets are hard-coded
 * from the bead. Neither is computed from the seed. Each shade keeps the bead's exact fraction of its family
 * (target shade / target family), so a shade's expected share is that fraction times the fitted family share; the
 * black shades are fractions of PLAIN black (13.11), the bead's 0.77 / 0.23.
 *
 * Modifiers on the seal brown base are counted under their own names: Seal Buckskin (single cream on At) in the
 * Buckskin leak, Seal Perlino (double cream on At) in the Cremello family, Seal Brown Roan in Roan. Never "every
 * roan is Bay Roan". Dark Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark and Liver
 * are tested together. Wild Bay has no shade weight.
 *
 * Each sample has its own genotype and phenotype streams (family 300,000 rolls, shades 500,000), so no shade
 * tolerance exceeds 0.15 points and no family tolerance exceeds 0.3.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sandalwood Pony.txt');
const familyRolls = 300000;
const shadeRolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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
const cremelloNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream'];
const roanNames = [
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Palomino Roan',
  'Buckskin Roan',
  'Perlino Roan',
];

// Hard-coded from the bead (Equoria-f9ys0): target of each family, percent of all horses.
const bead = { bay: 22.55, chestnut: 18.63, black: 14.71, cremello: 12.75, sealBrown: 10.78, palomino: 9.8 };
const beadOverlay = { white: 1.96, tobiano: 0.98, gray: 6.86, roan: 0.98 };
// The least-squares fit documented above (exact enumeration of every genotype), percent of all horses.
const fit = {
  bay: 23.7428,
  chestnut: 20.7811,
  blackPlain: 13.111,
  smokyBlack: 2.477,
  cremello: 13.6305,
  sealBrown: 5.9357,
  palomino: 3.9267,
  buckskinPlain: 4.486,
  sealBuckskin: 1.122,
  roan: 0.9876,
};
const fitBlackFamily = fit.blackPlain + fit.smokyBlack;
const fitBuckskinAll = fit.buckskinPlain + fit.sealBuckskin;

const shadeChecks = [
  { names: ['Standard Bay'], target: 11.0495, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], target: 2.0295, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], target: 2.706, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], target: 2.0295, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], target: 3.608, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], target: 1.1275, of: bead.bay, fitFamily: fit.bay, family: 'Bay', key: 'honey' },
  {
    names: ['Standard Chestnut'],
    target: 5.4027,
    of: bead.chestnut,
    fitFamily: fit.chestnut,
    family: 'Chestnut',
    key: 'standard',
  },
  {
    names: ['Red Chestnut'],
    target: 5.9616,
    of: bead.chestnut,
    fitFamily: fit.chestnut,
    family: 'Chestnut',
    key: 'medium',
  },
  {
    names: ['Light Chestnut'],
    target: 2.0493,
    of: bead.chestnut,
    fitFamily: fit.chestnut,
    family: 'Chestnut',
    key: 'light',
  },
  {
    names: ['Golden Chestnut'],
    target: 1.3041,
    of: bead.chestnut,
    fitFamily: fit.chestnut,
    family: 'Chestnut',
    key: 'golden',
  },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    target: 2.7945 + 1.1178,
    of: bead.chestnut,
    fitFamily: fit.chestnut,
    family: 'Chestnut',
    key: 'dark',
  },
  {
    names: ['Nonfading Black'],
    target: 11.3267,
    of: bead.black,
    fitFamily: fit.blackPlain,
    family: 'Black',
    key: 'standard',
    tolerance: 0.11,
  },
  {
    names: ['Fading Black'],
    target: 3.3833,
    of: bead.black,
    fitFamily: fit.blackPlain,
    family: 'Black',
    key: 'faded',
    tolerance: 0.11,
  },
  {
    names: ['Classic Palomino'],
    target: 3.43,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'standard',
  },
  {
    names: ['Golden Palomino'],
    target: 2.45,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'golden',
  },
  {
    names: ['Light Palomino'],
    target: 1.47,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'light',
  },
  {
    names: ['Dark Palomino'],
    target: 1.176,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'dark',
  },
  {
    names: ['Chocolate Palomino'],
    target: 0.784,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'chocolate',
  },
  {
    names: ['Isabella Palomino'],
    target: 0.49,
    of: bead.palomino,
    fitFamily: fit.palomino,
    family: 'Palomino',
    key: 'isabella',
  },
].map(check => ({
  ...check,
  // the bead's exact within-family fraction times the fitted family share
  percent: (check.target / check.of) * check.fitFamily,
  // palomino is 3.93 of all horses, so a 0.05 weight change moves Classic Palomino only 0.12 points: 0.1 there
  tolerance: check.tolerance ?? (check.family === 'Palomino' ? 0.1 : 0.15),
}));

// seal brown: no bead shade targets, seven equal shades (owner ruling) of the fitted seal brown share
const sealShadeChecks = ['standard', 'dark', 'light', 'sealskin', 'black', 'mahogany', 'chocolate'].map(
  (key, index) => ({
    names: [sealBrownNames[index]],
    percent: fit.sealBrown / 7,
    tolerance: 0.15,
    family: 'Seal Brown',
    key,
    fitFamily: fit.sealBrown,
  }),
);
// default shade maps of the unlisted single-cream buckskin coat (documented default)
const buckskinShadeChecks = [
  ['Classic Buckskin', 0.45, 'standard'],
  ['Golden Buckskin', 0.28, 'golden'],
  ['Buttermilk Buckskin', 0.17, 'cream'],
  ['Copper Buckskin', 0.1, 'copper'],
].map(([name, fraction, key]) => ({
  names: [name],
  percent: fraction * fit.buckskinPlain,
  tolerance: 0.1,
  family: 'Buckskin',
  key,
  fitFamily: fit.buckskinPlain,
}));

const flagNames = ['isAppaloosa', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map(); // coats that are not white, tobiano or gray, by colour name
  const categories = new Map(); // white / tobiano / gray
  const grayNames = new Set();
  const whiteNames = new Set();
  const flags = new Set();
  let offList = 0;
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.isWhite) {
      bump(categories, 'white');
      whiteNames.add(phenotype.colorName);
    } else if (phenotype.hasTobiano) {
      bump(categories, 'tobiano');
    } else if (phenotype.isGrey) {
      bump(categories, 'gray');
      grayNames.add(phenotype.colorName);
    } else {
      bump(counts, phenotype.colorName);
    }
  }
  return { counts, categories, grayNames, whiteNames, flags, offList, rolls };
};

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
const category = (sample, key) => ((sample.categories.get(key) ?? 0) / sample.rolls) * 100;

describe('Sandalwood Pony coat colors (Equoria-f9ys0)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sandalwood Pony.txt'));
    family = roll(profile, familyRolls, 20261221, 20261222);
    shades = roll(profile, shadeRolls, 20261223, 20261224);
  }, 90000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls white 1.96, tobiano (skewbald) 0.98 and gray (dark gray + gray) 6.86 at the bead targets', () => {
    expect(Math.abs(category(family, 'white') - beadOverlay.white)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'tobiano') - beadOverlay.tobiano)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'gray') - beadOverlay.gray)).toBeLessThan(0.15);
  });

  it('rolls roan 0.98 at the bead target, counting every roan name (Seal Brown Roan included)', () => {
    nearTarget(family, roanNames, beadOverlay.roan, 0.15);
    nearTarget(family, roanNames, fit.roan, 0.15);
    expect(family.counts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shades.counts.get('Perlino Roan')).toBeGreaterThan(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), cremello, seal brown and palomino at the documented fit', () => {
    nearTarget(family, bayNames, fit.bay, 0.25);
    nearTarget(family, chestnutNames, fit.chestnut, 0.25);
    nearTarget(family, [...blackNames, 'Smoky Black'], fitBlackFamily, 0.25);
    nearTarget(family, cremelloNames, fit.cremello, 0.25);
    nearTarget(family, sealBrownNames, fit.sealBrown, 0.25);
    nearTarget(family, palominoNames, fit.palomino, 0.25);
    nearTarget(family, [...buckskinNames, 'Seal Buckskin'], fitBuckskinAll, 0.25);
  });

  it('states the cost against the bead: bay, chestnut, black and cremello run high, seal brown and palomino short', () => {
    const percent = names => sharePercent(family, names);
    expect(percent(bayNames)).toBeGreaterThan(bead.bay);
    expect(percent(chestnutNames)).toBeGreaterThan(bead.chestnut);
    expect(percent([...blackNames, 'Smoky Black'])).toBeGreaterThan(bead.black);
    expect(percent(cremelloNames)).toBeGreaterThan(bead.cremello);
    // the 20% At rule caps seal brown near one fifth of the bay-type horses
    expect(percent(sealBrownNames)).toBeLessThan(bead.sealBrown);
    expect(percent(palominoNames)).toBeLessThan(bead.palomino);
    // unlisted coats of the independent cream locus: Buckskin, Seal Buckskin and Smoky Black
    nearTarget(family, ['Seal Buckskin'], fit.sealBuckskin, 0.15);
    nearTarget(family, ['Smoky Black'], fit.smokyBlack, 0.15);
  });

  it('rolls each bay, chestnut, black and palomino shade at the bead fraction of its fitted family (own stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls the seven seal brown shades equally and the default buckskin shades (own stream)', () => {
    for (const { names, percent, tolerance } of sealShadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
    for (const { names, percent, tolerance } of buckskinShadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(family.counts.has('Wild Bay')).toBe(false);
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only the named coats: dominant white, engine grays, no dun, silver, champagne, leopard or off-list genotype', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...cremelloNames,
      ...roanNames,
      'Seal Buckskin',
      'Smoky Black',
    ]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.whiteNames]).toEqual(['Dominant White']);
      expect([...sample.grayNames].filter(name => !greyColorNames.includes(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key, fitFamily } of [
      ...shadeChecks,
      ...sealShadeChecks,
      ...buckskinShadeChecks,
    ]) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * fitFamily;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * fitFamily - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: E, A, cream, roan, gray, tobiano and white vary; the A split is the 20% At rule', () => {
    const varying = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'Rn_Roan', 'G_Gray', 'TO_Tobiano', 'W_DominantWhite'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!varying.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.W_DominantWhite.sort()).toEqual(['W4/w', 'w/w']);
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Palomino',
      'Seal Brown',
      'Smoky Black',
    ]);
  });
});
