/**
 * Pónei da Terceira coat colors (Equoria-uzsr7). The bead's targets (game estimates: DGAV allows
 * every colour and gives no counts; never shown to players), as shares of the whole generated breed,
 * in exclusive categories that sum to 100:
 *   Bay 34%        Standard 16.66, Golden 3.06, Blood 4.08, Copper 3.06, Mahogany 5.44, Honey 1.7, Wild 0
 *   Chestnut 26%   Standard 7.54, Red 8.32, Light 2.86, Golden 1.82, Dark 3.9 + Liver 1.56
 *   Black 17%      Nonfading 13.09, Fading 3.91
 *   Gray 15%       every gray coat (age progressions are the engine's own)
 *   Roan 5%
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 * The categories are classified in the order gray, roan, then the plain base coat; the seed file
 * solves its loci in the same order (gray G/g + G/G 0.15, roan Rn/rn 5 / 85 of the rest, then the
 * base mix over the other 80). A roan horse can carry cream or seal brown and keeps the roan category
 * (Seal Brown Roan is counted in Roan, never in Bay or Seal Brown).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): a fixed share of the researched bay now rolls as
 * seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept 0.8892, the
 * At share of the seed's A copies). Seal Buckskin (cream on At) is counted with Buckskin.
 *
 * KNOWN COST: cream (n/Cr 0.051) is independent of base colour, so palomino : buckskin is fixed near
 * chestnut : bay and one rate serves both. The bead lists no Palomino, so the least-squares optimum
 * over bay, chestnut, black, buckskin and an unlisted Palomino (target 0) gives Buckskin about 1.8
 * against 3 and Palomino about 1.45 (owner question Q-DESK-725 is queued). Cream also turns black into Smoky
 * Black (about 0.85), counted in the black family, so plain black is about 16.0 of the family's 17 and
 * the bead's Nonfading 13.09 / Fading 3.91 cannot both be met: the shade weights 0.7851 / 0.2149
 * minimise the squared error. The buckskin shade expectations are the bead's shares scaled by the
 * fitted-to-bead family ratio (0.61); the palomino and roan shade maps are documented defaults (the
 * bead gives none). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Shade tolerances are at most 0.15 points, so the sample is 300,000 rolls. Expected shares below are hard-coded from the bead and the documented fit, never computed from the
 * seed. Genotypes and phenotype shades roll on their own seeded streams.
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
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1311; it authorizes changing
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
const fileName = 'Pónei da Terceira.txt';
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', fileName);
const rolls = 300000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// the At share of the researched bay (Equoria-uzsr7: A/A 0.2424 + A/a 0.24 + A/At 0.1212 stay bay)
const bayKept = 0.8892;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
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
// fitted buckskin family over the bead's 3 (documented cost): 80 percent plain x 0.05 one Cream x 0.448 bay
const buckskinRatio = 0.5973;

// every shade check: names, expected share of ALL horses (percent), tolerance, and the family's share
// (the tolerance must stay under the shift a 0.05 change of that shade's own weight causes)
const shadeChecks = [
  [['Standard Bay'], 16.66 * bayKept * plainBayKept, 0.15, 34],
  [['Golden Bay'], 3.06 * bayKept * plainBayKept, 0.15, 34],
  [['Blood Bay'], 4.08 * bayKept * plainBayKept, 0.15, 34],
  [['Copper Bay'], 3.06 * bayKept * plainBayKept, 0.15, 34],
  [['Mahogany Bay'], 5.44 * bayKept * plainBayKept, 0.15, 34],
  [['Honey Bay'], 1.7 * bayKept * plainBayKept, 0.15, 34],
  [['Standard Chestnut'], 7.54, 0.15, 26],
  [['Red Chestnut'], 8.32, 0.15, 26],
  [['Light Chestnut'], 2.86, 0.15, 26],
  [['Golden Chestnut'], 1.82, 0.15, 26],
  [['Dark Chestnut', 'Liver Chestnut'], 5.46, 0.15, 26],
  [['Nonfading Black'], 12.6, 0.15, 16],
  [['Fading Black'], 3.44, 0.15, 16],
  [['Classic Buckskin'], 1.35 * bayKept * buckskinRatio, 0.06, 1.79],
  [['Golden Buckskin'], 0.84 * bayKept * buckskinRatio, 0.06, 1.79],
  [['Buttermilk Buckskin'], 0.51 * bayKept * buckskinRatio, 0.06, 1.79],
  [['Copper Buckskin'], 0.3 * bayKept * buckskinRatio, 0.06, 1.79],
  [['Classic Palomino'], 1.36 * 0.35, 0.06, 1.36],
  [['Golden Palomino'], 1.36 * 0.25, 0.06, 1.36],
  [['Light Palomino'], 1.36 * 0.15, 0.06, 1.36],
  [['Dark Palomino'], 1.36 * 0.12, 0.06, 1.36],
  [['Chocolate Palomino'], 1.36 * 0.08, 0.06, 1.36],
  [['Isabella Palomino'], 1.36 * 0.05, 0.06, 1.36],
];

describe('Pónei da Terceira coat colors (Equoria-uzsr7)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  let sealBrownRoan = 0;
  const flags = new Set();
  const wrongCreamNames = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), fileName));
    const genotypeRng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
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
      const name = phenotype.colorName;
      noteWrongCreamName(wrongCreamNames, genotype, name);
      if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
        if (name.includes('Seal')) {
          sealBrownRoan++;
        }
      } else {
        bump(counts, name);
      }
    }
  }, 60000); // 300,000 rolls measure about 13 s

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 15 and roan 5 of all horses', () => {
    // the sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck
    expect(Math.abs(category('gray') - 15)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 5)).toBeLessThan(0.15);
  });

  it('counts seal brown roan inside Roan, not in Bay or Seal Brown', () => {
    // 5% roan x 11% of the base at At/At or At/a: a small but real share, named Seal Brown Roan
    expect(sealBrownRoan).toBeGreaterThan(0);
    expect([...counts.keys()].filter(name => name.includes('Roan'))).toEqual([]);
  });

  it('rolls bay (with seal brown), chestnut, black (with Smoky Black) at the targets', () => {
    nearTarget([...bayNames, ...sealBrownNames], 34, 0.3);
    nearTarget(sealBrownNames, 34 * (1 - bayKept), 0.3);
    nearTarget(chestnutNames, 26, 0.3);
    nearTarget([...blackNames, 'Smoky Black'], 17, 0.3);
  });

  it('rolls buckskin and the unlisted palomino at the documented cream cost', () => {
    // bead: Buckskin 3, no Palomino; one cream rate (n/Cr 0.05) serves both
    nearTarget([...buckskinNames, 'Seal Buckskin'], 1.792, 0.15);
    expect(share([...buckskinNames, 'Seal Buckskin']) * 100).toBeLessThan(3);
    nearTarget(['Seal Buckskin'], 1.792 * (1 - bayKept), 0.1);
    nearTarget(palominoNames, 1.36, 0.15);
    nearTarget(['Smoky Black'], 0.848, 0.1);
  });

  it('rolls each shade at its share of the whole breed, each tolerance under a 0.05 weight shift', () => {
    for (const [names, expected, tolerance, familyShare] of shadeChecks) {
      expect([names, tolerance < familyShare * 0.05, tolerance <= 0.15]).toEqual([names, true, true]);
      nearTarget(names, expected, tolerance);
    }
  });

  it('rolls the black shades at the least-squares fit, below the bead split that Smoky Black prevents', () => {
    expect(share(['Nonfading Black']) * 100).toBeLessThan(13.09);
    expect(share(['Fading Black']) * 100).toBeLessThan(3.91);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Perlino',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Perlino',
    ]);
  });

  it('rolls only the named plain coats, never white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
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
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no dun, no white, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
