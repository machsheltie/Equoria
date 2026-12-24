/**
 * appearanceWhitePatternNotLive.test.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): proves the dark white-pattern resolver
 * and breed-provenance modules stay 100% dark until explicit cutover
 * (q404 / q440). No live route, controller, creation/foaling service, job, or
 * horses barrel imports or re-exports them.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { productionFiles, relativeProductionPath as relativePath } from './appearanceNotLiveTestUtils.mjs';

const darkSlice5Modules = [
  'appearanceWhitePatternResolver',
  'appearanceBreedProvenance',
  'appearanceFounderCarrierRates',
];

describe('Genetics slice 5 stays dark until cutover (q404 / q440)', () => {
  const files = productionFiles();

  it('no production file imports either slice 5 dark module outside slice 5 itself', () => {
    const importers = files
      .filter(file => darkSlice5Modules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    // Equoria-8xxnf.11's genome-native founder and viability modules use the
    // provenance policy, and Equoria-8xxnf.37's foal genes read the approved founder
    // genes; they are dark themselves (appearanceGenomeNativeNotLive).
    expect(importers).toEqual([
      'modules/horses/services/appearanceBreedProvenance.mjs',
      'modules/horses/services/appearanceFoalGenes.mjs',
      'modules/horses/services/appearanceFoalViability.mjs',
      'modules/horses/services/appearanceFounderCarrierRates.mjs',
      'modules/horses/services/appearanceFounderGeneration.mjs',
      'modules/horses/services/appearanceWhitePatternResolver.mjs',
    ]);
  });

  it('the horses barrel exports none of slice 5', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'resolveWhitePatternPresence',
      'evaluateBreedProvenance',
      'evaluateHomozygousViability',
      'evaluateWhitePatternPairViability',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
