/**
 * Equoria-8xxnf.9: the quantitative pigment model stays dark until the
 * cutover (q404, q440, Q-GEN-CUTOVER). Production code reaches it only
 * through the tendency record (written at creation, never read by a live
 * path) and the dark Slice 7 naming; no route, controller, live colour file,
 * health file or the horses barrel touches it. Static check of the real
 * source tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);
const pigmentModule = /appearancePigment(Model|Record|ConditionedDraw|Pedigree)/;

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

describe('the pigment model is never on a live path', () => {
  it('scans the live entry points', () => {
    const scanned = new Set(files.map(relativePath));
    for (const expected of ['app.mjs', 'modules/horses/index.mjs', 'modules/horses/services/horseCreation.mjs']) {
      expect(scanned.has(expected)).toBe(true);
    }
  });

  it('only the pigment modules, the tendency record, creation and the dark naming name them', () => {
    const importers = files
      .filter(file => pigmentModule.test(readFileSync(file, 'utf8')))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      // Equoria-8xxnf.13: the dark ordinary-white model and record reuse the
      // covariance and Mendelian-sampling arithmetic.
      // Equoria-8xxnf.16: the dark hair model reuses the same arithmetic.
      'modules/horses/services/appearanceHairModel.mjs',
      'modules/horses/services/appearanceMarkingModel.mjs',
      'modules/horses/services/appearanceMarkingRecord.mjs',
      // Equoria-8xxnf.14: the dark white-pattern expression model reuses the
      // Mendelian-sampling scale (appearancePatternExpressionNotLive).
      'modules/horses/services/appearancePatternExpressionModel.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      'modules/horses/services/appearancePigmentConditionedDraw.mjs',
      'modules/horses/services/appearancePigmentModel.mjs',
      'modules/horses/services/appearancePigmentPedigree.mjs',
      'modules/horses/services/appearancePigmentRecord.mjs',
      // Equoria-8xxnf.44: the hidden PRE body-neck whorl calibration reuses
      // Mendelian-sampling arithmetic without reaching a live path.
      'modules/horses/services/appearanceRegionalWhorls.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.16: the record's reading half, split out of it.
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      'modules/horses/services/horseCreation.mjs',
    ]);
  });

  it('the horses barrel exports none of it', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'pigmentTraits',
      'pigmentTraitDefinitions',
      'drawFoundationPigment',
      'drawInheritedPigment',
      'drawBoundedFoundationPigment',
      'realizedPigmentScores',
      'pedigreeInbreeding',
      'buildFoundationPigmentBlock',
      'buildInheritedPigmentBlock',
      'buildLegacySeedPigmentBlock',
      'readPigmentBlock',
      'realizedPigmentScoresOf',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
