/**
 * Camargue horse coat colors (Equoria-vrfd1, corrected by Equoria-25cri). Targets, as a share of the
 * whole generated breed (game estimates, never observations, never shown to players):
 *   Grey 100%   every horse carries the gray allele G (the studbook requires a grey adult)
 * Representation: G_Gray allows only G/g and G/G, so no starting horse is any other coat. The base
 * colour under the grey is its own locus and stays hidden.
 *
 * Old contract (Equoria-vrfd1): E_Extension allowed only E/E, so the hidden base was 100 percent
 * black. New contract (Equoria-25cri, Q-DESK-682 B, one 5-point step toward the documented Chestnut
 * base of Rieder et al. 2001, p. 452): E/E 0.95 (Black base 95 percent) and e/e 0.05 (Chestnut base
 * 5 percent). No base family moves more than 5 points. Every starting horse is still Grey, so no adult
 * look changes. DOCUMENTED COST (owner question for the Bay base, not decided): the documented Bay
 * base is not added; it needs the A and At alleles, which would make the breed a bay breed, and the
 * seal brown rules (Q-DESK-672) cannot be met by an all-Grey breed. The breed keeps A_Agouti a/a and
 * stays on the no-At list of sealBrownShades.test.mjs, so no seal brown modifier can roll (there is no
 * Seal Brown Roan, Seal Dun, Seal Buckskin or Seal Brown Dunskin to name). No dun, cream, roan, pinto,
 * white, splash or leopard allele is allowed. The Grey 30/70 split is a game default (the audit leaves
 * it uncalibrated).
 *
 * The base shows only on a non-grey (g/g) horse, which breeding keeps possible, so the base streams
 * force G_Gray to g/g after the real generator rolls the rest. Drives the real generator and color
 * engine with the breed's real seed file profile and seeded RNGs. Constants are hard-coded.
 *
 * Coverage table (every family with a shadeBias entry; numbers measured by scratch script):
 *   family   founder share  stream                          rolls     tol (pts)  sd (pts)  margin
 *   Black    95.0           genotype-only stream, E/E share 1500000   0.15       0.0178     8.4 sd
 *   Grey G/G 70 / G/g 30    genotype-only stream            1500000   0.15       0.0374     4.0 sd
 *   Black    95.0           forced g/g, base family         100000    0.30       0.0689     4.3 sd
 *   Black shades standard 77 / faded 23 within the family:
 *                           forced g/g + E/E, shades        1400000   0.15       0.0356     4.2 sd
 *   Chestnut 5.0 (no shadeBias entry; the engine default is the one name Standard Chestnut)
 *                           forced g/g, base family         100000    0.30       0.0689     4.3 sd
 * Seeds are fixed (20261251, 20261252, 20261351, 20261451). Six seeds per stream were tried by scratch
 * script; worst deviations: G/G 0.056, E/E 0.043, base family 0.099 (shade 0.060) points.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Camargue horse.txt');
const colorRolls = 100000;
const genotypeRolls = 1500000;
const baseRolls = 100000;
const shadeRolls = 1400000;

// Documented default (seed header): G/G 0.70, G/g 0.30. Hard-coded, never read from the seed.
const homozygousShare = 70;
const genotypeTolerance = 0.15;
// Equoria-25cri one-step base: Black (E/E) 95, Chestnut (e/e) 5; Black shades standard 77 / faded 23.
const blackBaseShare = 95;
const chestnutBaseShare = 5;
const familyTolerance = 0.3;
const fadedShare = 23;
const shadeTolerance = 0.15;

const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

const rollColors = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const names = new Map();
  const flags = new Set();
  let grey = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    if (phenotype.isGrey) {
      grey++;
    }
    for (const flag of [
      'isRoan',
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
    count(names, phenotype.colorName);
  }
  return { names, flags, grey };
};

// Genotype-only stream (no color engine, so it is cheap): the grey split and the hidden base share.
const rollGenotypes = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const genotypes = new Map();
  const bases = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    count(genotypes, genotype.G_Gray);
    count(bases, genotype.E_Extension);
  }
  return { genotypes, bases };
};

// A non-grey (g/g) horse shows its hidden base. G_Gray is forced after the real generator rolls every
// other locus; E_Extension is forced to E/E for the Black shade stream.
const rollNonGrey = (profile, seed, rolls, forcedBase) => {
  const rng = seededRng(seed);
  const names = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    genotype.G_Gray = 'g/g';
    if (forcedBase) {
      genotype.E_Extension = forcedBase;
    }
    count(names, calculateBreedPhenotype(genotype, profile, rng).colorName);
  }
  return { names };
};

describe('Camargue horse coat colors (Equoria-vrfd1, Equoria-25cri)', () => {
  let profile;
  let family;
  let drawn;
  let nonGrey;
  let blackShades;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camargue horse.txt');
    expect(parsed.name).toBe('Camargue horse');
    ({ profile } = parsed);
    family = rollColors(profile, 20261251, colorRolls);
    drawn = rollGenotypes(profile, 20261252, genotypeRolls);
    nonGrey = rollNonGrey(profile, 20261351, baseRolls);
    blackShades = rollNonGrey(profile, 20261451, shadeRolls, 'E/E');
  }, 150000);

  it('rolls Grey for every horse: 100 percent, with a shared grey name each time', () => {
    expect(family.grey).toBe(colorRolls);
    expect([...family.names.keys()].filter(name => !greyColorNames.includes(name))).toEqual([]);
  });

  it('rolls no base coat, seal brown, modifier or pattern flag over the grey', () => {
    for (const name of family.names.keys()) {
      expect(name).not.toMatch(/Seal|Bay|Chestnut|Black|Roan|Dun|Grulla|Palomino|Buckskin|Cream/);
    }
    expect([...family.flags]).toEqual([]);
  });

  it('splits the grey genotype G/G 70 / G/g 30 within 0.15 points on its own seeded stream', () => {
    const percent = key => ((drawn.genotypes.get(key) ?? 0) / genotypeRolls) * 100;
    expect([...drawn.genotypes.keys()].sort()).toEqual(['G/G', 'G/g']);
    expect(Math.abs(percent('G/G') - homozygousShare)).toBeLessThan(genotypeTolerance);
    expect(Math.abs(percent('G/g') - (100 - homozygousShare))).toBeLessThan(genotypeTolerance);
  });

  it('rolls the hidden base 95 percent black (E/E) and 5 percent chestnut (e/e) within 0.15 points', () => {
    const percent = key => ((drawn.bases.get(key) ?? 0) / genotypeRolls) * 100;
    expect([...drawn.bases.keys()].sort()).toEqual(['E/E', 'e/e']);
    expect(Math.abs(percent('E/E') - blackBaseShare)).toBeLessThan(genotypeTolerance);
    expect(Math.abs(percent('e/e') - chestnutBaseShare)).toBeLessThan(genotypeTolerance);
  });

  it('shows the hidden base on a non-grey horse: Black family 95, Chestnut family 5 within 0.3 points', () => {
    let black = 0;
    let chestnut = 0;
    const other = [];
    for (const [name, n] of nonGrey.names) {
      if (name === 'Standard Chestnut') {
        chestnut += n;
      } else if (name === 'Nonfading Black' || name === 'Fading Black') {
        black += n;
      } else {
        other.push(name);
      }
    }
    expect(other).toEqual([]);
    expect(Math.abs((black / baseRolls) * 100 - blackBaseShare)).toBeLessThan(familyTolerance);
    expect(Math.abs((chestnut / baseRolls) * 100 - chestnutBaseShare)).toBeLessThan(familyTolerance);
    // Chestnut has no shade research: the engine default is the single name Standard Chestnut.
    expect([...nonGrey.names.keys()].filter(name => /Chestnut/.test(name))).toEqual(['Standard Chestnut']);
  });

  it('keeps the Black family shade split standard 77 / faded 23 within 0.15 points (unchanged by this step)', () => {
    const faded = ((blackShades.names.get('Fading Black') ?? 0) / shadeRolls) * 100;
    const standard = ((blackShades.names.get('Nonfading Black') ?? 0) / shadeRolls) * 100;
    expect([...blackShades.names.keys()].sort()).toEqual(['Fading Black', 'Nonfading Black']);
    expect(Math.abs(faded - fadedShare)).toBeLessThan(shadeTolerance);
    expect(Math.abs(standard - (100 - fadedShare))).toBeLessThan(shadeTolerance);
  });

  it('allows only the black and chestnut bases and one allowed pair at every other locus', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['G/g', 'G/G']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.95, 'e/e': 0.05 });
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'G_Gray' && locus !== 'E_Extension') {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias)).toEqual(['Black']);
  });
});

/**
 * White markings: the bead gives none, so the game default applies (seed header): face none 70 /
 * star 14 / strip 8 / blaze 3 / snip 5, a 15% chance of a marked leg, at most two legs.
 */
describe('Camargue horse white markings default (Equoria-vrfd1)', () => {
  it('uses the documented face and leg defaults', () => {
    const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camargue horse.txt');
    expect(profile.markingBias.face).toEqual({ none: 0.7, star: 0.14, strip: 0.08, blaze: 0.03, snip: 0.05 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.maxLegsMarked).toBe(2);
  });
});
