/**
 * appearancePhenotypeNamingNotLive.test.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): proves dark molecular phenotype naming
 * stays 100% dark until explicit Slice 8 cutover (q404 / q411 / q440).
 * No live route, controller, creation/foaling service, job, or horses barrel
 * imports or re-exports it.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const darkSlice7Modules = ['appearancePhenotypeNaming', 'appearanceBayShadeProfile', 'appearancePhenotypeNamingAudit'];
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

describe('Genetics slice 7 molecular phenotype naming stays dark until cutover (q404 / q411 / q440)', () => {
  const files = productionFiles();

  it('scans the live entry points so the guard cannot silently scan an empty directory', () => {
    const rel = new Set(files.map(relativePath));
    for (const expected of [
      'server.mjs',
      'app.mjs',
      'modules/horses/index.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/foalingService.mjs',
    ]) {
      expect(rel.has(expected)).toBe(true);
    }
  });

  it('no production file imports slice 7 modules outside slice 7 itself', () => {
    const importers = files
      .filter(file => darkSlice7Modules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      'modules/horses/services/appearanceBayShadeProfile.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      'modules/horses/services/appearancePhenotypeNamingAudit.mjs',
    ]);
  });

  it('the horses barrel exports none of slice 7', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'molecularPhenotypeNamingVersion',
      'bayProfileClassifierVersion',
      'quantitativeModifierThreshold',
      'clampScore',
      'classifyBayBlackDistribution',
      'classifyBayBodyTone',
      'classifyBlackPigmentQuality',
      'buildBayAppearanceProfile',
      'resolveContinuousFamilyShade',
      'evaluateQuantitativeModifiers',
      'resolveMolecularPhenotypeName',
      'auditMolecularPhenotypeNaming',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
