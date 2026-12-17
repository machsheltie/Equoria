/**
 * appearanceRegistryNotLive.test.mjs
 *
 * Equoria-8xxnf.10: proves the new dark assay registry and research-watch
 * registry stay 100% hidden until explicit cutover (q404 / q440). No live
 * route, controller, creation/foaling service, job, or horses barrel imports
 * or re-exports them. Static scan of the real backend tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const darkRegistryModules = ['appearanceAssayRegistry', 'appearanceAssayData', 'appearanceResearchWatchRegistry'];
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

describe('Equoria-8xxnf.10 assay and research-watch registries stay dark until cutover (q404 / q440)', () => {
  const files = productionFiles();

  it('scans the live entry points so the guard cannot pass on an empty directory', () => {
    const rel = new Set(files.map(relativePath));
    for (const expected of [
      'server.mjs',
      'app.mjs',
      'modules/horses/index.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/foalingService.mjs',
      'modules/horses/controllers/horseGeneticsController.mjs',
    ]) {
      expect(rel.has(expected)).toBe(true);
    }
  });

  it('only the dark assay and research-watch modules reference themselves (zero live or transitive imports)', () => {
    const importers = files
      .filter(file => darkRegistryModules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      'modules/horses/services/appearanceAssayData.mjs',
      'modules/horses/services/appearanceAssayRegistry.mjs',
      // Equoria-8xxnf.16: the dark hair disclosure asks the assay gate before
      // any DNA row; nothing in production imports it (appearanceHairNotLive).
      'modules/horses/services/appearanceHairPhenotype.mjs',
      'modules/horses/services/appearanceResearchWatchRegistry.mjs',
    ]);
  });

  it('the horses barrel exports none of the new assay or research-watch symbols', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'assayRegistry',
      'getAssay',
      'listAssaysForTarget',
      'evaluateAssayForDisclosure',
      'validateAssayCallLinkage',
      'researchWatchRegistry',
      'getResearchWatchEntry',
      'ownerExcludedBiologicalReferences',
      'registryAuthorityReconciliations',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
