/**
 * appearanceLocalPigmentAnatomy.mjs
 *
 * Equoria-8xxnf.15: dark, pure left/right eye, local skin, and per-hoof
 * phenotype resolution. Molecular iris/skin effects layer under the permanent
 * local masks developed by .13/.14. Gray never changes underlying skin.
 * Appearance only; no sight, hearing, disease, or other health effects.
 */

import { readIrisBackgroundBlock } from './appearanceDetailReaders.mjs';

export const localPigmentAnatomyVersion = 1;

const cloneJson = value => JSON.parse(JSON.stringify(value));
const dosageOf = (molecular, variantId) => {
  const value = molecular?.dosages?.[variantId];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
};
const sanitizeAgeDays = value =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

// Double Cream and expressed Cream/Pearl give a double-dilute iris. Only
// the molecular resolver can establish the compound from opposite copies.
function hasDoubleCreamEffect(dilutions) {
  const doubleCream = (dilutions?.cream?.copies ?? 0) >= 2;
  const creamPearlTrans =
    (dilutions?.cream?.copies ?? 0) >= 1 &&
    dilutions?.pearl?.expression === 'expressed' &&
    dilutions?.pearl?.compoundWithCream === 'trans';
  return doubleCream || creamPearlTrans;
}

// Two Snowdrops, or one opposite a Sunshine. The molecular resolver alone reads
// the phase, and calls Snowdrop expressed only in those two cases.
function hasSnowdropEffect(limitedCalls) {
  return limitedCalls?.snowdrop?.expression === 'expressed';
}

const hasTwoPearls = dilutions => (dilutions?.pearl?.copies ?? 0) >= 2;

/**
 * Pale skin. How sure each case is (Equoria-yn6py):
 *   - double Cream, Cream/Pearl in trans, two Pearls: sourced;
 *   - two Snowdrops: PROVISIONAL. A cream-like coat is published, the skin is not;
 *   - Snowdrop/Sunshine in trans: a GAME RULE, no such horse is described.
 *     Sunshine stays research-only (q408); alone it changes no skin here.
 */
function hasPaleSkin(interpretation) {
  return (
    hasDoubleCreamEffect(interpretation?.dilutions) ||
    hasTwoPearls(interpretation?.dilutions) ||
    hasSnowdropEffect(interpretation?.limitedCalls)
  );
}

const ordinaryIrisSteps = Object.freeze([
  'darkBrown',
  'brown',
  'lightBrown',
  'hazel',
  'amber',
  'green',
  'blueGreen',
  'blue',
  'paleBlue',
]);
const ordinaryIrisCuts = Object.freeze([-2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5, 4.5]);

function ordinaryIris(irisBackgroundBlock) {
  const read = readIrisBackgroundBlock(irisBackgroundBlock);
  if (read.state !== 'current') {
    return 'brown';
  }
  const hue = read.block.breedingValues.hue + read.block.residuals.hue;
  return ordinaryIrisSteps[ordinaryIrisCuts.filter(cut => hue >= cut).length];
}

/**
 * The iris a genotype decides, or the horse's ordinary color. How sure
 * (Equoria-yn6py): the Snowdrop color is a PROVISIONAL game mapping by likeness
 * to double Cream, no source found reports it; lightBrown for two Pearls is a
 * game approximation of the published "amber or tan". Champagne stays amber
 * (Q-DESK-1110), also with two Pearls. Tiger Eye (Equoria-zmlf9, Mack and others
 * 2017): two TE2 is PROVISIONAL, the one known horse was blue-eyed and also had
 * one Cream; Tiger Eye above two Creams and Champagne is a game rule.
 */
function molecularIris(molecular, interpretation, ordinaryBackground) {
  const iris = interpretation?.iris;
  const tigerEye =
    (iris?.tigerEye1?.copies ?? 0) >= 2 ||
    (iris?.tigerEye2?.copies ?? 0) >= 2 ||
    iris?.compoundPhase === 'trans';
  if (tigerEye) {
    return 'tigerEye';
  }
  if (
    hasDoubleCreamEffect(interpretation?.dilutions) ||
    hasSnowdropEffect(interpretation?.limitedCalls)
  ) {
    return 'paleBlueGreen';
  }
  if (dosageOf(molecular, 'SLC36A1_Ch') > 0) {
    return 'amber';
  }
  if (hasTwoPearls(interpretation?.dilutions)) {
    return 'lightBrown';
  }
  return ordinaryBackground;
}

const capitalize = value => value[0].toUpperCase() + value.slice(1);

function eyeFromMask(baseIris, saved, irisPigmentation) {
  const irisMask = saved?.iris ?? 'brown';
  const whiteSector =
    irisMask === 'blue' ? 'fullBlue' : irisMask === 'partBlue' ? 'partBlue' : 'none';
  const visibleIris =
    whiteSector === 'fullBlue'
      ? 'blue'
      : whiteSector === 'partBlue'
        ? `sectoral${capitalize(baseIris)}`
        : baseIris;
  const eye = {
    baseIris,
    visibleIris,
    whiteSector,
    sclera: saved?.sclera ?? 'ordinary',
    maskSources: Array.isArray(saved?.sources) ? [...saved.sources] : [],
  };
  if (irisPigmentation !== null) {
    eye.irisPigmentation = irisPigmentation;
  }
  return eye;
}

function irisPigmentationOf(pigmentVector) {
  const value = pigmentVector?.birth?.iris?.pigmentation;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : null;
}

function skinFromMasks(savedSkin, molecular, paleSkin) {
  const champagne = dosageOf(molecular, 'SLC36A1_Ch') > 0;
  const baseTone = paleSkin ? 'pale' : 'dark';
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
  pigmentVector,
  irisBackgroundBlock,
  savedMaskAnatomy,
  ageDays,
} = {}) {
  const savedMasks = cloneJson(savedMaskAnatomy ?? { eyes: {}, skin: {}, hooves: {} });
  const safeAgeDays = sanitizeAgeDays(ageDays);
  const baseIris = molecularIris(molecular, interpretation, ordinaryIris(irisBackgroundBlock));
  const irisPigmentation = irisPigmentationOf(pigmentVector);
  return {
    anatomyVersion: localPigmentAnatomyVersion,
    ageDays: safeAgeDays,
    eyes: {
      left: eyeFromMask(baseIris, savedMasks.eyes?.left, irisPigmentation),
      right: eyeFromMask(baseIris, savedMasks.eyes?.right, irisPigmentation),
    },
    skin: skinFromMasks(savedMasks.skin, molecular, hasPaleSkin(interpretation)),
    hooves: cloneJson(savedMasks.hooves ?? {}),
    savedMasks,
  };
}
