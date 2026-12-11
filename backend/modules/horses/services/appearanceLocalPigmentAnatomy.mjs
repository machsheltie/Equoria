/**
 * appearanceLocalPigmentAnatomy.mjs
 *
 * Equoria-8xxnf.15: dark, pure left/right eye, local skin, and per-hoof
 * phenotype resolution. Molecular iris/skin effects layer under the permanent
 * local masks developed by .13/.14. Gray never changes underlying skin.
 * Appearance only; no sight, hearing, disease, or other health effects.
 */

export const localPigmentAnatomyVersion = 1;

const cloneJson = value => JSON.parse(JSON.stringify(value));
const dosageOf = (molecular, variantId) => {
  const value = molecular?.dosages?.[variantId];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
};
const sanitizeAgeDays = value =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

function molecularIris(molecular, ageDays) {
  const tigerEyeCopies = dosageOf(molecular, 'SLC24A5_TE1') + dosageOf(molecular, 'SLC24A5_TE2');
  if (tigerEyeCopies >= 2) {
    return 'tigerEye';
  }
  const cream = dosageOf(molecular, 'SLC45A2_Cr');
  const pearl = dosageOf(molecular, 'SLC45A2_Prl');
  if (cream >= 2 || (cream >= 1 && pearl >= 1)) {
    return 'paleBlueGreen';
  }
  if (dosageOf(molecular, 'SLC36A1_Ch') > 0) {
    return ageDays < 7 ? 'blueGreen' : 'amber';
  }
  return 'brown';
}

const capitalize = value => value[0].toUpperCase() + value.slice(1);

function eyeFromMask(baseIris, saved) {
  const irisMask = saved?.iris ?? 'brown';
  const whiteSector =
    irisMask === 'blue' ? 'fullBlue' : irisMask === 'partBlue' ? 'partBlue' : 'none';
  const visibleIris =
    whiteSector === 'fullBlue'
      ? 'blue'
      : whiteSector === 'partBlue'
        ? `sectoral${capitalize(baseIris)}`
        : baseIris;
  return {
    baseIris,
    visibleIris,
    whiteSector,
    sclera: saved?.sclera ?? 'ordinary',
    maskSources: Array.isArray(saved?.sources) ? [...saved.sources] : [],
  };
}

function skinFromMasks(savedSkin, molecular) {
  const champagne = dosageOf(molecular, 'SLC36A1_Ch') > 0;
  return Object.fromEntries(
    Object.entries(savedSkin ?? {}).map(([cellId, state]) => {
      if (state === 'pink' || state === 'partlyPink') {
        return [cellId, state];
      }
      if (state === 'mottled') {
        return [cellId, champagne ? 'mottledFreckled' : 'mottled'];
      }
      return [cellId, champagne ? 'freckledDark' : 'dark'];
    }),
  );
}

/** Resolve anatomy from molecular state and the already-saved local masks. */
export function resolveLocalPigmentAnatomy({ molecular, savedMaskAnatomy, ageDays } = {}) {
  const savedMasks = cloneJson(savedMaskAnatomy ?? { eyes: {}, skin: {}, hooves: {} });
  const safeAgeDays = sanitizeAgeDays(ageDays);
  const baseIris = molecularIris(molecular, safeAgeDays);
  return {
    anatomyVersion: localPigmentAnatomyVersion,
    ageDays: safeAgeDays,
    eyes: {
      left: eyeFromMask(baseIris, savedMasks.eyes?.left),
      right: eyeFromMask(baseIris, savedMasks.eyes?.right),
    },
    skin: skinFromMasks(savedMasks.skin, molecular),
    hooves: cloneJson(savedMasks.hooves ?? {}),
    savedMasks,
  };
}
