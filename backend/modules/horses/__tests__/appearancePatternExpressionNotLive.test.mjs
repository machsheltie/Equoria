/**
 * appearancePatternExpressionNotLive.test.mjs
 *
 * Genetics Equoria-8xxnf.14/.15: the white-pattern expression vectors,
 * permanent masks, phenotype layers, and local pigment anatomy stay dark
 * until the cutover (q404, q440). No live route, controller, creation or
 * foaling service, job, or the horses barrel imports them; only their exact
 * dark consumers do.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);
const patternModule =
  /appearance(?:Pattern(ExpressionPriors|VariantPriors|ExpressionModel|BodyMap|FamilyFields)|PhenotypeLayers|LocalPigmentAnatomy)/;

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

describe('the white-pattern expression and masks are never on a live path', () => {
  it('scans the live entry points', () => {
    const scanned = new Set(files.map(relativePath));
    for (const expected of [
      'app.mjs',
      'modules/horses/index.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/foalingService.mjs',
    ]) {
      expect(scanned.has(expected)).toBe(true);
    }
  });

  it('only the dark modules and the dark white-pattern resolver name them', () => {
    const importers = files
      .filter(file => patternModule.test(readFileSync(file, 'utf8')))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      // Equoria-8xxnf.44: the dark family preview composes observations only.
      'modules/horses/services/appearanceFamilyPreview.mjs',
      'modules/horses/services/appearanceLocalPigmentAnatomy.mjs',
      'modules/horses/services/appearancePatternBodyMap.mjs',
      'modules/horses/services/appearancePatternExpressionModel.mjs',
      'modules/horses/services/appearancePatternExpressionPriors.mjs',
      'modules/horses/services/appearancePatternFamilyFields.mjs',
      'modules/horses/services/appearancePatternVariantPriors.mjs',
      'modules/horses/services/appearancePhenotypeLayers.mjs',
      'modules/horses/services/appearanceWhitePatternResolver.mjs',
    ]);
  });

  it('the horses barrel exports none of it', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'resolveWhitePatternExpression',
      'realizePatternExpression',
      'foundationPatternExpressionGenome',
      'inheritedPatternExpressionGenome',
      'developPatternMasks',
      'combinePatternMasks',
      'localAnatomyFromMasks',
      'patternVariantPriors',
      'buildPhenotypeLayerRecord',
      'readPhenotypeLayerRecord',
      'resolvePhenotypeFromRecord',
      'resolveLocalPigmentAnatomy',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
