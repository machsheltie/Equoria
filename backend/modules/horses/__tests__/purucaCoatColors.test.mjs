/**
 * Puruca coat colors (Equoria-kmmu5). The bead's targets (founder estimates, game estimates; never
 * shown to players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Bay 32%        Standard 15.68, Golden 2.88, Blood 3.84, Copper 2.88, Mahogany 5.12, Honey 1.6, Wild 0
 *   Chestnut 29%   Standard 8.41, Red 9.28, Light 3.19, Golden 2.03, Dark 4.35 + Liver 1.74
 *   Black 17%      Nonfading 13.09, Fading 3.91
 *   Gray 11%       every gray coat (age progressions are the engine's own)
 *   Roan 5%
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 * The categories are classified in the order gray, roan, then the plain base coat; the seed file
 * solves its loci in the same order (gray G/g 0.11, roan Rn/rn 5 / 89 of the gray-free horses, then
 * the base mix over the other 84). The expected shares below are hard-coded from the bead's targets
 * and the cream fit, never computed from the seed file's weights.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 8.75 percent of the non-black, non-chestnut bases carry
 * seal brown (At/At and At/a), so the bay and buckskin shades keep 0.9125 of each target (bayKept) and
 * the seal brown coats take the rest. Seal Brown is counted inside the bay family, Seal Buckskin inside
 * the buckskin family and Seal Brown Roan inside the roan family; gray hides them.
 *
 * KNOWN COST (queued to the owner): cream (n/Cr 6 / 67) is independent of base colour, so palomino :
 * buckskin is fixed near chestnut : bay (29 : 32). The rate that keeps plain chestnut at 29 and bay at
 * 32 gives Palomino 2.8525 and Buckskin 3.1475 instead of 3 and 3 (each shade of those families scales
 * with its family: 0.951 and 1.049 of its bead share). Cream also turns black into Smoky Black (1.5224
 * of the black family's 17), a coat the bead does not list, counted in the black family here. Plain
 * black is then 15.4776 of the 17, so the bead's Nonfading 13.09 / Fading 3.91 cannot both be met;
 * the 0.77 / 0.23 split of plain black is tested instead.
 *
 * Phenotype rolls (shades) use their own seeded stream. Every shade tolerance is at most 0.15 and the
 * last tests prove each is smaller than the shift a 0.05 change in that shade's own weight would
 * cause, so a wrong weight cannot pass.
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
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Puruca.txt');
// 400,000 rolls keep the rare palomino and buckskin shades inside their tight tolerances; the fixed sample keeps every run identical
const rolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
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
// Seal brown takes 0.0875 of the non-black E_ genotypes (At/At 0.019 + At/a 0.04 of 0.6741): the bay
// and buckskin shades keep 0.9125 of their targets (hard-coded from the ruled split, Equoria-2raf5).
const bayKept = 0.9125;
// The cream fit, one Cream 0.0875 (hard-coded): palomino and buckskin family totals, and Smoky Black.
const palominoFit = 2.7871;
const buckskinFit = 3.0758;
const smokyBlack = 1.487;
const plainBlack = 15.4717;
// Seal brown roans: 5 percent roan times 0.0366 of the non-gray non-roan pool that is seal brown
const sealRoan = 0.183;
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Puruca coat colors (Equoria-kmmu5)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  const roanNames = new Map();
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Puruca.txt'));
    const rng = seededRng(20261214);
    const shadeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, shadeRng);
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
        bump(roanNames, name);
      } else {
        bump(counts, name);
      }
    }
  }, 120000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  // each shade check: names, expected percent of all horses, tolerance, shade map, key, family percent
  const shadesOf = (family, entries, familyPercent, scale, tolerance) =>
    entries.map(([names, target, key]) => ({
      names,
      percent: target * scale,
      tolerance,
      family,
      key,
      familyPercent,
    }));
  const bayShades = shadesOf(
    'Bay',
    [
      [['Standard Bay'], 15.68, 'standard'],
      [['Golden Bay'], 2.88, 'light'],
      [['Blood Bay'], 3.84, 'blood'],
      [['Copper Bay'], 2.88, 'copper'],
      [['Mahogany Bay'], 5.12, 'dark'],
      [['Honey Bay'], 1.6, 'honey'],
    ],
    32 * bayKept,
    bayKept,
    0.15,
  );
  const chestnutShades = shadesOf(
    'Chestnut',
    [
      [['Standard Chestnut'], 8.41, 'standard'],
      [['Red Chestnut'], 9.28, 'medium'],
      [['Light Chestnut'], 3.19, 'light'],
      [['Golden Chestnut'], 2.03, 'golden'],
      [['Dark Chestnut', 'Liver Chestnut'], 6.09, 'dark'],
    ],
    29,
    1,
    0.15,
  );
  const palominoShades = shadesOf(
    'Palomino',
    [
      [['Classic Palomino'], 1.05, 'standard'],
      [['Golden Palomino'], 0.75, 'golden'],
      [['Light Palomino'], 0.45, 'light'],
      [['Dark Palomino'], 0.36, 'dark'],
      [['Chocolate Palomino'], 0.24, 'chocolate'],
      [['Isabella Palomino'], 0.15, 'isabella'],
    ],
    palominoFit,
    palominoFit / 3,
    0.07,
  );
  const buckskinShades = shadesOf(
    'Buckskin',
    [
      [['Classic Buckskin'], 1.35, 'standard'],
      [['Golden Buckskin'], 0.84, 'golden'],
      [['Buttermilk Buckskin'], 0.51, 'cream'],
      [['Copper Buckskin'], 0.3, 'copper'],
    ],
    buckskinFit * bayKept,
    (buckskinFit / 3) * bayKept,
    0.07,
  );
  const sealShades = sealBrownNames.map((name, index) => ({
    names: [name],
    percent: (32 * (1 - bayKept)) / 6,
    tolerance: 0.1,
    family: 'Seal Brown',
    key: sealKeys[index],
    familyPercent: 32 * (1 - bayKept),
  }));
  const shadeChecks = [...bayShades, ...chestnutShades, ...palominoShades, ...buckskinShades, ...sealShades];

  it('rolls gray 11 and roan 5 of all horses', () => {
    expect(Math.abs(category('gray') - 11)).toBeLessThan(0.15);
    expect(Math.abs(category('roan') - 5)).toBeLessThan(0.15);
  });

  it('counts the roans on a seal brown base as Seal Brown Roan, inside the roan family', () => {
    expect(roanNames.get('Bay Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Red Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Blue Roan')).toBeGreaterThan(0);
    const sealRoanCount = roanNames.get('Seal Brown Roan');
    expect(sealRoanCount).toBeGreaterThan(0);
    expect(Math.abs((sealRoanCount / rolls) * 100 - sealRoan)).toBeLessThan(0.1);
  });

  it('rolls bay (with seal brown), chestnut, black (with Smoky Black), palomino and buckskin (with Seal Buckskin) at the targets', () => {
    nearTarget([...bayNames, ...sealBrownNames], 32, 0.2);
    nearTarget(sealBrownNames, 32 * (1 - bayKept), 0.15);
    nearTarget(chestnutNames, 29, 0.2);
    nearTarget([...blackNames, 'Smoky Black'], plainBlack + smokyBlack, 0.2);
    nearTarget(['Smoky Black'], smokyBlack, 0.15);
    // the documented cream cost: the bead asks 3 and 3. Chestnuts with Cream, one copy or two, are 2.85 (palomino alone
    // 2.79, held on the next line); buckskin is 3.08
    nearTarget([...palominoNames, 'Cremello'], 3, 0.2);
    nearTarget(palominoNames, palominoFit, 0.1);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 3, 0.2);
    nearTarget([...buckskinNames, 'Seal Buckskin'], buckskinFit, 0.1);
    nearTarget(['Seal Buckskin'], buckskinFit * (1 - bayKept), 0.1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of bayShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 6.09)', () => {
    for (const { names, percent, tolerance } of chestnutShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls each palomino shade at its share of the cream-fit family (0.929 of the bead share)', () => {
    for (const { names, percent, tolerance } of palominoShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls each buckskin shade at its share of the cream-fit family (1.025 of the bead share, seal brown kept apart)', () => {
    for (const { names, percent, tolerance } of buckskinShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls each seal brown shade at one sixth of the seal brown share', () => {
    for (const { names, percent, tolerance } of sealShades) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls the plain black shades 77 : 23 (the bead split 13.09 : 3.91), the rest being Smoky Black', () => {
    const nonfading = share(['Nonfading Black']);
    const fading = share(['Fading Black']);
    // 0.01 is smaller than the shift a 0.05 change of either black weight causes (checked below)
    expect(Math.abs(nonfading / (nonfading + fading) - 0.77)).toBeLessThan(0.01);
    expect(Math.abs((nonfading + fading) * 100 - plainBlack)).toBeLessThan(0.15);
    // the bead's Nonfading 13.09 / Fading 3.91 cannot both be met: Smoky Black takes 1.49 of the family
    expect(nonfading * 100).toBeLessThan(13.09);
    expect(fading * 100).toBeLessThan(3.91);
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance <= 0.15 && tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
    // the plain black split: 0.01 is smaller than the shift a 0.05 change of either weight causes
    const black = profile.shadeBias.Black;
    const total = black.standard + black.faded;
    for (const key of ['standard', 'faded']) {
      const shifts = [0.05, -0.05].map(delta => {
        const changed = black[key] + delta;
        return Math.abs(changed / (total + delta) - black[key] / total);
      });
      expect([key, Math.min(...shifts) > 0.01]).toEqual([key, true]);
    }
  });

  it('rolls only the named coats, never white, brindle, pinto, dun or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no dun, no pinto, no lethal listed, only the supported pairs start', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.9104, 'n/Cr': 0.0875, 'Cr/Cr': 0.0021 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    nearTarget(twoCreamNames, 0.1764, 0.03);
  });
});
