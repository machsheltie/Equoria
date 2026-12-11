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

/**
 * Base iris from the molecular resolver's own interpretation, so phase is read
 * in one place. A TE1/TE2 pair shows tiger eye only when homozygous or in trans;
 * cream plus pearl shows pale eyes only in trans (the resolver calls a cis pair
 * a carrier). With no interpretation, or with phase unknown, no compound effect
 * is applied: an unknown phase is never guessed into an eye colour.
 */
function molecularIris(molecular, interpretation, ageDays) {
  const iris = interpretation?.iris;
  const dilutions = interpretation?.dilutions;
  const tigerEye =
    (iris?.tigerEye1?.copies ?? 0) >= 2 ||
    (iris?.tigerEye2?.copies ?? 0) >= 2 ||
    iris?.compoundPhase === 'trans';
  if (tigerEye) {
    return 'tigerEye';
  }
  const doubleCream = (dilutions?.cream?.copies ?? 0) >= 2;
  const creamPearlTrans =
    (dilutions?.cream?.copies ?? 0) >= 1 &&
    dilutions?.pearl?.expression === 'expressed' &&
    dilutions?.pearl?.compoundWithCream === 'trans';
  if (doubleCream || creamPearlTrans) {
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

/**
 * Resolve anatomy from the saved local masks, the molecular resolver's
 * interpretation (phase-aware iris), and the dosage input (champagne).
 */
export function resolveLocalPigmentAnatomy({
  molecular,
  interpretation,
  savedMaskAnatomy,
  ageDays,
} = {}) {
  const savedMasks = cloneJson(savedMaskAnatomy ?? { eyes: {}, skin: {}, hooves: {} });
  const safeAgeDays = sanitizeAgeDays(ageDays);
  const baseIris = molecularIris(molecular, interpretation, safeAgeDays);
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
