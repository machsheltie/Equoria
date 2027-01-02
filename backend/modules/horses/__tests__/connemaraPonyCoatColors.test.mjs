/**
 * Connemara pony coat colors (Equoria-l3kbo). The bead's targets (game estimates: the societies
 * name gray as predominant and give no counts; never shown to players), as shares of the whole
 * generated breed, in exclusive categories that sum to 100:
 *   Gray 56%       every gray coat (age progressions are the engine's own)
 *   Bay 20%        Standard 9.8, Golden 1.8, Blood 2.4, Copper 1.8, Mahogany 3.2, Honey 1, Wild 0
 *   Black 8%       Nonfading 6.16, Fading 1.84
 *   Buckskin 10%   Classic 4.5, Golden 2.8, Buttermilk 1.7, Copper 1
 *   Chestnut 3%    Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45 + Liver 0.18
 *   Palomino 2%    Classic 0.7, Golden 0.5, Light 0.3, Dark 0.24, Chocolate 0.16, Isabella 0.1
 *   Roan 1%
 * The categories are classified in the order gray, roan, then the plain base coat; the seed file
 * solves its loci in the same order (gray G/g + G/G 0.56, roan Rn/rn 1 / 44 of the rest, then the
 * base mix). A roan horse can carry cream, which keeps it in the roan category. No dun allele is
 * used (the bead allows one only with breed-specific molecular evidence), so the traditional
 * "dun" coats are the buckskin family.
 *
 * KNOWN COST: cream (n/Cr 0.335) is independent of base colour, so palomino : buckskin is fixed
 * near chestnut : bay and one rate serves both (least-squares optimum: buckskin about 10.1,
 * palomino about 1.7, chestnut about 3.3, bay about 19.8). Cream also turns black into Smoky Black
 * (about 2.7), counted in the black family here, so plain black is about 5.2 of the family's 8 and
 * the bead's Nonfading 6.16 / Fading 1.84 cannot both be met: the shade weights 0.9075 / 0.0925
 * minimise the squared error. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together. Wild Bay has no shade weight (no sourced low
 * black-point evidence).
 *
 * Equoria-0jgk1 (Dot's color audit): the breed society programme names cremello, perlino and smoky
 * cream, so Cr/Cr is a starting genotype at the rare default per Q-DESK-752 (1 in 100 founders), carved
 * proportionally from n/n and n/Cr. Old contract: Cr/Cr was not a starting genotype. New contract:
 * Cr/Cr 1.0% of founders (checked on its own seeded stream), the double-cream coats listed in
 * doubleCreamNames roll at their measured shares, and the base-colour targets above carry the cost
 * of about 0.4 points moving to the double-cream coats (documented cost, test below).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Connemara pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.08% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8992;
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
const doubleCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream'];

describe('Connemara pony coat colors (Equoria-l3kbo)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Connemara pony.txt'));
    const rng = seededRng(20261211);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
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
      if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 56 and roan 1 of all horses', () => {
    // the sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck
    expect(Math.abs(category('gray') - 56)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 1)).toBeLessThan(0.1);
  });

  it('rolls bay, black (with Smoky Black), buckskin, chestnut and palomino at the targets', () => {
    nearTarget([...bayNames, ...sealBrownNames], 20, 0.3);
    nearTarget(sealBrownNames, 20 * (1 - bayKept), 0.3);
    nearTarget([...blackNames, 'Smoky Black'], 8, 0.3);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 10, 0.3);
    nearTarget(['Seal Buckskin'], 10 * (1 - bayKept), 0.3);
    // the documented cream cost keeps these two within 0.4 points of the bead target
    nearTarget(chestnutNames, 3, 0.4);
    // palomino now sits 0.4 below the bead's 2 (documented cost, checked in its own test below)
    nearTarget(['Smoky Black'], 2.7, 0.25);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 9.8 * bayKept, 0.3);
    nearTarget(['Golden Bay'], 1.8 * bayKept, 0.15);
    nearTarget(['Blood Bay'], 2.4 * bayKept, 0.15);
    nearTarget(['Copper Bay'], 1.8 * bayKept, 0.15);
    nearTarget(['Mahogany Bay'], 3.2 * bayKept, 0.2);
    nearTarget(['Honey Bay'], 1 * bayKept, 0.15);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each buckskin shade at its share of the whole breed', () => {
    nearTarget(['Classic Buckskin'], 4.5 * bayKept, 0.2);
    nearTarget(['Golden Buckskin'], 2.8 * bayKept, 0.2);
    nearTarget(['Buttermilk Buckskin'], 1.7 * bayKept, 0.15);
    nearTarget(['Copper Buckskin'], 1 * bayKept, 0.15);
  });

  it('rolls each chestnut shade near its share of the whole breed (Dark and Liver together 0.63)', () => {
    nearTarget(['Standard Chestnut'], 0.87, 0.2);
    nearTarget(['Red Chestnut'], 0.96, 0.2);
    nearTarget(['Light Chestnut'], 0.33, 0.15);
    nearTarget(['Golden Chestnut'], 0.21, 0.1);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 0.63, 0.15);
  });

  it('rolls each palomino shade near its share of the whole breed (about 0.85 of each, the cream cost)', () => {
    nearTarget(['Classic Palomino'], 0.7, 0.2);
    nearTarget(['Golden Palomino'], 0.5, 0.15);
    nearTarget(['Light Palomino'], 0.3, 0.12);
    nearTarget(['Dark Palomino'], 0.24, 0.1);
    nearTarget(['Chocolate Palomino'], 0.16, 0.1);
    nearTarget(['Isabella Palomino'], 0.1, 0.1);
  });

  it('rolls each double-cream coat at its measured share of the whole breed (rare default per Q-DESK-752)', () => {
    // Cr/Cr is 1 in 100 founders; gray hides about 56 of them, so about 0.43 of all horses show it
    nearTarget(['Cremello'], 0.045, 0.1);
    nearTarget(['Perlino'], 0.231, 0.1);
    nearTarget(['Seal Perlino'], 0.034, 0.1);
    nearTarget(['Smoky Cream'], 0.086, 0.1);
    nearTarget(doubleCreamNames, 0.396, 0.15);
  });

  it('documented cost: the double-cream coats take about 0.4 points from the base-colour targets (Q-DESK-752)', () => {
    // constants only: the base targets sum to 44 non-gray, non-roan points; double cream is the shortfall
    expect(Math.abs(share([...bayNames, ...sealBrownNames]) * 100 - 20)).toBeLessThan(0.3);
    expect(Math.abs(share(buckskinNames) * 100 + share(['Seal Buckskin']) * 100 - 10)).toBeLessThan(0.3);
    expect(share(doubleCreamNames) * 100).toBeGreaterThan(0.25);
  });

  it('documented cost: palomino rolls about 1.6 of the breed against the bead target of 2 (Q-DESK-752)', () => {
    // constants only: the n/Cr share fell 1% with the Cr/Cr carve and the seeded stream moved with it
    expect(Math.abs(share(palominoNames) * 100 - 1.596)).toBeLessThan(0.15);
    expect(share(palominoNames) * 100).toBeLessThan(2);
  });

  it('starts Cr/Cr at 1.0 of 100 founders on its own seeded stream', () => {
    const rng = seededRng(20261214);
    const tally = { 'n/n': 0, 'n/Cr': 0, 'Cr/Cr': 0 };
    for (let i = 0; i < rolls; i++) {
      tally[generateGenotype(profile, rng).Cr_Cream]++;
    }
    expect(Math.abs((tally['Cr/Cr'] / rolls) * 100 - 1.0)).toBeLessThan(0.15);
    expect(Math.abs((tally['n/Cr'] / rolls) * 100 - 33.165)).toBeLessThan(0.3);
    expect(Math.abs((tally['n/n'] / rolls) * 100 - 65.835)).toBeLessThan(0.3);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 4.7, fading about 0.5', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 4.7)).toBeLessThan(0.25);
    expect(Math.abs(share(['Fading Black']) * 100 - 0.5)).toBeLessThan(0.15);
    // the bead's Nonfading 6.16 / Fading 1.84 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(6.16);
    expect(share(['Fading Black']) * 100).toBeLessThan(1.84);
  });

  it('rolls only the named plain coats, never white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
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
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no dun, no lethal listed, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    // W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test).
    // Old contract: w/w only. New contract: W20/w on 1 in 200 founders; it only adds white to the markings.
    // Two copies (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one
    // copy only in a new horse. New contract: a fifth of the carriers have two; no more horses carry it.
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
