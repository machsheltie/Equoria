/**
 * appearanceGenomeNativeNotLive.test.mjs
 *
 * Equoria-8xxnf.11: genome-native founders, phase-aware meiosis and the
 * viability re-rolls stay dark until the genetics cutover (Q-GEN-CUTOVER).
 * No live route, controller, creation or foaling service, job, or the horses
 * barrel imports or re-exports them; only the dark modules use each other.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { productionFiles, relativeProductionPath as relativePath } from './appearanceNotLiveTestUtils.mjs';

const darkModules = [
  'appearanceRecombinationMap',
  'appearancePhaseAssignment',
  'appearanceFoalViability',
  'appearanceMeiosis',
  'appearanceFounderGeneration',
  'appearanceGenomeBreeding',
  // Equoria-8xxnf.37: ready parents and breed rules for the same dark breeding.
  'appearanceParentGenome',
  'appearanceFoalGenes',
];
const darkFiles = [
  ...darkModules.map(name => `modules/horses/services/${name}.mjs`),
  // Equoria-8xxnf.20: the finished coat of a newborn; nothing imports it (appearanceMarkingNotLive).
  'modules/horses/services/birthAppearance.mjs',
];

describe('genome-native genetics stays dark until cutover (Q-GEN-CUTOVER)', () => {
  const files = productionFiles();

  it('only the dark genome-native modules and the hidden birth function name them', () => {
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
      'readyParentGenome',
      'breedFoalGenes',
      'withBayBandTokens',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
