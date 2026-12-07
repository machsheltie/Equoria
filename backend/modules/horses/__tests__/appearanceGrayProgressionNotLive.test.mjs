/**
 * appearanceGrayProgressionNotLive.test.mjs
 *
 * Genetics slice 6 (Equoria-8xxnf.2): proves dark gray progression stays 100%
 * dark until explicit cutover (q404 / q440). No live route, controller,
 * creation/foaling service, job, or horses barrel imports or re-exports it.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const darkSlice6Modules = ['appearanceGrayProgression'];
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

describe('Genetics slice 6 gray progression stays dark until cutover (q404 / q440)', () => {
  const files = productionFiles();

  it('no production file imports appearanceGrayProgression outside itself', () => {
    const importers = files
      .filter(file => darkSlice6Modules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    expect(importers).toEqual(['modules/horses/services/appearanceGrayProgression.mjs']);
  });

  it('the horses barrel exports none of slice 6', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'resolveGrayProgression',
      'computeGrayTrajectory',
      'classifyStx17GrayGenotype',
      'grayStageForAmount',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
