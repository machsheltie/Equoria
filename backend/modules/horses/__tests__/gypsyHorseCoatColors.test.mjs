/**
 * Gypsy horse coat colors (Equoria-vzd96). The bead's targets (game estimates, never observations,
 * never shown to players), as shares of the whole generated breed, in eight exclusive categories
 * that sum to 100:
 *   Tobiano 50%    a pattern over any coat; tobiano horses are counted apart here
 *   Sabino 5%      a pattern over any coat, counted apart after tobiano
 *   Grey 3%        every gray coat that is not pinto
 *   Black 18%      Nonfading 13.86, Fading 4.14
 *   Bay 11%        Standard 5.39, Golden 0.99, Blood 1.32, Copper 0.99, Mahogany 1.76, Honey 0.55, Wild 0
 *   Chestnut 7%    Standard 2.03, Red 2.24, Light 0.77, Golden 0.49, Dark 1.05 + Liver 0.42
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.30
 * Classified in the order tobiano, sabino, gray, then the plain base coat; the seed file solves its
 * loci in the same order (TO/to 0.5, SB1/n 0.1 of the rest, G/g 0.0667 of the rest), leaving 42 per
 * cent of the breed to the E, A and cream loci. Breeding keeps any non-lethal genotype whose alleles
 * both belong to the breed, so this test covers starting horses only.
 *
 * KNOWN COST (queued as an owner question): cream rolls independently of base colour, so palomino :
 * buckskin follows chestnut : bay and the bead's palomino 3 / buckskin 3 cannot both be hit. The
 * least-squares fit (e/e 0.229, a/a 0.5559, n/Cr 0.244) gives palomino 2.35, buckskin 3.51,
 * chestnut 7.27 and bay 10.87, and cream on black makes Smoky Black (4.39, counted in the black
 * family of 18), so plain Nonfading and Fading Black total 13.61. The expected values below are
 * those fit values, written out as constants from the bead's targets (never computed from the
 * seed's weights).
 *
 * Seal brown (Q-DESK-672): 12% of the bay family is At/At or At/a, so the bay coats keep 0.88
 * (bayKept) and the seal brown coats are counted inside Bay 11. The only modifier on the seal brown
 * base is cream (Seal Buckskin, counted with the buckskin family); no roan, dun, silver, champagne
 * or leopard allele is allowed, so Seal Brown Roan and Seal Dun cannot occur.
 *
 * The genotype and the phenotype rolls each have their own seeded stream, 400,000 rolls, so the
 * small shares settle inside their tolerances.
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
 * Snowdrop (Equoria-hu3w2, owner ruling Q-DESK-1089 B, 2026-12-23: "add snowdrop too", within q322; it authorises changing
 * this test). Old contract: no Snowdrop gene, name or shade table. New contract: 1 horse in 200 starts with two copies and
 * shows a Snowdrop name; no horse starts with one hidden copy. Those horses leave the plain families, so each plain share
 * is 0.995 of itself. Percent of all horses, old -> new: bay with seal brown 10.87 -> 10.816, black 18 -> 17.91, Smoky Black
 * 4.39 -> 4.368, chestnut 7.27 -> 7.234, palomino 2.35 -> 2.338, buckskin 3.51 -> 3.492, plain Snowdrop 0 -> 0.21. Tobiano,
 * sabino and gray do not move. No tolerance changed.
 *
 * Splash White 1 (Equoria-bbxnj, Q-DESK-969 A, 2026-12-29; authorises changing this test). Old contract: no horse has splash.
 * New contract: SW1/n on 1 in 200 founders. One copy leaves the coat its own color name, so no share above moves.
 *
 * Two Creams, two splash genes and two copies of W20 (Equoria-dklvd.1; owner ruling 2026-12-30,
 * chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: one copy only in a new horse, so Cremello,
 * the Perlinos and Smoky Cream came only in foals. New contract: n/Cr 0.227 and Cr/Cr 0.017 (one copy was 0.244), and a fifth
 * of the splash and W20 carriers have two. Coats without Cream keep their shares. Percent of all horses, old -> new: palomino
 * 2.338 -> 2.172, buckskin 3.492 -> 3.248, Smoky Black 4.368 -> 4.066; Cremello 0.163, the Perlinos 0.243, Smoky Cream 0.304.
 * Each cream family together with its two-Cream coats is as large as before and keeps its tolerance. The new shares are
 * 41.789 (neither tobiano, sabino, gray nor Snowdrop) times the gene weights. The deviations below were measured before.
 *
 * Coverage, measured with the new gene (400,000 rolls; one more random draw per horse moved the genotype stream).
 * Share, tolerance and tolerance in sampling deviations; then the miss on this seed and the worst of five other seeds:
 *   tobiano 50          0.25   3.2   0.0315  0.1653     bay with seal 10.816   0.2    4.1   0.0333  0.0750
 *   sabino 5            0.15   4.4   0.0408  0.0365     seal brown 1.298       0.1    5.6   0.0258  0.0254
 *   gray 3              0.15   5.6   0.0150  0.0608     black 17.91            0.2    3.3   0.0503  0.0892
 *   both Snowdrop 0.5   0.045  4.0   0.0070  0.0185     Smoky Black 4.368      0.15   4.6   0.0005  0.0192
 *   plain Snowdrop 0.21 0.03   4.1   0.0008  0.0115     chestnut 7.234         0.2    4.9   0.0473  0.0512
 *   palomino 2.338      0.15   6.3   0.0480  0.0615     buckskin 3.492         0.15   5.2   0.0350  0.0450
 *   Seal Buckskin 0.419 0.1    9.8   0.0050  0.0117
 * Shades: at least 3.8 deviations each, except Nonfading Black (0.14, 2.9); worst miss on this seed 0.0716 points
 * (Nonfading Black), on the others 0.0646 (Standard Bay). None failed on any seed. All ten Snowdrop shade tables: 10,000
 * evenly spaced rolls each, exact.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, sampledWithin } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedDir = join(here, '..', '..', '..', 'data', 'breeds');
const breedFile = join(breedDir, 'Gypsy horse.txt');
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
const bayKept = 0.88;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const snowdropNames = [
  'Snowdrop Chestnut',
  'Snowdrop Bay',
  'Snowdrop Wild Bay',
  'Snowdrop Seal',
  'Snowdrop Black',
  'Snowdrop Palomino',
  'Snowdrop Buckskin',
  'Snowdrop Wild Buckskin',
  'Snowdrop Seal Buckskin',
  'Snowdrop Smoky Black',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Fit values (percent of the whole breed, Equoria-vzd96): the plain coats of each family and the
// shade key each shade name rolls from.
// Fitted family shares of the whole breed (percent), the numbers the cost check below compares with the bead.
// Since Equoria-hu3w2 each is 0.995 of the fit: 1 horse in 200 is a Snowdrop. Since Equoria-dklvd.1 each cream family holds
// its two-Cream coats as well: palomino the Cremello, buckskin the Perlinos, black the Smoky Cream.
const fitted = { bay: 10.816, black: 17.91, chestnut: 7.234, palomino: 2.338, buckskin: 3.492 };
const smokyBlack = 4.066;
const twoCreamCoats = { cremello: 0.163, perlino: 0.243, smokyCream: 0.304 };
const palominoPlain = 2.172;
const buckskinWithSeal = 3.248;
const perlinoNames = ['Perlino', 'Seal Perlino', 'Wild Perlino'];
const bayPlain = fitted.bay * bayKept;
const buckskinPlain = buckskinWithSeal * bayKept;
const blackPlain = fitted.black - smokyBlack - twoCreamCoats.smokyCream;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: bayPlain * 0.49,
    family: 'Bay',
    key: 'standard',
    familyPercent: bayPlain,
    tolerance: 0.15,
  },
  {
    names: ['Golden Bay'],
    percent: bayPlain * 0.09,
    family: 'Bay',
    key: 'light',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Blood Bay'],
    percent: bayPlain * 0.12,
    family: 'Bay',
    key: 'blood',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Copper Bay'],
    percent: bayPlain * 0.09,
    family: 'Bay',
    key: 'copper',
    familyPercent: bayPlain,
    tolerance: 0.1,
  },
  {
    names: ['Mahogany Bay'],
    percent: bayPlain * 0.16,
    family: 'Bay',
    key: 'dark',
    familyPercent: bayPlain,
    tolerance: 0.12,
  },
  {
    names: ['Honey Bay'],
    percent: bayPlain * 0.05,
    family: 'Bay',
    key: 'honey',
    familyPercent: bayPlain,
    tolerance: 0.08,
  },
  {
    names: ['Standard Chestnut'],
    percent: fitted.chestnut * 0.29,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: fitted.chestnut,
    tolerance: 0.12,
  },
  {
    names: ['Red Chestnut'],
    percent: fitted.chestnut * 0.32,
    family: 'Chestnut',
    key: 'medium',
    familyPercent: fitted.chestnut,
    tolerance: 0.12,
  },
  {
    names: ['Light Chestnut'],
    percent: fitted.chestnut * 0.11,
    family: 'Chestnut',
    key: 'light',
    familyPercent: fitted.chestnut,
    tolerance: 0.1,
  },
  {
    names: ['Golden Chestnut'],
    percent: fitted.chestnut * 0.07,
    family: 'Chestnut',
    key: 'golden',
    familyPercent: fitted.chestnut,
    tolerance: 0.08,
  },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: fitted.chestnut * 0.21,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: fitted.chestnut,
    tolerance: 0.12,
  },
  {
    names: ['Nonfading Black'],
    percent: blackPlain * 0.77,
    family: 'Black',
    key: 'standard',
    familyPercent: blackPlain,
    tolerance: 0.14,
  },
  {
    names: ['Fading Black'],
    percent: blackPlain * 0.23,
    family: 'Black',
    key: 'faded',
    familyPercent: blackPlain,
    tolerance: 0.12,
  },
  {
    names: ['Classic Palomino'],
    percent: palominoPlain * 0.35,
    family: 'Palomino',
    key: 'standard',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Golden Palomino'],
    percent: palominoPlain * 0.25,
    family: 'Palomino',
    key: 'golden',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Light Palomino'],
    percent: palominoPlain * 0.15,
    family: 'Palomino',
    key: 'light',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Dark Palomino'],
    percent: palominoPlain * 0.12,
    family: 'Palomino',
    key: 'dark',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Chocolate Palomino'],
    percent: palominoPlain * 0.08,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Isabella Palomino'],
    percent: palominoPlain * 0.05,
    family: 'Palomino',
    key: 'isabella',
    familyPercent: palominoPlain,
    tolerance: 0.06,
  },
  {
    names: ['Classic Buckskin'],
    percent: buckskinPlain * 0.45,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: buckskinPlain,
    tolerance: 0.07,
  },
  {
    names: ['Golden Buckskin'],
    percent: buckskinPlain * 0.28,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: buckskinPlain,
    tolerance: 0.09,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: buckskinPlain * 0.17,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: buckskinPlain,
    tolerance: 0.1,
  },
  {
    names: ['Copper Buckskin'],
    percent: buckskinPlain * 0.1,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: buckskinPlain,
    tolerance: 0.08,
  },
];

describe('Gypsy horse coat colors (Equoria-vzd96)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // tobiano, sabino, gray
  const flags = new Set();
  const snowdropPairs = new Map();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Gypsy horse.txt'));
    const genotypeRng = seededRng(20261214);
    const phenotypeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      bump(snowdropPairs, genotype.Sdp_Snowdrop);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSplash', 'isBrindle', 'isRoan']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        bump(categories, 'tobiano');
      } else if (phenotype.hasSabino) {
        bump(categories, 'sabino');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else {
        bump(counts, phenotype.colorName);
      }
    }
  }, 90000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls tobiano 50, sabino 5 and gray 3 of the whole breed', () => {
    expect(Math.abs(category('tobiano') - 50)).toBeLessThan(0.25);
    expect(Math.abs(category('sabino') - 5)).toBeLessThan(0.15);
    expect(Math.abs(category('gray') - 3)).toBeLessThan(0.15);
  });

  it('rolls only the named plain coats, with rare splash and no white, leopard, roan, frame or brindle', () => {
    const known = new Set([
      'Wild Buckskin',
      'Cremello',
      ...perlinoNames,
      'Smoky Cream',
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...plainBlackNames,
      'Smoky Black',
      ...palominoNames,
      ...buckskinNames,
      ...snowdropNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual(['hasSplash']);
    expect(offList).toBe(0);
  });

  it('starts 1 horse in 200 with both Snowdrop copies and none with a single hidden copy', () => {
    expect([...snowdropPairs.keys()].sort()).toEqual(['n/n', 'sdp/sdp']);
    expect(Math.abs((snowdropPairs.get('sdp/sdp') / rolls) * 100 - 0.5)).toBeLessThan(0.045);
    // 42.0 of every 100 horses are not tobiano, sabino or gray.
    near(snowdropNames, 0.21, 0.03);
  });

  it.each([
    ['Snowdrop Chestnut', { E_Extension: 'e/e' }],
    ['Snowdrop Bay', { A_Agouti: 'A/a' }],
    ['Snowdrop Wild Bay', { A_Agouti: 'A+/a' }],
    ['Snowdrop Seal', { A_Agouti: 'At/a' }],
    ['Snowdrop Black', { A_Agouti: 'a/a' }],
    ['Snowdrop Palomino', { E_Extension: 'e/e', Cr_Cream: 'n/Cr' }],
    ['Snowdrop Buckskin', { A_Agouti: 'A/a', Cr_Cream: 'n/Cr' }],
    ['Snowdrop Wild Buckskin', { A_Agouti: 'A+/a', Cr_Cream: 'n/Cr' }],
    ['Snowdrop Seal Buckskin', { A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }],
    ['Snowdrop Smoky Black', { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }],
  ])('rolls %s light, standard and dark at 30, 40 and 30 in 100, and hides one copy', (color, loci) => {
    const genes = { ...loci, Sdp_Snowdrop: 'sdp/sdp' };
    const genotype = { ...genericDefaults, ...genes };
    const steps = 10000;
    const met = {};
    for (let i = 0; i < steps; i++) {
      const { colorName, shade: word } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
      expect(colorName).toBe(color);
      met[word] = (met[word] ?? 0) + 1;
    }
    expect(met).toEqual({ light: 3000, standard: 4000, dark: 3000 });
    expect(calculatePhenotype({ ...genotype, Sdp_Snowdrop: 'sdp/n' }).colorName).not.toContain('Snowdrop');
  });

  it('two hidden carriers can have a Snowdrop foal; a Snowdrop and a plain Gypsy cannot', () => {
    const horse = pair => ({ ...genericDefaults, Sdp_Snowdrop: pair });
    const rng = seededRng(20262302);
    const foalsOf = (sire, dam) => {
      const pairs = new Set();
      for (let i = 0; i < 200; i++) {
        const foal = inheritColorGenotype(horse(sire), horse(dam), profile, rng);
        pairs.add(foal.Sdp_Snowdrop);
        expect(calculatePhenotype(foal).colorName.includes('Snowdrop')).toBe(foal.Sdp_Snowdrop === 'sdp/sdp');
      }
      return [...pairs].sort();
    };
    expect(foalsOf('sdp/n', 'sdp/n')).toEqual(['n/n', 'sdp/n', 'sdp/sdp']);
    expect(foalsOf('sdp/sdp', 'n/n')).toEqual(['sdp/n']);
  });

  it('is the only breed that can roll Snowdrop, and the provenance rule names it (q322)', () => {
    const carriers = readdirSync(breedDir)
      .map(file => parseBreedSourceFile(readFileSync(join(breedDir, file), 'utf8'), file))
      .filter(({ profile: breed }) =>
        [...(breed.allowedAlleles?.Sdp_Snowdrop ?? []), ...Object.keys(breed.alleleWeights?.Sdp_Snowdrop ?? {})].some(
          pair => pair.split('/').includes('sdp'),
        ),
      )
      .map(({ name }) => name);
    expect(carriers).toEqual(['Gypsy horse']);
    expect(evaluateBreedProvenance('SLC45A2_Sno', carriers[0]).eligible).toBe(true);
  });

  it('rolls bay 11 and black 18 at the targets, chestnut and the cream coats at the fit', () => {
    near([...bayNames, ...sealBrownNames], fitted.bay, 0.2);
    near(sealBrownNames, fitted.bay * (1 - bayKept), 0.1);
    near([...plainBlackNames, 'Smoky Black', 'Smoky Cream'], fitted.black, 0.2);
    near(chestnutNames, fitted.chestnut, 0.2);
    near([...palominoNames, 'Cremello'], fitted.palomino, 0.15);
    near(palominoNames, palominoPlain, 0.15);
    near([...buckskinNames, 'Seal Buckskin', ...perlinoNames], fitted.buckskin, 0.15);
    near([...buckskinNames, 'Seal Buckskin'], buckskinWithSeal, 0.15);
    near(['Seal Buckskin'], buckskinWithSeal * (1 - bayKept), 0.1);
    near(['Smoky Black'], smokyBlack, 0.15);
  });

  it('sells the five two-Cream coats, each family at its share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino']);
    near(['Cremello'], twoCreamCoats.cremello, sampledWithin(twoCreamCoats.cremello, rolls));
    near(perlinoNames, twoCreamCoats.perlino, sampledWithin(twoCreamCoats.perlino, rolls));
    near(['Smoky Cream'], twoCreamCoats.smokyCream, sampledWithin(twoCreamCoats.smokyCream, rolls));
  });

  // The documented cost (owner question Q-DESK-729, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 11, fitted.bay, -0.184],
    ['black with Smoky Black and Smoky Cream', 18, fitted.black, -0.09],
    ['chestnut', 7, fitted.chestnut, 0.234],
    ['palomino with Cremello', 3, fitted.palomino, -0.662],
    ['buckskin with Seal Buckskin and the Perlinos', 3, fitted.buckskin, 0.492],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-729): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls each shade at its share of the whole breed (Dark and Liver Chestnut together)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      near(names, percent, tolerance);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      near([name], (fitted.bay * (1 - bayKept)) / 6, 0.06);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent, tolerance } of shadeChecks) {
      expect([names, tolerance <= 0.15]).toEqual([names, true]);
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream, gray, tobiano, sabino, Snowdrop, W20 and SW1: every other locus has one allowed pair', () => {
    // W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test).
    // Old contract: w/w only. New contract: W20/w on 1 in 200 founders; it only adds white to the markings.
    // Two copies of W20, Cream and splash (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one
    // copy only in a new horse. New contract: a fifth of the W20 and splash carriers and about 7 in 100 Cream carriers have two;
    // no more horses carry any of them.
    const open = [
      'E_Extension',
      'A_Agouti',
      'Cr_Cream',
      'G_Gray',
      'TO_Tobiano',
      'SB1_Sabino1',
      'Sdp_Snowdrop',
      'SW_SplashWhite',
      'W_DominantWhite',
    ];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.756, 'n/Cr': 0.227, 'Cr/Cr': 0.017 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.Sdp_Snowdrop).toEqual(['n/n', 'sdp/n', 'sdp/sdp']);
    expect(profile.alleleWeights.Sdp_Snowdrop).toEqual({ 'n/n': 0.995, 'sdp/sdp': 0.005 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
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
      'Snowdrop Bay',
      'Snowdrop Black',
      'Snowdrop Buckskin',
      'Snowdrop Chestnut',
      'Snowdrop Palomino',
      'Snowdrop Seal',
      'Snowdrop Seal Buckskin',
      'Snowdrop Smoky Black',
      'Snowdrop Wild Bay',
      'Snowdrop Wild Buckskin',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });
});
