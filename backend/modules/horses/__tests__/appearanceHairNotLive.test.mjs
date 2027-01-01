/**
 * Equoria-8xxnf.16: the hair model and the hair look/disclosure stay dark
 * until the cutover (q404, q440, Q-GEN-CUTOVER). Production code reaches the
 * model only through the tendency record (written at creation, never read by
 * a live path); only dark files import the look/disclosure module, and the
 * horses barrel exports neither. The hair words (horseHairLines, Equoria-yk3fi)
 * may go live before the cutover (Q-DESK-1012 A), but nothing calls them yet. Static check of the real source
 * tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { importersOf, productionFiles, relativeProductionPath } from './appearanceNotLiveTestUtils.mjs';

const files = productionFiles();
const importers = name => importersOf(files, name);

describe('the hair modules are never on a live path', () => {
  it('scans the live entry points', () => {
    const scanned = new Set(files.map(relativeProductionPath));
    for (const expected of ['app.mjs', 'modules/horses/index.mjs', 'modules/horses/services/horseCreation.mjs']) {
      expect(scanned.has(expected)).toBe(true);
    }
  });

  it('only the tendency record, its reader and the dark look module import the hair model', () => {
    expect(importers('appearanceHairModel')).toEqual([
      'modules/horses/services/appearanceHairPhenotype.mjs',
      'modules/horses/services/appearanceTendencyRecord.mjs',
      // Equoria-8xxnf.16: the record's reading half, split out of it.
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      // Equoria-8xxnf.44: the dark layout composes head/crest and body/neck whorls.
      'modules/horses/services/appearanceWhorlLayout.mjs',
    ]);
  });

  it('only the exact dark files import the hair look and disclosure', () => {
    expect(importers('appearanceHairPhenotype')).toEqual([
      // Equoria-8xxnf.44: the dark family preview composes observations only.
      'modules/horses/services/appearanceFamilyPreview.mjs',
      // Equoria-yk3fi: the hair words, themselves imported by nothing (below).
      'modules/horses/services/horseHairLines.mjs',
      // Equoria-8xxnf.19: the dark vet view shows the estimates and DNA rows.
      'modules/horses/services/vetAppearanceView.mjs',
    ]);
  });

  it('nothing in production imports the dark family preview', () => {
    expect(importers('appearanceFamilyPreview')).toEqual([]);
  });

  it('nothing in production imports the dark vet view', () => {
    expect(files.map(relativeProductionPath)).toContain('modules/horses/services/vetAppearanceView.mjs');
    expect(importers('vetAppearanceView')).toEqual([]);
  });

  it('nothing in production imports the hair words yet', () => {
    expect(files.map(relativeProductionPath)).toContain('modules/horses/services/horseHairLines.mjs');
    expect(importers('horseHairLines')).toEqual([]);
  });

  it('restricts the regional-whorl model to its exact dark readers', () => {
    expect(importers('appearanceRegionalWhorls')).toEqual([
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
      'modules/horses/services/appearanceWhorlLayout.mjs',
    ]);
  });

  it('restricts the whorl layout to the dark family preview', () => {
    expect(importers('appearanceWhorlLayout')).toEqual(['modules/horses/services/appearanceFamilyPreview.mjs']);
  });

  it('restricts the detail readers to their exact dark consumers', () => {
    expect(importers('appearanceDetailReaders')).toEqual([
      'modules/horses/services/appearanceHairPhenotype.mjs',
      'modules/horses/services/appearanceIrisModel.mjs', // Equoria-yn6py: the dark eye model, imported by nothing.
      'modules/horses/services/appearanceLocalPigmentAnatomy.mjs',
      'modules/horses/services/appearanceTendencyRecordReader.mjs',
    ]);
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
      'isEstablishedVariant',
      'estimateWordOf',
      'brindleDnaLabel',
      'curlyBreedName',
      'horseHairLines',
      'vetAppearanceView',
      'brindleStripeField',
      'appearanceFamilyPreviewObservation',
      'seededRegionalWhorlRandom',
      'validRegionalWhorls',
      'founderRegionalWhorls',
      'inheritRegionalWhorls',
      'observeRegionalWhorls',
      'readWhorlLayout',
      'irisBackgroundVersion',
      'coatStructureVersion',
      'facialFurnishingsVersion',
      'longHairDetailVersion',
      'irisBackgroundTraits',
      'coatStructureTraits',
      'facialFurnishingInheritedTraits',
      'facialFurnishingResidualTraits',
      'longHairDetailInheritedTraits',
      'longHairDetailResidualTraits',
      'readIrisBackgroundBlock',
      'readCoatStructureBlock',
      'readFacialFurnishingsBlock',
      'readLongHairDetailBlock',
    ]) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
