/**
 * Spanish Sport Horse coat colors (Equoria-zcpk4). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 48%        Standard 23.52, Golden 4.32, Blood 5.76, Copper 4.32, Mahogany 7.68, Honey 2.4, Wild 0
 *   Chestnut 21%   Standard 6.09, Red 6.72, Light 2.31, Golden 1.47, Dark 3.15 + Liver 1.26
 *   Gray 18%       every gray coat together
 *   Black 9%       Nonfading 6.93, Fading 2.07
 *   Pinto 2%       tobiano (a pattern on top of any coat; tobiano horses are counted apart here)
 *   Palomino 1%    Classic 0.35, Golden 0.25, Light 0.15, Dark 0.12, Chocolate 0.08, Isabella 0.05
 *   Buckskin 1%    Classic 0.45, Golden 0.28, Buttermilk 0.17, Copper 0.10
 * Solved in order: tobiano (TO/to 0.02), gray (G/g 0.1837 of the rest), then the E and A loci and
 * cream (n/Cr 0.026) on the remaining 80 percent.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 20% of the A copies are At, so 9.67% of the bay family
 * and of buckskin rolls as a Seal Brown shade or Seal Buckskin, and the bay and buckskin shades keep
 * 90.33% (bayKept). The seal brown base carries modifiers: gray and tobiano sit on or hide it
 * (counted as gray and tobiano), and cream on At gives Seal Buckskin (counted with buckskin). The
 * breed has no roan or dun allele, so Seal Brown Roan and Seal Dun never roll.
 *
 * KNOWN COST (owner question Q-DESK-746): cream rolls independently of base colour, so palomino :
 * buckskin follows chestnut : bay and the bead's palomino 1 / buckskin 1 cannot both be hit; cream on
 * black also makes Smoky Black, which the bead does not list. The shipped least-squares fit gives
 * palomino 0.563, buckskin 1.283 and Smoky Black 0.234. Where the fit cannot reach a bead target the
 * rolled share is pinned here to that fitted constant (FITTED); the gap to the bead is stated only as
 * a constant-versus-constant check (BEAD vs FITTED).
 *
 * Every expected share is a hard-coded constant (never computed from the seed's weights). Each group
 * rolls on its own seeded stream, so a tolerance is a statement about the fit, not about luck:
 * families 200k rolls (family tolerance at most 0.3), bay shades, chestnut and black shades 400k
 * each (shade tolerance at most 0.15), and the rare cream coats 400k (tolerances smaller than the
 * shift a 0.05 change of the shade's own weight would cause).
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
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Spanish Sport Horse.txt');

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
const blackNames = ['Nonfading Black', 'Fading Black', 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const buckskinFamily = [...buckskinNames, 'Seal Buckskin'];

// Bead targets versus the shipped fit, constants only (percent of the whole breed).
const BEAD = { palomino: 1, buckskin: 1, smokyBlack: 0, nonfadingBlack: 6.93 };
// One copy keeps 25 of its 26 parts: 0.563, 1.283 and 0.234 become these.
const FITTED = { palomino: 0.5413, buckskin: 1.2337, smokyBlack: 0.225, nonfadingBlack: 6.75 };

// Seal brown share of the bay family and of buckskin (Q-DESK-672): 1 - bayKept.
const bayKept = 0.9033;

const flagNames = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'isRoan'];

// One seeded stream: roll n horses, count non-tobiano coats by name, count tobiano apart.
const rollStream = (profile, seed, n) => {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  const wrongCreamNames = new Set();
  let tobiano = 0;
  for (let i = 0; i < n; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.hasTobiano) {
      tobiano++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, wrongCreamNames, tobiano, n };
};

const sharePercent = (stream, names) =>
  (names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / stream.n) * 100;
const near = (stream, names, percent, tolerance) =>
  expect([names, Math.abs(sharePercent(stream, names) - percent) < tolerance]).toEqual([names, true]);
const grayNames = stream => [...stream.counts.keys()].filter(name => name.endsWith('Grey'));

describe('Spanish Sport Horse coat colors (Equoria-zcpk4)', () => {
  let profile;
  let families;
  let bayStream;
  let darkStream;
  let creamStream;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Spanish Sport Horse.txt'));
    families = rollStream(profile, 20261215, 200000);
    bayStream = rollStream(profile, 20261216, 400000);
    darkStream = rollStream(profile, 20261217, 400000);
    creamStream = rollStream(profile, 20261218, 400000);
  }, 120000);

  it('rolls only the named coats, the grays and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      'Wild Buckskin',
      // Two Creams: too rare to ask the stream for each name, so they may appear.
      'Cremello',
      'Perlino',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinFamily,
    ]);
    for (const stream of [families, bayStream, darkStream, creamStream]) {
      expect([...stream.counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    const streams = [families, bayStream, darkStream, creamStream];
    expect(streams.flatMap(stream => [...stream.wrongCreamNames])).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino']);
  });

  it('rolls tobiano at 2 and gray at 18 of the whole breed', () => {
    expect(Math.abs((families.tobiano / families.n) * 100 - 2) < 0.15).toBe(true);
    near(families, grayNames(families), 18, 0.3);
  });

  it('rolls bay 48 (seal brown inside it), chestnut 21 and black 9 at the bead targets', () => {
    near(families, [...bayNames, ...sealBrownNames], 48, 0.3);
    near(families, sealBrownNames, 48 * (1 - bayKept), 0.3);
    near(families, chestnutNames, 21, 0.3);
    near(families, blackNames, 9, 0.3);
  });

  it('rolls palomino, buckskin and Smoky Black at the fitted constants', () => {
    near(creamStream, palominoNames, FITTED.palomino, 0.05);
    near(creamStream, buckskinFamily, FITTED.buckskin, 0.08);
    near(creamStream, ['Smoky Black'], FITTED.smokyBlack, 0.04);
  });

  it('states the documented cost as constants: fitted palomino below the bead, buckskin above, Smoky Black unlisted', () => {
    expect(FITTED.palomino).toBeLessThan(BEAD.palomino);
    expect(FITTED.buckskin).toBeGreaterThan(BEAD.buckskin);
    expect(FITTED.smokyBlack).toBeGreaterThan(BEAD.smokyBlack);
    expect(FITTED.nonfadingBlack).toBeLessThan(BEAD.nonfadingBlack);
    expect(readFileSync(breedFile, 'utf8')).toContain('KNOWN COST (owner question queued)');
  });

  it('rolls each bay shade at its bead share times bayKept (Wild Bay 0)', () => {
    near(bayStream, ['Standard Bay'], 23.52 * bayKept, 0.15);
    near(bayStream, ['Golden Bay'], 4.32 * bayKept, 0.12);
    near(bayStream, ['Blood Bay'], 5.76 * bayKept, 0.15);
    near(bayStream, ['Copper Bay'], 4.32 * bayKept, 0.12);
    near(bayStream, ['Mahogany Bay'], 7.68 * bayKept, 0.15);
    near(bayStream, ['Honey Bay'], 2.4 * bayKept, 0.1);
  });

  it('rolls the six seal brown shades evenly (each about 0.66 of the whole breed)', () => {
    for (const name of sealBrownNames) {
      near(bayStream, [name], (48 * (1 - bayKept)) / 6, 0.1);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(bayStream.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at the bead targets (Dark and Liver together)', () => {
    near(darkStream, ['Standard Chestnut'], 6.09, 0.15);
    near(darkStream, ['Red Chestnut'], 6.72, 0.15);
    near(darkStream, ['Light Chestnut'], 2.31, 0.1);
    near(darkStream, ['Golden Chestnut'], 1.47, 0.1);
    near(darkStream, ['Dark Chestnut', 'Liver Chestnut'], 3.15 + 1.26, 0.15);
  });

  it('rolls the plain black shades at the fit: Smoky Black takes some of the 9', () => {
    near(darkStream, ['Nonfading Black'], FITTED.nonfadingBlack, 0.1);
    near(darkStream, ['Fading Black'], 2.02, 0.1);
  });

  it('rolls the palomino shades at the fit (bead 0.35, 0.25, 0.15, 0.12, 0.08, 0.05 of 1)', () => {
    near(creamStream, ['Classic Palomino'], 0.1894, 0.02);
    near(creamStream, ['Golden Palomino'], 0.1356, 0.02);
    near(creamStream, ['Light Palomino'], 0.0813, 0.015);
    near(creamStream, ['Dark Palomino'], 0.065, 0.015);
    near(creamStream, ['Chocolate Palomino'], 0.0433, 0.012);
    near(creamStream, ['Isabella Palomino'], 0.0271, 0.01);
  });

  it('rolls the buckskin shades at the fit (bead 0.45, 0.28, 0.17, 0.10 of 1), Seal Buckskin apart', () => {
    near(creamStream, ['Classic Buckskin'], 0.5014, 0.04);
    near(creamStream, ['Golden Buckskin'], 0.312, 0.03);
    near(creamStream, ['Buttermilk Buckskin'], 0.1894, 0.025);
    near(creamStream, ['Copper Buckskin'], 0.1114, 0.02);
    near(creamStream, ['Seal Buckskin'], 0.1193, 0.02);
  });

  it('keeps every shade tolerance below the shift a 0.05 change of its own weight would cause', () => {
    // shift = family share (percent of the whole breed) x 0.05 / total weight of the shade map.
    const total = map => Object.values(map).reduce((sum, weight) => sum + weight, 0);
    const checks = [
      // [shade map, family share, [tolerance of its smallest shade]]
      ['Palomino', FITTED.palomino, 0.01],
      ['Buckskin', FITTED.buckskin * bayKept, 0.02],
      ['Bay', 48 * bayKept, 0.1],
      ['Chestnut', 21, 0.1],
    ];
    for (const [family, familyShare, smallestTolerance] of checks) {
      const shift = (familyShare * 0.05) / total(profile.shadeBias[family]);
      expect([family, shift > smallestTolerance]).toEqual([family, true]);
    }
    // The black map: the fading weight 0.23 shifts the plain black share by 8.766 x 0.05 / 1.0.
    expect((8.766 * 0.05) / total(profile.shadeBias.Black) > 0.1).toBe(true);
  });

  it('keeps the seed file to base color, cream, gray and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });
});
