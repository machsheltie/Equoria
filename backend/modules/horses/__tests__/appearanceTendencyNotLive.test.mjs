/**
 * Genetics slice 4 (owner rulings q418, q419, q440): the hidden appearance
 * tendencies stay dark and fixed for life.
 *   - The live phenotype, marking, naming, shade, portrait, genotype and
 *     health code never reads them: none of those files names a tendency
 *     module or tendency function (isSooty, isFlaxen and hasPangare stay
 *     exactly as they are).
 *   - The exact import and column-reference allowlists include two dark Slice 7
 *     helpers. appearancePhenotypeNamingNotLive.test.mjs bars production callers
 *     outside Slice 7, including indirect access through the horses barrel.
 *     The live persistence paths are limited to horse creation.
 * Static check of the real source tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skippedDirs = new Set(['node_modules', '__tests__', 'tests', 'coverage', 'coverage-security', 'scripts']);
const tendencyName = /appearanceTendenc|TendencyRecord|readBreedTendencyMeans|legacySeedEvidence/;
const tendencyImport = /from\s+['"][^'"]*appearanceTendency(Record|Model)\.mjs['"]/;

/** Every production source file under `dir`; tests and CLI scripts excluded. */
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
const matching = pattern =>
  files
    .filter(file => pattern.test(readFileSync(file, 'utf8')))
    .map(relativePath)
    .sort();

describe('the hidden tendencies are never on a live colour or health path', () => {
  const liveColourFiles = [
    'phenotypeCalculationService.mjs',
    'markingGenerationService.mjs',
    'coatColorNaming.mjs',
    'coatColorNames.mjs',
    'coatShade.mjs',
    'coatImageService.mjs',
    'appearanceVariantRegistry.mjs',
    'genotypeGenerationService.mjs',
    'breedingColorInheritanceService.mjs',
    'allelePairRules.mjs',
    'appearanceGenome.mjs',
    'appearanceGenomeRecord.mjs',
  ].map(name => `modules/horses/services/${name}`);

  it('scans the live colour files and the health module', () => {
    const scanned = files.map(relativePath);
    for (const live of liveColourFiles) {
      expect(scanned).toContain(live);
    }
    expect(scanned.some(path => path.startsWith('modules/health/'))).toBe(true);
  });

  it('no phenotype, marking, naming, shade, portrait, genotype or health file names them', () => {
    const offenders = files
      .map(relativePath)
      .filter(path => liveColourFiles.includes(path) || path.startsWith('modules/health/'))
      .filter(path => tendencyName.test(readFileSync(join(backendDir, path), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('restricts tendency module imports to creation, the barrel and the exact dark helpers', () => {
    expect(matching(tendencyImport)).toEqual([
      'modules/horses/index.mjs',
      'modules/horses/services/appearanceBayShadeProfile.mjs',
      // Equoria-8xxnf.16: the dark hair model reuses the inverse normal and the q439 spread.
      'modules/horses/services/appearanceHairModel.mjs',
      // Equoria-8xxnf.13: the dark ordinary-white model reuses the inverse normal.
      'modules/horses/services/appearanceMarkingModel.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      // Equoria-8xxnf.9: the dark pigment model and its conditioned legacy-seed
      // draw reuse the tendency model's inverse normal.
      'modules/horses/services/appearancePigmentConditionedDraw.mjs',
      'modules/horses/services/appearancePigmentModel.mjs',
      // Equoria-8xxnf.44: the dark PRE regional helper reuses the inverse normal.
      'modules/horses/services/appearanceRegionalWhorls.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.16: the record's reading half, split out of it.
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      'modules/horses/services/horseCreation.mjs',
    ]);
  });

  it('restricts column references to creation, the response guard and the exact dark helpers', () => {
    expect(matching(/appearanceTendencies/)).toEqual([
      'modules/auth/controllers/onboardingController.mjs',
      'modules/auth/services/onboardingService.mjs',
      'modules/horses/services/appearanceBayShadeProfile.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/publicGenotypeView.mjs',
    ]);
  });
});
