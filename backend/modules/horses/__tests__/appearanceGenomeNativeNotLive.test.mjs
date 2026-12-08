/**
 * appearanceGenomeNativeNotLive.test.mjs
 *
 * Equoria-8xxnf.11: genome-native founders, phase-aware meiosis and the
 * viability re-rolls stay dark until the genetics cutover (Q-GEN-CUTOVER).
 * No live route, controller, creation or foaling service, job, or the horses
 * barrel imports or re-exports them; only the dark modules use each other.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);

const darkModules = [
  'appearanceRecombinationMap',
  'appearancePhaseAssignment',
  'appearanceFoalViability',
  'appearanceMeiosis',
  'appearanceFounderGeneration',
  'appearanceGenomeBreeding',
];
const darkFiles = darkModules.map(name => `modules/horses/services/${name}.mjs`);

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

describe('genome-native genetics stays dark until cutover (Q-GEN-CUTOVER)', () => {
  const files = productionFiles();

  it('only the dark genome-native modules name each other', () => {
    const importers = files
      .filter(file => darkModules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([...darkFiles].sort());
  });

  it('the horses barrel exports none of it', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'generateFounderAppearanceGenome',
      'breedFoalAppearanceGenome',
      'buildGenomeNativeRecord',
      'projectLegacyColorGenotype',
      'produceGameteCopy',
      'gameteDistribution',
      'samplePhaseArrangement',
      'isViableChromosome',
      'linkageModes',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
