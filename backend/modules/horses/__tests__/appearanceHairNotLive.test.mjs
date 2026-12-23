/**
 * Equoria-8xxnf.16: the hair model and the hair look/disclosure stay dark
 * until the cutover (q404, q440, Q-GEN-CUTOVER). Production code reaches the
 * model only through the tendency record (written at creation, never read by
 * a live path); nothing in production imports the look/disclosure module yet,
 * and the horses barrel exports neither. Static check of the real source
 * tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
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
const files = productionFiles();
const importersOf = name =>
  files
    .filter(file => new RegExp(`from\\s+['"][^'"]*${name}\\.mjs['"]`).test(readFileSync(file, 'utf8')))
    .map(relativePath)
    .sort();

describe('the hair modules are never on a live path', () => {
  it('scans the live entry points', () => {
    const scanned = new Set(files.map(relativePath));
    for (const expected of ['app.mjs', 'modules/horses/index.mjs', 'modules/horses/services/horseCreation.mjs']) {
      expect(scanned.has(expected)).toBe(true);
    }
  });

  it('only the tendency record, its reader and the dark look module import the hair model', () => {
    expect(importersOf('appearanceHairModel')).toEqual([
      'modules/horses/services/appearanceHairPhenotype.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.16: the record's reading half, split out of it.
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      // Equoria-8xxnf.44: the dark layout composes head/crest and body/neck whorls.
      'modules/horses/services/appearanceWhorlLayout.mjs',
    ]);
  });

  it('nothing in production imports the hair look and disclosure yet', () => {
    expect(importersOf('appearanceHairPhenotype')).toEqual([
      // Equoria-8xxnf.44: the dark family preview composes observations only.
      'modules/horses/services/appearanceFamilyPreview.mjs',
    ]);
  });

  it('nothing in production imports the dark family preview', () => {
    expect(importersOf('appearanceFamilyPreview')).toEqual([]);
  });

  it('the horses barrel exports none of it', async () => {
    const barrel = await import('../index.mjs');
    for (const name of [
      'hairTraits',
      'hairTraitDefinitions',
      'buildFoundationHairBlock',
      'buildInheritedHairBlock',
      'readHairBlock',
      'realizedHairScores',
      'hairObservation',
      'playerHairDisclosure',
      'brindleStripeField',
      'appearanceFamilyPreviewObservation',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
