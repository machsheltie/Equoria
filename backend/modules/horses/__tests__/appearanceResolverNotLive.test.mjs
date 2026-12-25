/**
 * Genetics slice 3 (Equoria-8xxnf): the molecular resolver and the equivalence
 * harness stay dark. No production file (server, app, routes, services, jobs,
 * seeds, the horses barrel, so createHorse and foaling included) imports them, so no
 * request, transaction or response can call them. Only the read-only audit
 * script and tests may. Static check of the real source tree; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { productionFiles, relativeProductionPath as relativePath } from './appearanceNotLiveTestUtils.mjs';

const darkModules = ['appearanceMolecularResolver', 'appearanceLegacyEquivalence'];

describe('the slice 3 resolver is never on a live path', () => {
  const files = productionFiles();

  it('scans the live entry points', () => {
    const scanned = files.map(relativePath);
    for (const live of [
      'server.mjs',
      'app.mjs',
      'modules/horses/index.mjs',
      'modules/horses/services/horseCreation.mjs',
      'modules/horses/services/foalingService.mjs',
    ]) {
      expect(scanned).toContain(live);
    }
  });

  it('no production file names either dark module, except dark slice modules themselves', () => {
    const importers = files
      .filter(file => darkModules.some(name => readFileSync(file, 'utf8').includes(name)))
      .map(relativePath)
      .sort();
    expect(importers).toEqual([
      'modules/horses/services/appearanceLegacyEquivalence.mjs',
      'modules/horses/services/appearanceMolecularResolver.mjs',
      'modules/horses/services/appearancePhenotypeNaming.mjs',
      // Equoria-8xxnf.19: the dark vet view; nothing imports it (appearanceHairNotLive).
      'modules/horses/services/vetAppearanceView.mjs',
    ]);
  });

  it('the horses barrel exports neither', async () => {
    const barrel = await import('../index.mjs');
    for (const name of ['resolveAppearanceGenome', 'compareAppearanceEquivalence', 'projectLegacyBiology']) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
