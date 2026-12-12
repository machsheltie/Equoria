/**
 * Camargue horse coat colors (Equoria-vrfd1). The bead's target, as a share of the whole
 * generated breed (game estimate, never an observation, never shown to players):
 *   Grey 100%   every horse carries the gray allele G (the studbook requires a grey adult)
 * Representation: G_Gray allows only G/g and G/G, so no starting horse is any other coat. The base
 * colour under the grey is its own locus and stays hidden: E_Extension allows only E/E and
 * A_Agouti only a/a (a black base, matching the bead's dark foals). KNOWN COST (owner question
 * queued): no bay, chestnut or seal brown base exists under the grey, and the breed has no At.
 * Grey hides every base coat, so a bay base could never be seen, and the shared seal brown guard
 * (every bay breed must roll a visible seal brown horse) cannot be met by an all-grey breed; the
 * breed is on the black-only list of sealBrownShades.test.mjs. No dun, cream, roan, pinto, white,
 * splash or leopard allele is allowed, so there is no modifier on a seal brown base to name and no
 * white coat to queue. Grey names and the grey progression are shared code and are not changed.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs (the grey genotype split has its own stream with more rolls).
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
const rolls = 100000;
const genotypeRolls = 300000;

// Documented default (seed header): G/G 0.70, G/g 0.30. Hard-coded, never read from the seed.
const homozygousShare = 70;
const genotypeTolerance = 0.15;

const rollColors = (profile, seed, count) => {
  const rng = seededRng(seed);
  const names = new Map();
  const genotypes = new Map();
  const flags = new Set();
  let grey = 0;
  for (let i = 0; i < count; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    genotypes.set(genotype.G_Gray, (genotypes.get(genotype.G_Gray) ?? 0) + 1);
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
    names.set(phenotype.colorName, (names.get(phenotype.colorName) ?? 0) + 1);
  }
  return { names, genotypes, flags, grey };
};

describe('Camargue horse coat colors (Equoria-vrfd1)', () => {
  let profile;
  let family;
  let genotype;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camargue horse.txt'));
    family = rollColors(profile, 20261214, rolls);
    genotype = rollColors(profile, 20261215, genotypeRolls);
  });

  it('rolls Grey for every horse: 100 percent, with a shared grey name each time', () => {
    expect(family.grey).toBe(rolls);
    expect(genotype.grey).toBe(genotypeRolls);
    expect([...family.names.keys()].filter(name => !greyColorNames.includes(name))).toEqual([]);
    expect([...genotype.names.keys()].filter(name => !greyColorNames.includes(name))).toEqual([]);
  });

  it('rolls no base coat, seal brown, modifier or pattern flag over the grey', () => {
    for (const name of family.names.keys()) {
      expect(name).not.toMatch(/Seal|Bay|Chestnut|Black|Roan|Dun|Grulla|Palomino|Buckskin|Cream/);
    }
    expect([...family.flags]).toEqual([]);
    expect([...genotype.flags]).toEqual([]);
  });

  it('splits the grey genotype G/G 70 / G/g 30 within 0.15 points on its own seeded stream', () => {
    const percent = key => ((genotype.genotypes.get(key) ?? 0) / genotypeRolls) * 100;
    expect([...genotype.genotypes.keys()].sort()).toEqual(['G/G', 'G/g']);
    expect(Math.abs(percent('G/G') - homozygousShare)).toBeLessThan(genotypeTolerance);
    expect(Math.abs(percent('G/g') - (100 - homozygousShare))).toBeLessThan(genotypeTolerance);
  });

  it('keeps the hidden base black and every other locus to one allowed pair', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['G/g', 'G/G']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (locus !== 'G_Gray') {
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
