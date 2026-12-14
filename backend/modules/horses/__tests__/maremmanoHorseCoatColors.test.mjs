/**
 * Maremmano founder color step (Equoria-0coph, Q-DESK-682 B), from Dot's color audit. Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): G_Gray g/g 0.92, G/g 0.08 (8% of starting horses Grey); Rn_Roan rn/rn 0.96,
 * Rn/rn 0.04; E_Extension e/e 0.28, E/e 0.44, E/E 0.28; the Agouti weights below.
 * Research direction (never copied as a target): the Lazio and Umbria purebred registers describe Bay/Black and
 * Chestnut (mares) only; the Sella Italiano entry that allows Grey/Roan is a cross studbook and is not evidence of
 * routine purebred Grey. So Grey moves down, never to a quoted number and never to zero (regional and historical
 * exceptions are preserved).
 * New contract: one step capped at 5 points of the starting horses: G/g 0.08 -> 0.03, g/g 0.92 -> 0.97. Nothing else
 * moves: Extension, Agouti (and so the derived mean), Roan and white markings are unchanged.
 * Not changed here (undecided, queued for the owner): Roan 4%, and white face and leg markings; the game's marking roll
 * has no sex or height gate and a breed-wide marking cut needs a ruling.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed. Expected values are hard-coded.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Maremmano.txt');
const rolls = 300000;

const oldGrey = 0.08;

describe('Maremmano coat colors (Equoria-0coph)', () => {
  let profile;
  let breedName;
  const genotypeCounts = new Map();
  let greyCount = 0;
  let offList = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Maremmano.txt'));
    const rng = seededRng(20261217);
    const bump = key => genotypeCounts.set(key, (genotypeCounts.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`grey:${genotype.G_Gray}`);
      if (phenotype.isGrey) {
        greyCount++;
      }
    }
  }, 120000);

  const genotypeShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;

  it('reads its own seed file: the parsed breed name is exactly Maremmano, and only listed genotypes roll', () => {
    expect(breedName).toBe('Maremmano');
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(offList).toBe(0);
  });

  it('stores the Grey weights exactly', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
  });

  it('rolls Grey at 3 per cent of starting horses, not the old 8 (sd of the share is 0.031 points)', () => {
    expect(Math.abs(genotypeShare('grey:G/g') - 3)).toBeLessThan(0.15);
    expect(Math.abs(genotypeShare('grey:g/g') - 97)).toBeLessThan(0.15);
    expect(Math.abs((greyCount / rolls) * 100 - 3)).toBeLessThan(0.15);
    expect(Math.abs((greyCount / rolls) * 100 - oldGrey * 100)).toBeGreaterThan(4);
  });

  it('keeps some Grey: a step, not a hard exclusion', () => {
    expect(greyCount).toBeGreaterThan(0);
    expect(profile.alleleWeights.G_Gray['G/g']).toBeGreaterThan(0);
  });

  it('moves Grey no more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    expect(oldGrey - profile.alleleWeights.G_Gray['G/g']).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(profile.alleleWeights.G_Gray['G/g']).toBeLessThan(oldGrey);
  });

  it('leaves Extension, Agouti, the derived mean, Roan and white markings unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.336,
      'A/A': 0.1472,
      'A/At': 0.0736,
      'At/At': 0.0092,
      'At/a': 0.084,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 546, status: 'derived' });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.16, blaze: 0.1, snip: 0.1 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
