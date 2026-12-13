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

// Double Cream and expressed Cream/Pearl dilute both iris and skin. Only
// the molecular resolver can establish the compound from opposite copies.
function hasDoubleCreamEffect(dilutions) {
  const doubleCream = (dilutions?.cream?.copies ?? 0) >= 2;
  const creamPearlTrans =
    (dilutions?.cream?.copies ?? 0) >= 1 &&
    dilutions?.pearl?.expression === 'expressed' &&
    dilutions?.pearl?.compoundWithCream === 'trans';
  return doubleCream || creamPearlTrans;
}

function molecularIris(molecular, iris, paleCream, ageDays) {
  const tigerEye =
    (iris?.tigerEye1?.copies ?? 0) >= 2 ||
    (iris?.tigerEye2?.copies ?? 0) >= 2 ||
    iris?.compoundPhase === 'trans';
  if (tigerEye) {
    return 'tigerEye';
  }
  if (paleCream) {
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

function skinFromMasks(savedSkin, molecular, paleCream) {
  const champagne = dosageOf(molecular, 'SLC36A1_Ch') > 0;
  const baseTone = paleCream ? 'pale' : 'dark';
  const pigmented = champagne ? `freckled${capitalize(baseTone)}` : baseTone;
  return Object.fromEntries(
    Object.entries(savedSkin ?? {}).map(([cellId, state]) => {
      if (state === 'pink' || state === 'partlyPink') {
        return [cellId, state];
      }
      if (state === 'mottled') {
        return [cellId, champagne ? 'mottledFreckled' : 'mottled'];
      }
      return [cellId, pigmented];
    }),
  );
}

/**
 * Resolve anatomy from the saved local masks, the molecular resolver's
 * interpretation (phase-aware iris and skin), and the dosage input (champagne).
 */
export function resolveLocalPigmentAnatomy({
  molecular,
  interpretation,
  savedMaskAnatomy,
  ageDays,
} = {}) {
  const savedMasks = cloneJson(savedMaskAnatomy ?? { eyes: {}, skin: {}, hooves: {} });
  const safeAgeDays = sanitizeAgeDays(ageDays);
  const paleCream = hasDoubleCreamEffect(interpretation?.dilutions);
  const baseIris = molecularIris(molecular, interpretation?.iris, paleCream, safeAgeDays);
  return {
    anatomyVersion: localPigmentAnatomyVersion,
    ageDays: safeAgeDays,
    eyes: {
      left: eyeFromMask(baseIris, savedMasks.eyes?.left),
      right: eyeFromMask(baseIris, savedMasks.eyes?.right),
    },
    skin: skinFromMasks(savedMasks.skin, molecular, paleCream),
    hooves: cloneJson(savedMasks.hooves ?? {}),
    savedMasks,
  };
}
