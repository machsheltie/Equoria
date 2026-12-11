/**
 * Andalusian (Pure Spanish Horse) color corrections (Equoria-bdfp3), from Dot's color audit.
 * Old contract: gray 70 per cent (g/g 0.30, G/g 0.45, G/G 0.25), any white on the face 55 per cent
 * (none 0.45), no double cream. New contract (owner-requested audit; targets are game estimates, never
 * shown to players):
 *   - Gray 48 per cent (g/g 0.52, G/g 0.31, G/G 0.17): the PRE birth tally, about 108,500 gray of
 *     224,213 horses born 2000-2016.
 *   - Any white on the face 34 per cent (none 0.66; star, strip, blaze and snip keep their old
 *     proportions to one another): 42,080 PRE examined before greying hid marks.
 *   - Rare double cream, Cr/Cr 0.004 (Cremello on chestnut, Perlino on bay, Smoky Cream on black);
 *     single cream n/Cr stays 0.015. Three quarters of those horses show, because a gray overlay hides
 *     the double cream: about 0.2 per cent of horses.
 * Not changed here (owner policy, queued): true Dun, the Pearl weight, rare white variants. Breeding
 * keeps any non-lethal genotype whose alleles belong to the breed, so a Cr/Cr or G/G foal can also be
 * born from two carriers.
 *
 * Drives the real generator and color engine with the real seed file profile and a seeded RNG.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { ordinaryWhitePriorMeans } from '../services/appearanceMarkingModel.mjs';
import { inverseStandardNormal } from '../services/appearanceTendencyModel.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Andalusian.txt');
const rolls = 100000;

describe('Andalusian coat colors (Equoria-bdfp3)', () => {
  let profile;
  const genotypeCounts = new Map();
  const doubleCreamNames = new Map();
  let grayHorses = 0;
  let doubleCreamVisible = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Andalusian.txt'));
    const rng = seededRng(20261214);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotypeCounts, `gray:${genotype.G_Gray}`);
      bump(genotypeCounts, `cream:${genotype.Cr_Cream}`);
      if (phenotype.isGrey) {
        grayHorses++;
      } else if (/Cremello|Perlino|Smoky Cream/.test(phenotype.colorName)) {
        doubleCreamVisible++;
        bump(doubleCreamNames, phenotype.colorName.replace(' Pearl', ''));
      }
    }
  });

  const genotypeShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;

  it('rolls only genotypes the seed lists', () => {
    expect(offList).toBe(0);
  });

  it('rolls gray on 48 of 100 horses (was 70)', () => {
    expect(Math.abs((grayHorses / rolls) * 100 - 48)).toBeLessThan(0.4);
    expect(Math.abs(genotypeShare('gray:G/g') - 31)).toBeLessThan(0.5);
    expect(Math.abs(genotypeShare('gray:G/G') - 17)).toBeLessThan(0.5);
    expect(Math.abs(genotypeShare('gray:g/g') - 52)).toBeLessThan(0.5);
  });

  it('stores the gray weights exactly (a 0.05 move in any one weight would show)', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.52, 'G/g': 0.31, 'G/G': 0.17 });
  });

  it('rolls a rare double cream (0.4 of 100 horses) and keeps single cream at 0.015', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.981, 'n/Cr': 0.015, 'Cr/Cr': 0.004 });
    expect(Math.abs(genotypeShare('cream:Cr/Cr') - 0.4)).toBeLessThan(0.05);
    expect(Math.abs(genotypeShare('cream:n/Cr') - 1.5)).toBeLessThan(0.1);
  });

  it('shows Cremello, Perlino and Smoky Cream on the horses a gray overlay does not hide', () => {
    expect(Math.abs((doubleCreamVisible / rolls) * 100 - 0.2)).toBeLessThan(0.06);
    expect([...doubleCreamNames.keys()].sort()).toEqual(['Cremello', 'Perlino', 'Smoky Cream']);
    for (const name of ['Cremello', 'Perlino', 'Smoky Cream']) {
      expect(profile.shadeBias[name]).toBeDefined();
      expect(Object.values(profile.shadeBias[name]).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 6);
    }
  });

  it('puts white on the face of 34 of 100 horses (was 55), keeping the old star, strip, blaze, snip proportions', () => {
    const face = profile.markingBias.face;
    const total = Object.values(face).reduce((sum, weight) => sum + weight, 0);
    expect(total).toBeCloseTo(1, 9);
    expect(face.none).toBeCloseTo(0.66, 9);
    expect(1 - face.none / total).toBeCloseTo(0.34, 9);
    // old weights 0.25 / 0.13 / 0.07 / 0.10 of a 0.55 marked share, now of 0.34
    expect(face.star).toBeCloseTo(0.155, 9);
    expect(face.strip).toBeCloseTo(0.08, 9);
    expect(face.blaze).toBeCloseTo(0.043, 9);
    expect(face.snip).toBeCloseTo(0.062, 9);
    // the founder prior of the real marking model reads exactly that share
    const { means, sources } = ordinaryWhitePriorMeans({ markingBias: profile.markingBias });
    expect(sources.face).toBe('breedPrior');
    expect(means.face).toBeCloseTo(inverseStandardNormal(0.34), 9);
  });

  it('leaves the leg marking data alone', () => {
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.35,
      pastern: 0.3,
      sock: 0.22,
      stocking: 0.13,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
