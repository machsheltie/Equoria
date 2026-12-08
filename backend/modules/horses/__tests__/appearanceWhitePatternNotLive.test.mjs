/**
 * appearanceWhitePatternNotLive.test.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): proves the dark white-pattern resolver
 * and breed-provenance modules stay 100% dark until explicit cutover
 * (q404 / q440). No live route, controller, creation/foaling service, job, or
 * horses barrel imports or re-exports them.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const darkSlice5Modules = ['appearanceWhitePatternResolver', 'appearanceBreedProvenance'];
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);

function productionFiles(dir = backendDir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return skippedDirs.has(entry.name) ? [] : productionFiles(path);
    }
    return /\.(mjs|js|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

const relativePath = path => relative(backendDir, path).split(sep).join('/');

describe('Genetics slice 5 stays dark until cutover (q404 / q440)', () => {
  const files = productionFiles();

  it('no production file imports either slice 5 dark module outside slice 5 itself', () => {
    const importers = files
      .filter(file => darkSlice5Modules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    // Equoria-8xxnf.11's genome-native founder and viability modules use the
    // provenance policy; they are dark themselves (appearanceGenomeNativeNotLive).
    expect(importers).toEqual([
      'modules/horses/services/appearanceBreedProvenance.mjs',
      'modules/horses/services/appearanceFoalViability.mjs',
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
