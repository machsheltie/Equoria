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
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  backendDir,
  matchingProductionFiles,
  moduleImportPattern,
  productionFiles,
  relativeProductionPath,
} from './appearanceNotLiveTestUtils.mjs';

const tendencyName = /appearanceTendenc|TendencyRecord|readBreedTendencyMeans|legacySeedEvidence/;
const tendencyImport = moduleImportPattern('appearanceTendency(?:Record|Model)');
const files = productionFiles();
const matching = pattern => matchingProductionFiles(files, pattern);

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
    const scanned = files.map(relativeProductionPath);
    for (const live of liveColourFiles) {
      expect(scanned).toContain(live);
    }
    expect(scanned.some(path => path.startsWith('modules/health/'))).toBe(true);
  });

  it('no phenotype, marking, naming, shade, portrait, genotype or health file names them', () => {
    const offenders = files
      .map(relativeProductionPath)
      .filter(path => liveColourFiles.includes(path) || path.startsWith('modules/health/'))
      .filter(path => tendencyName.test(readFileSync(join(backendDir, path), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('restricts tendency module imports to creation, the barrel and the exact dark helpers', () => {
    expect(matching(tendencyImport)).toEqual([
      'modules/horses/index.mjs',
      'modules/horses/services/appearanceBayShadeProfile.mjs',
      // Equoria-8xxnf.37: the dark foal genes read which band a value is in.
      'modules/horses/services/appearanceFoalGenes.mjs',
      // Equoria-8xxnf.16: the dark hair model reuses the inverse normal and the q439 spread.
      'modules/horses/services/appearanceHairModel.mjs',
      'modules/horses/services/appearanceIrisModel.mjs', // Equoria-yn6py: the dark eye model, imported by nothing.
      // Equoria-8xxnf.13: the dark ordinary-white model reuses the inverse normal.
      'modules/horses/services/appearanceMarkingModel.mjs',
      // Equoria-8xxnf.37: the dark parent genome reuses the seeded random source.
      'modules/horses/services/appearanceParentGenome.mjs',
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
      // Equoria-8xxnf.20: one function makes the finished coat, dark until the cutover.
      'modules/horses/services/birthAppearance.mjs',
      'modules/horses/services/horseCreation.mjs',
      // Equoria-yk3fi: the hair words, imported by nothing yet (appearanceHairNotLive.test.mjs).
      'modules/horses/services/horseHairLines.mjs',
      // Equoria-li9s4.5: a bought shade corrects the hidden pigment part (Q-DESK-1213); nothing of it is shown.
      'modules/horses/services/shadePurchase.mjs',
      // Equoria-8xxnf.19: the dark vet view turns the four values into words.
      'modules/horses/services/vetAppearanceView.mjs',
    ]);
  });

  it('restricts column references to creation, the response guard and the exact dark helpers', () => {
    expect(matching(/appearanceTendencies/)).toEqual([
      'modules/auth/controllers/onboardingController.mjs',
      'modules/auth/services/onboardingService.mjs',
      'modules/horses/services/appearanceBayShadeProfile.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.20: one function makes the finished coat, dark until the cutover.
      'modules/horses/services/birthAppearance.mjs',
      // Equoria-8xxnf.49: reads a foal's two parents for it, imported by nothing (appearanceMarkingNotLive).
      'modules/horses/services/foalCoat.mjs',
      'modules/horses/services/horseCreation.mjs',
      // Equoria-yk3fi: the hair words read the record of the horse they are handed.
      'modules/horses/services/horseHairLines.mjs',
      'modules/horses/services/publicGenotypeView.mjs',
      // Equoria-li9s4.5: a bought shade corrects the hidden pigment part (Q-DESK-1213); nothing of it is shown.
      'modules/horses/services/shadePurchase.mjs',
      // Equoria-8xxnf.19: the dark vet view reads the record it is handed.
      'modules/horses/services/vetAppearanceView.mjs',
    ]);
  });
});
