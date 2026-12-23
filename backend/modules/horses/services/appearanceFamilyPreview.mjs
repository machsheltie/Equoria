/**
 * Dark, pure composition for family-preview fixtures. Callers provide current
 * blocks and already-resolved molecular inputs; this function never builds,
 * inherits, calibrates, stores, or discloses hidden appearance data.
 */

import { hairObservation } from './appearanceHairPhenotype.mjs';
import { resolveLocalPigmentAnatomy } from './appearanceLocalPigmentAnatomy.mjs';
import { readWhorlLayout } from './appearanceWhorlLayout.mjs';

export function appearanceFamilyPreviewObservation(options = {}) {
  const {
    molecular,
    interpretation,
    pigmentVector,
    savedMaskAnatomy,
    ageDays,
    hairBlock,
    regionalWhorls,
    irisBackgroundBlock,
    facialFurnishingsBlock,
    longHairDetailBlock,
  } = options;

  return {
    hair: hairObservation({
      hairBlock,
      facialFurnishingsBlock,
      longHairDetailBlock,
      interpretation,
    }),
    localPigment: resolveLocalPigmentAnatomy({
      molecular,
      interpretation,
      pigmentVector,
      irisBackgroundBlock,
      savedMaskAnatomy,
      ageDays,
    }),
    growth: readWhorlLayout({ hairBlock, regionalWhorls }),
  };
}
