/**
 * Equoria-8xxnf.13: the ordinary-white model and the developmental masks
 * stay dark until the cutover (q404, q440, Q-GEN-CUTOVER). Production code
 * reaches them only through the hidden tendency record (written at creation,
 * never read by a live path); no route, controller, live marking or colour
 * file, health file or the horses barrel touches them. Static check of the
 * real source tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);
const markingModule = /appearanceMarking(Geometry|Model|Record)/;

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
const files = productionFiles();

describe('the ordinary-white model is never on a live path', () => {
  it('scans the live entry points and the live marking engine', () => {
    const scanned = new Set(files.map(relativePath));
    for (const expected of [
      'app.mjs',
      'modules/horses/index.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/markingGenerationService.mjs',
      'modules/horses/services/foalingService.mjs',
    ]) {
      expect(scanned.has(expected)).toBe(true);
    }
  });

  it('only the three dark modules and the hidden tendency record name them', () => {
    const importers = files
      .filter(file => markingModule.test(readFileSync(file, 'utf8')))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      'modules/horses/services/appearanceMarkingGeometry.mjs',
      'modules/horses/services/appearanceMarkingModel.mjs',
      'modules/horses/services/appearanceMarkingRecord.mjs',
      // Equoria-8xxnf.14: the dark white-pattern expression and mask modules
      // reuse the developmental seed (appearancePatternExpressionNotLive).
      'modules/horses/services/appearancePatternExpressionModel.mjs',
      'modules/horses/services/appearancePatternFamilyFields.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.16: the record's reading half, split out of it.
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      'modules/horses/services/appearanceWhitePatternResolver.mjs',
    ]);
  });

  it('the horses barrel exports none of it', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'buildFoundationOrdinaryWhite',
      'buildInheritedOrdinaryWhite',
      'buildLegacySeedOrdinaryWhite',
      'readOrdinaryWhiteBlock',
      'ordinaryWhiteLabelsOf',
      'developOrdinaryWhiteMasks',
      'classifyFaceMask',
      'classifyLegMask',
      'ordinaryWhitePriorMeans',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
