/**
 * Narym Pony coat colors (Equoria-5xth0). The bead's targets, as shares of the whole generated
 * breed (game estimates, never shown to players): Dun 72%, Unknown 28%.
 *
 * Savrasaya is a local, dun-looking term with no confirmed allele, so the 72% is the one supported
 * dun gene: a dun coat shows by the base color underneath (Bay Dun, Seal Dun, Grulla, Red Dun), and
 * loci roll independently, so dun lands on every base in the base mix.
 *
 * The Unknown 28% follows the Q-DESK-660 default A (pending the owner's answer): Bay 50 / Chestnut 25
 * / Black 15 / Gray 10 of the unknown share, no patterns, no dilutions. As shares of the breed:
 *   Gray 2.8 (hides dun)   Bay 14   Chestnut 7   Black 4.2   (28 in all)
 * Solved in order: gray 2.8; dun 72 / (1 - 0.028); E and A give bay : chestnut : black = 14 : 7 : 4.2
 * of what is left. These are the FITTED constants below; the fit is exact, so the documented cost is
 * zero, but the unknown split itself waits on Q-DESK-660 (checked as constants-only arithmetic).
 *
 * Seal brown (Q-DESK-672): 20% of the A copies are At, so 17.09% of the bay-family horses are seal
 * brown. Every modifier on that base has its own name and its own check: Seal Dun (a dun on At/At or
 * At/a) is counted apart from Bay Dun. Fitted constants (percent of the whole breed):
 *   Dun 72     Bay Dun 33.16   Seal Dun 6.84   Red Dun 20   Grulla 12
 *   Bay (not dun) 11.61 = 14 * 0.8291   Seal Brown (not dun) 2.39 = 14 * 0.1709
 *   Bay shades Standard .49 / Golden .09 / Blood .12 / Copper .09 / Mahogany .16 / Honey .05
 *   Black 4.2: Nonfading .77 / Fading .23
 *   Chestnut 7: Standard .29 / Red .32 / Light .11 / Golden .07 / Dark and Liver together .21
 * Wild Bay has no shade weight. Dun coats have one shade each. Dark Chestnut never rolls on its own;
 * the engine names it Liver Chestnut, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile. Each group of
 * checks (families, bay shades, chestnut and black shades) rolls its own seeded stream, so every run
 * checks the same reproducible sample. Family tolerances are at most 0.3 points and shade
 * tolerances at most 0.15.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Narym Pony.txt');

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
const dunNames = ['Bay Dun', 'Seal Dun', 'Grulla', 'Red Dun'];

// Bead constants (Equoria-5xth0) and the Q-DESK-660 default A split of the unknown share.
const beadDun = 72;
const beadUnknown = 28;
const unknownSplit = { bay: 0.5, chestnut: 0.25, black: 0.15, gray: 0.1 };
// Fitted constants, percent of the whole breed.
const fitted = {
  dun: 72,
  gray: 2.8,
  bayFamily: 14,
  chestnut: 7,
  black: 4.2,
  bayDun: 33.16,
  sealDun: 6.84,
  redDun: 20,
  grulla: 12,
  bay: 11.61,
  sealBrown: 2.39,
};
const familyTolerance = 0.3;
const shadeTolerance = 0.15;

const rollStream = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    for (const flag of [
      'isAppaloosa',
      'isWhite',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'isBrindle',
      'hasTobiano',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, rolls };
};

const shareOf = (stream, names) =>
  (names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / stream.rolls) * 100;
const grayNames = stream => [...stream.counts.keys()].filter(name => name.endsWith('Grey'));
const expectNear = (stream, names, percent, tolerance) => {
  const actual = shareOf(stream, names);
  expect([names, Math.abs(actual - percent) < tolerance]).toEqual([names, true]);
};

describe('Narym Pony coat colors (Equoria-5xth0)', () => {
  let profile;
  let breedName;
  let families;
  let bayShades;
  let otherShades;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Narym Pony.txt'));
    families = rollStream(profile, 20261215, 100000);
    bayShades = rollStream(profile, 20261216, 150000);
    otherShades = rollStream(profile, 20261217, 150000);
  }, 60000);

  it('reads its own seed file: the parsed breed name is exactly Narym Pony', () => {
    expect(breedName).toBe('Narym Pony');
  });

  it('rolls only the named coats and the grays, with no pattern or overlay flags', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    for (const stream of [families, bayShades, otherShades]) {
      expect([...stream.counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('documents the fit by constants only: the bead targets, the Q-DESK-660 default A split, no gap', () => {
    expect(beadDun + beadUnknown).toBe(100);
    expect(fitted.dun).toBe(beadDun);
    expect(fitted.gray).toBeCloseTo(beadUnknown * unknownSplit.gray, 2);
    expect(fitted.bayFamily).toBeCloseTo(beadUnknown * unknownSplit.bay, 2);
    expect(fitted.chestnut).toBeCloseTo(beadUnknown * unknownSplit.chestnut, 2);
    expect(fitted.black).toBeCloseTo(beadUnknown * unknownSplit.black, 2);
    expect(fitted.bay + fitted.sealBrown).toBeCloseTo(fitted.bayFamily, 2);
    expect(fitted.bayDun + fitted.sealDun + fitted.redDun + fitted.grulla).toBeCloseTo(fitted.dun, 2);
  });

  it('rolls the families at the fitted shares: dun 72, gray 2.8, bay 14, chestnut 7, black 4.2', () => {
    expectNear(families, dunNames, fitted.dun, familyTolerance);
    expectNear(families, grayNames(families), fitted.gray, familyTolerance);
    expectNear(families, [...bayNames, ...sealBrownNames], fitted.bayFamily, familyTolerance);
    expectNear(families, chestnutNames, fitted.chestnut, familyTolerance);
    expectNear(families, blackNames, fitted.black, familyTolerance);
  });

  it('names every modifier on the seal brown base: Seal Dun is its own coat, apart from Bay Dun', () => {
    expect(families.counts.has('Seal Dun')).toBe(true);
    expectNear(families, ['Seal Dun'], fitted.sealDun, familyTolerance);
    expectNear(families, ['Bay Dun'], fitted.bayDun, familyTolerance);
    expectNear(families, ['Red Dun'], fitted.redDun, familyTolerance);
    expectNear(families, ['Grulla'], fitted.grulla, familyTolerance);
    expectNear(families, sealBrownNames, fitted.sealBrown, familyTolerance);
    expectNear(families, bayNames, fitted.bay, familyTolerance);
    for (const name of ['Seal Brown Roan', 'Seal Buckskin', 'Seal Brown Dunskin']) {
      expect([name, families.counts.has(name)]).toEqual([name, false]);
    }
  });

  it('favors the bay-dun coats (Bay Dun and Seal Dun) over Red Dun and Grulla', () => {
    expect(shareOf(families, ['Bay Dun', 'Seal Dun'])).toBeGreaterThan(shareOf(families, ['Red Dun']) * 1.5);
    expect(shareOf(families, ['Bay Dun', 'Seal Dun'])).toBeGreaterThan(shareOf(families, ['Grulla']) * 2.5);
  });

  it('rolls each bay shade at its fitted share of the whole breed', () => {
    expectNear(bayShades, ['Standard Bay'], 5.69, shadeTolerance);
    expectNear(bayShades, ['Golden Bay'], 1.04, shadeTolerance);
    expectNear(bayShades, ['Blood Bay'], 1.39, shadeTolerance);
    expectNear(bayShades, ['Copper Bay'], 1.04, shadeTolerance);
    expectNear(bayShades, ['Mahogany Bay'], 1.86, shadeTolerance);
    expectNear(bayShades, ['Honey Bay'], 0.58, shadeTolerance);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(bayShades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 3.23, fading 0.97', () => {
    expectNear(otherShades, ['Nonfading Black'], 3.23, 0.1);
    expectNear(otherShades, ['Fading Black'], 0.97, 0.1);
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 1.47)', () => {
    expectNear(otherShades, ['Standard Chestnut'], 2.03, shadeTolerance);
    expectNear(otherShades, ['Red Chestnut'], 2.24, shadeTolerance);
    expectNear(otherShades, ['Light Chestnut'], 0.77, shadeTolerance);
    expectNear(otherShades, ['Golden Chestnut'], 0.49, shadeTolerance);
    expectNear(otherShades, ['Dark Chestnut', 'Liver Chestnut'], 1.47, shadeTolerance);
  });

  it('keeps every shade tolerance below the shift a 0.05 change of that shade weight would cause', () => {
    // Shift in percentage points = family share of the breed x 0.05 / sum of the family's weights.
    const weightSum = map => Object.values(map).reduce((sum, weight) => sum + weight, 0);
    const shift = (family, map) => (family * 0.05) / weightSum(map);
    expect(shadeTolerance).toBeLessThan(shift(fitted.chestnut, profile.shadeBias.Chestnut));
    expect(0.1).toBeLessThan(shift(fitted.black, profile.shadeBias.Black));
    expect(shadeTolerance).toBeLessThan(shift(fitted.bay, profile.shadeBias.Bay));
  });

  it('keeps the seed file to supported genes: dun and gray beyond base color, no cream or pattern', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
    expect(otherShades.counts.has('Chocolate Seal Brown') || bayShades.counts.has('Chocolate Seal Brown')).toBe(true);
  });

  describe('the six Seal Brown shades within the family (forced seal brown loci, their own seeded stream, tolerance 0.15 points)', () => {
    // Owner ruling Q-DESK-672: seven shades at 0.143 each, normalised by the namer to one in seven,
    // 14.29 percent of the Seal Brown family each. Hard-coded here, never read from the seed.
    const sealShadeTarget = 16.6667;
    const sealShadeSeed = 20261219;
    const sealShadeRolls = 400000;
    let sealStream;

    beforeAll(() => {
      // Black pigment (E/E or E/e), At/At, no gray, nd2/nd2 so no dun: every horse is a Seal Brown.
      // The real generator still draws what remains and the real namer still names the shade.
      const sealProfile = {
        ...profile,
        allowedAlleles: {
          ...profile.allowedAlleles,
          E_Extension: ['E/E', 'E/e'],
          A_Agouti: ['At/At'],
          G_Gray: ['g/g'],
          D_Dun: ['nd2/nd2'],
        },
      };
      sealStream = rollStream(sealProfile, sealShadeSeed, sealShadeRolls);
    }, 50000);

    it('rolls only Seal Brown coats in the forced stream, with no pattern or overlay flags', () => {
      expect([...sealStream.counts.keys()].filter(name => !sealBrownNames.includes(name))).toEqual([]);
      expect([...sealStream.flags]).toEqual([]);
    });

    it.each(sealBrownNames)('rolls %s at one in seven of the Seal Brown family', name => {
      expectNear(sealStream, [name], sealShadeTarget, shadeTolerance);
    });

    it('keeps the shade tolerance below the shift a 0.05 change of one Seal Brown weight would cause', () => {
      const weights = Object.values(profile.shadeBias['Seal Brown']);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const base = (weights[0] / total) * 100;
      const shifted = ((weights[0] + 0.05) / (total + 0.05)) * 100;
      expect(shadeTolerance).toBeLessThan(Math.abs(shifted - base));
    });
  });

  it('proves the test can fail: a seed without the dun gene rolls no dun coat', () => {
    const noDun = {
      ...profile,
      allowedAlleles: { ...profile.allowedAlleles, D_Dun: ['nd2/nd2'] },
      alleleWeights: { ...profile.alleleWeights, D_Dun: { 'nd2/nd2': 1 } },
    };
    const stream = rollStream(noDun, 20261218, 5000);
    expect(shareOf(stream, dunNames)).toBe(0);
    expect(Math.abs(shareOf(stream, dunNames) - fitted.dun) < familyTolerance).toBe(false);
  });
});
