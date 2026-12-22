/**
 * Maremmano founder colors (Equoria-gychy, Q-DESK-760 and Q-DESK-761 B; earlier step Equoria-0coph, Q-DESK-682 B).
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed after Equoria-0coph): G_Gray g/g 0.97, G/g 0.03 (3% of starting horses Grey); Rn_Roan rn/rn 0.96,
 * Rn/rn 0.04; shadeBias carried Red Roan and Blue Roan sets; face none 0.40, star 0.24, strip 0.16, blaze 0.10,
 * snip 0.10; leg types coronet 0.30, pastern 0.28, sock 0.24, stocking 0.18.
 * New ruling (Q-DESK-760): cross-breed color data is never used, only colors actively in the pure breed. The Roan and
 * Grey that the Sella Italiano cross studbook allows are not evidence of purebred Maremmano color, and no pure-breed
 * source for Grey is cited, so Grey and Roan are removed: only g/g and rn/rn can roll, and the Roan shade sets go.
 * New ruling (Q-DESK-761 B): large white is somewhat rarer for every Maremmano, one small step: blaze 0.10 -> 0.07
 * (the 0.03 goes to none, 0.43) and stocking 0.18 -> 0.13 (the 0.05 goes to coronet 0.33 and pastern 0.30; sock stays).
 * Extension, Agouti (and so the derived mean), star, strip, snip, sock, legsGeneralProbability and maxLegsMarked do
 * not move.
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

const sampleSize = rolls;

describe('Maremmano coat colors (Equoria-gychy)', () => {
  let profile;
  let breedName;
  const genotypeCounts = new Map();
  let greyCount = 0;
  let roanCount = 0;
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
      bump(`roan:${genotype.Rn_Roan}`);
      if (phenotype.isGrey) {
        greyCount++;
      }
      if (phenotype.isRoan) {
        roanCount++;
      }
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Maremmano, and only listed genotypes roll', () => {
    expect(breedName).toBe('Maremmano');
    expect(offList).toBe(0);
  });

  it('removes Grey: no pure-breed source is cited, so only g/g is allowed and weighted', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(genotypeCounts.get('grey:g/g')).toBe(sampleSize);
    expect(genotypeCounts.get('grey:G/g') ?? 0).toBe(0);
    expect(greyCount).toBe(0);
  });

  it('removes Roan: only rn/rn is allowed and weighted, and no Roan shade sets remain', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(genotypeCounts.get('roan:rn/rn')).toBe(sampleSize);
    expect(genotypeCounts.get('roan:Rn/rn') ?? 0).toBe(0);
    expect(roanCount).toBe(0);
    expect(profile.shadeBias['Red Roan']).toBeUndefined();
    expect(profile.shadeBias['Blue Roan']).toBeUndefined();
  });

  it('makes large white rarer: blaze 0.07 and stocking 0.13, the weight going to the other face and leg types', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.43, star: 0.24, strip: 0.16, blaze: 0.07, snip: 0.1 });
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.33,
      pastern: 0.3,
      sock: 0.24,
      stocking: 0.13,
    });
    const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
    expect(sum(profile.markingBias.face)).toBeCloseTo(1, 10);
    expect(sum(profile.markingBias.legSpecificProbabilities)).toBeCloseTo(1, 10);
  });

  it('leaves Extension, Agouti, the derived mean, general leg chance and max legs unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3326,
      'A/A': 0.1457,
      'A/At': 0.0736,
      'At/At': 0.0092,
      'At/a': 0.084,
      'A+/A': 0.0015,
      'A+/a': 0.0034,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
