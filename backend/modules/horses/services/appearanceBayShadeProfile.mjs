/**
 * appearanceBayShadeProfile.mjs
 *
 * Genetics slice 7 (Equoria-8xxnf.3): pure, dark multidimensional
 * `BayAppearanceProfile`, continuous shade-axis classifier (`q329`), and
 * quantitative modifier evaluator (`sooty`, `flaxen`, `pangare`; `q328`/`q418`).
 *
 * Owner rulings enforced:
 *   - q404 / q411 / q440: DARK until explicit Slice 8 cutover.
 *   - q410: STRICTLY appearance-only — zero health or melanoma hooks.
 *   - q325 / q326 / q417 & 2026-11-18 Saddlebred ruling: Wild Bay requires
 *     `restrictedPoints` (0..349); Seal Brown (including Saddlebred seal
 *     brown) requires `extendedShading` (651..850) or `nearBodyWide`
 *     (851..1000). Body tone and sooty/pangare never rewrite black distribution.
 *   - q418: Sooty is fixed for life (`sootyFixedForLife: true`).
 *
 * Pure: no database access, never throws.
 */

import {
  legacyAgoutiBands,
  tendencyExpressionScore,
  tendencyMax,
  tendencyMin,
} from './appearanceTendencyModel.mjs';
import { familyShadeNames } from './coatColorNaming.mjs';

// v2 (Equoria-yi7o2): Seal Brown's Black, Mahogany and Chocolate shades.
// v3 (Equoria-jrqpy): near-body-wide black takes the six Seal Brown names.
export const bayProfileClassifierVersion = 'bay-profile-v3';

/** Default quantitative expression threshold on the 0-1000 tendency scale (midpoint). */
export const quantitativeModifierThreshold = tendencyExpressionScore;

const neutralTendencyValue = 500;
const nearBodyWideMin = 851;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function clampScore(value, fallback = neutralTendencyValue) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.round(Math.min(tendencyMax, Math.max(tendencyMin, value)));
}

function readOptionalScore(obj, key) {
  if (!obj || !Object.hasOwn(obj, key)) {
    return null;
  }
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(Math.min(tendencyMax, Math.max(tendencyMin, value)));
}

/**
 * Classify `bayBlackDistribution` (0-1000) into the canonical four-class
 * multidimensional distribution axis (Master spec §6.2.1 & Slice 4 bands).
 *
 * @param {number} bayBlackDistribution
 * @returns {'restrictedPoints' | 'standardPoints' | 'extendedShading' | 'nearBodyWide'}
 */
export function classifyBayBlackDistribution(bayBlackDistribution) {
  const score = clampScore(bayBlackDistribution);
  if (score <= legacyAgoutiBands['A+'][1]) {
    return 'restrictedPoints';
  }
  if (score <= legacyAgoutiBands.A[1]) {
    return 'standardPoints';
  }
  if (score < nearBodyWideMin) {
    return 'extendedShading';
  }
  return 'nearBodyWide';
}

/**
 * Classify continuous bay body tone (pheomelanin depth 0-1000).
 * Orthogonal to `blackDistribution` (spec §6.2.1).
 *
 * @param {number} bodyToneScore
 * @returns {'honeyGold' | 'golden' | 'red' | 'copper' | 'mahogany'}
 */
export function classifyBayBodyTone(bodyToneScore) {
  const score = clampScore(bodyToneScore);
  if (score < 200) {
    return 'honeyGold';
  }
  if (score < 400) {
    return 'golden';
  }
  if (score < 600) {
    return 'red';
  }
  if (score < 800) {
    return 'copper';
  }
  return 'mahogany';
}

/**
 * Classify black pigment quality (`faded`, `soft`, `dense`) from eumelanin depth.
 *
 * @param {number} eumelaninDepth
 * @returns {'faded' | 'soft' | 'dense'}
 */
export function classifyBlackPigmentQuality(eumelaninDepth) {
  const score = clampScore(eumelaninDepth);
  if (score < 300) {
    return 'faded';
  }
  if (score < 700) {
    return 'soft';
  }
  return 'dense';
}

function intensityBandForScore(score, active) {
  if (!active || score === null) {
    return 'none';
  }
  if (score < 650) {
    return 'subtle';
  }
  if (score < 825) {
    return 'moderate';
  }
  return 'strong';
}

/**
 * Single source of truth for Bay / Seal Brown composite naming & shade key.
 *
 * Seal Brown has six shades (owner 2026-12-08, Equoria-yi7o2; 2026-12-23,
 * Q-DESK-1084). Black distribution alone decides that a horse is seal brown;
 * within extended shading and near-body-wide black alike, body tone, saturation
 * and black-pigment depth pick the shade:
 *   - honey/golden body: Light Seal Brown;
 *   - red/copper body: Chocolate Seal Brown when the color is dull (saturation
 *     below 300), else Standard Seal Brown;
 *   - mahogany body: Black Seal Brown when the black pigment is dense
 *     (eumelanin depth 700+), else Mahogany Seal Brown when the color is rich
 *     (saturation 700+, the Blood Bay cut), else Dark Seal Brown.
 * Black-pigment depth is read raw, before sun fade, so sun fade still changes
 * black quality only, never the name.
 */
function bayCompositeFromClasses(blackDistribution, bodyTone, saturation, eumelaninDepth) {
  if (blackDistribution === 'restrictedPoints') {
    return { colorName: 'Wild Bay', shadeKey: 'wild' };
  }
  if (blackDistribution === 'extendedShading' || blackDistribution === 'nearBodyWide') {
    if (bodyTone === 'honeyGold' || bodyTone === 'golden') {
      return { colorName: 'Light Seal Brown', shadeKey: 'light' };
    }
    if (bodyTone === 'mahogany') {
      if (classifyBlackPigmentQuality(eumelaninDepth) === 'dense') {
        return { colorName: 'Black Seal Brown', shadeKey: 'black' };
      }
      if (saturation >= 700) {
        return { colorName: 'Mahogany Seal Brown', shadeKey: 'mahogany' };
      }
      return { colorName: 'Dark Seal Brown', shadeKey: 'dark' };
    }
    if (saturation < 300) {
      return { colorName: 'Chocolate Seal Brown', shadeKey: 'chocolate' };
    }
    return { colorName: 'Standard Seal Brown', shadeKey: 'standard' };
  }
  if (bodyTone === 'honeyGold') {
    return { colorName: 'Honey Bay', shadeKey: 'honey' };
  }
  if (bodyTone === 'golden') {
    return { colorName: 'Golden Bay', shadeKey: 'light' };
  }
  if (bodyTone === 'red') {
    return saturation >= 700
      ? { colorName: 'Blood Bay', shadeKey: 'blood' }
      : { colorName: 'Standard Bay', shadeKey: 'standard' };
  }
  if (bodyTone === 'copper') {
    return { colorName: 'Copper Bay', shadeKey: 'copper' };
  }
  return { colorName: 'Mahogany Bay', shadeKey: 'dark' };
}

/**
 * Build the multidimensional `BayAppearanceProfile` (spec §6.2.1).
 * Sooty/pangare/sun-fade never alter `blackDistribution`.
 * Explicit `sunFaded: false` is respected without coupling `blackQuality`;
 * `sunFaded: true` bleaches black quality to `faded` (Equoria-8xxnf.9).
 */
export function buildBayAppearanceProfile(input = {}) {
  const safe = isPlainObject(input) ? input : {};
  const distributionScore = clampScore(safe.bayBlackDistribution);
  const bodyToneScore = clampScore(safe.bodyToneScore);
  const saturation = clampScore(safe.saturation);
  const eumelaninDepth = clampScore(safe.eumelaninDepth);

  const blackDistribution = classifyBayBlackDistribution(distributionScore);
  const bodyTone = classifyBayBodyTone(bodyToneScore);
  const blackQuality =
    safe.sunFaded === true ? 'faded' : classifyBlackPigmentQuality(eumelaninDepth);

  const modifiers = [];
  if (safe.sootyActive === true) {
    modifiers.push('sooty');
  }
  if (safe.pangareActive === true) {
    modifiers.push('pangare');
  }
  if (safe.sunFaded === true || (safe.sunFaded === undefined && blackQuality === 'faded')) {
    modifiers.push('sunFaded');
  }

  const { colorName: compositeName } = bayCompositeFromClasses(
    blackDistribution,
    bodyTone,
    saturation,
    eumelaninDepth,
  );

  return {
    bodyTone,
    blackDistribution,
    blackQuality,
    modifiers,
    compositeName,
    classifierVersion: bayProfileClassifierVersion,
  };
}

const shadeKeyByBayComposite = Object.freeze({
  'Wild Bay': 'wild',
  'Honey Bay': 'honey',
  'Golden Bay': 'light',
  'Standard Bay': 'standard',
  'Blood Bay': 'blood',
  'Copper Bay': 'copper',
  'Mahogany Bay': 'dark',
  'Light Seal Brown': 'light',
  'Standard Seal Brown': 'standard',
  'Dark Seal Brown': 'dark',
  'Chocolate Seal Brown': 'chocolate',
  'Mahogany Seal Brown': 'mahogany',
  'Black Seal Brown': 'black',
});

/**
 * Resolve continuous shade name for any of the six color families (`q329`)
 * from continuous pigment axes (0-1000) without fictional `I1-I4` loci.
 * Shares exact thresholds with `buildBayAppearanceProfile` so `baseColorName`
 * and `bayAppearanceProfile.compositeName` can never contradict.
 */
export function resolveContinuousFamilyShade(familyName, axes = {}) {
  const safeAxes = isPlainObject(axes) ? axes : {};
  const depth = clampScore(safeAxes.pheomelaninDepth);
  const saturation = clampScore(safeAxes.saturation);
  const eumelaninDepth = clampScore(safeAxes.eumelaninDepth);

  if (familyName === 'Bay' || familyName === 'Seal Brown') {
    if (
      isPlainObject(safeAxes.bayProfile) &&
      typeof safeAxes.bayProfile.compositeName === 'string' &&
      Object.hasOwn(shadeKeyByBayComposite, safeAxes.bayProfile.compositeName)
    ) {
      const colorName = safeAxes.bayProfile.compositeName;
      return { colorName, shadeKey: shadeKeyByBayComposite[colorName] };
    }
    const defaultDist = familyName === 'Seal Brown' ? 'extendedShading' : 'standardPoints';
    return bayCompositeFromClasses(
      defaultDist,
      classifyBayBodyTone(depth),
      saturation,
      eumelaninDepth,
    );
  }

  if (familyName === 'Palomino') {
    if (depth < 200) {
      return { colorName: 'Isabella Palomino', shadeKey: 'isabella' };
    }
    if (depth < 400) {
      return { colorName: 'Light Palomino', shadeKey: 'light' };
    }
    if (depth < 600) {
      return { colorName: 'Classic Palomino', shadeKey: 'standard' };
    }
    if (depth < 750) {
      return { colorName: 'Golden Palomino', shadeKey: 'golden' };
    }
    if (depth < 900) {
      return { colorName: 'Dark Palomino', shadeKey: 'dark' };
    }
    return { colorName: 'Chocolate Palomino', shadeKey: 'chocolate' };
  }

  if (familyName === 'Buckskin') {
    if (depth < 200) {
      return { colorName: 'Buttermilk Buckskin', shadeKey: 'cream' };
    }
    if (depth < 500) {
      return { colorName: 'Classic Buckskin', shadeKey: 'standard' };
    }
    if (depth < 750) {
      return { colorName: 'Golden Buckskin', shadeKey: 'golden' };
    }
    return { colorName: 'Copper Buckskin', shadeKey: 'copper' };
  }

  if (familyName === 'Chestnut') {
    if (depth < 200) {
      return { colorName: 'Light Chestnut', shadeKey: 'light' };
    }
    if (depth < 400) {
      return { colorName: 'Golden Chestnut', shadeKey: 'golden' };
    }
    if (depth < 600) {
      return { colorName: 'Standard Chestnut', shadeKey: 'standard' };
    }
    if (depth < 750) {
      return { colorName: 'Red Chestnut', shadeKey: 'medium' };
    }
    if (depth < 900) {
      return { colorName: 'Dark Chestnut', shadeKey: 'dark' };
    }
    return { colorName: 'Liver Chestnut', shadeKey: 'dark' };
  }

  if (familyName === 'Black') {
    // Equoria-8xxnf.9: an expressed sun-fade liability fades the black too.
    if (safeAxes.sunFaded === true || classifyBlackPigmentQuality(eumelaninDepth) === 'faded') {
      return { colorName: 'Fading Black', shadeKey: 'faded' };
    }
    return { colorName: 'Nonfading Black', shadeKey: 'standard' };
  }

  return { colorName: familyName, shadeKey: 'standard' };
}

/**
 * Each family's shade keys, palest to darkest. Bay's `wild` is left out: it comes
 * from black spread, so a horse is never moved to or from it.
 */
const familyShadeLadders = Object.freeze({
  Bay: ['honey', 'light', 'standard', 'blood', 'copper', 'dark'],
  Chestnut: ['light', 'golden', 'standard', 'medium', 'dark'],
  Palomino: ['isabella', 'light', 'standard', 'golden', 'dark', 'chocolate'],
  Buckskin: ['cream', 'standard', 'golden', 'copper'],
  'Seal Brown': ['light', 'standard', 'chocolate', 'dark', 'mahogany', 'black'],
  Black: ['faded', 'standard'],
});

/** Breed-table shade words that carry the same name as a ladder key. */
const familyShadeAliases = Object.freeze({
  Palomino: { classic: 'standard', pale: 'light', copper: 'dark' },
  Buckskin: { burnished: 'standard' },
});

/**
 * Keep an inherited family shade inside what the breed gives (Equoria-8xxnf.35).
 * When the breed's own weights for the family give `resolved.shadeKey` nothing, the
 * nearest key they do weigh takes its place: on a tie the one nearer `standard`,
 * then the paler one. Returns `resolved` itself when nothing has to move.
 *
 * @param {string} familyName
 * @param {{ colorName: string, shadeKey: string }} resolved
 * @param {Object|null} shadeBias - the breed's shadeBias map
 * @returns {{ colorName: string, shadeKey: string }}
 */
export function nearestBreedFamilyShade(familyName, resolved, shadeBias) {
  const weights = shadeBias?.[familyName];
  const ladder = familyShadeLadders[familyName];
  const from = ladder?.indexOf(resolved.shadeKey) ?? -1;
  if (!isPlainObject(weights) || from < 0) {
    return resolved;
  }
  const aliases = familyShadeAliases[familyName] ?? {};
  const weighed = new Set(
    Object.entries(weights)
      .filter(([, weight]) => typeof weight === 'number' && weight > 0)
      .map(([key]) => aliases[key] ?? key),
  );
  if (weighed.has(resolved.shadeKey)) {
    return resolved;
  }
  const standard = ladder.indexOf('standard');
  const [nearest] = ladder
    .filter(key => weighed.has(key))
    .sort((a, b) => {
      const [indexA, indexB] = [ladder.indexOf(a), ladder.indexOf(b)];
      return (
        Math.abs(indexA - from) - Math.abs(indexB - from) ||
        Math.abs(indexA - standard) - Math.abs(indexB - standard) ||
        indexA - indexB
      );
    });
  if (nearest === undefined) {
    return resolved;
  }
  // Dark chestnut holds two names; a horse moved there comes from a paler shade,
  // so it takes the first (Dark), never Liver.
  return { colorName: [familyShadeNames[familyName][nearest]].flat()[0], shadeKey: nearest };
}

/**
 * Evaluate quantitative modifiers (`sooty`, `flaxen`, `pangare`) from
 * `Horse.appearanceTendencies` (q328, q418: sooty fixed for life). Never throws.
 */
export function evaluateQuantitativeModifiers(input = {}) {
  const safeInput = isPlainObject(input) ? input : {};
  const safeTendencies = isPlainObject(safeInput.tendencies) ? safeInput.tendencies : null;
  const effectiveThreshold = clampScore(safeInput.threshold, quantitativeModifierThreshold);
  const creamCopies =
    typeof safeInput.creamCopies === 'number' && Number.isFinite(safeInput.creamCopies)
      ? safeInput.creamCopies
      : 0;
  const pearlExpressed = safeInput.pearlExpressed === true;
  const champagnePresent = safeInput.champagnePresent === true;
  const trueDunPresent = safeInput.trueDunPresent === true;
  const snowdropOrSunshineExpressed = safeInput.snowdropOrSunshineExpressed === true;

  // Double cream and pseudo-double-cream (Cr + expressed Prl) wash out visible modifiers.
  const isDoubleOrPseudoCream = creamCopies >= 2 || (creamCopies === 1 && pearlExpressed);
  const hiddenByPattern =
    safeInput.isWhite === true ||
    safeInput.isGrey === true ||
    safeInput.isBrindle === true ||
    safeInput.isAppaloosa === true;
  const baseFamily =
    safeInput.baseFamily === 'red' ||
    safeInput.baseFamily === 'bay' ||
    safeInput.baseFamily === 'black'
      ? safeInput.baseFamily
      : null;

  const sootyScore = readOptionalScore(safeTendencies, 'sooty');
  const flaxenScore = readOptionalScore(safeTendencies, 'flaxen');
  const pangareScore = readOptionalScore(safeTendencies, 'pangare');

  const isPigmentedNonBlack = baseFamily === 'red' || baseFamily === 'bay';

  // Sooty (q418: fixed for life) darkens pigmented non-black, non-double/pseudo-cream coats.
  const canShowSooty = !hiddenByPattern && !isDoubleOrPseudoCream && isPigmentedNonBlack;
  const isSooty = canShowSooty && sootyScore !== null && sootyScore >= effectiveThreshold;

  // Flaxen expresses only on undiluted chestnut/red-base coats (matching Slice 4 isBaseChestnut).
  const isUndilutedRedBase =
    baseFamily === 'red' &&
    creamCopies === 0 &&
    !pearlExpressed &&
    !champagnePresent &&
    !trueDunPresent &&
    !snowdropOrSunshineExpressed;
  const canShowFlaxen = !hiddenByPattern && isUndilutedRedBase;
  const isFlaxen = canShowFlaxen && flaxenScore !== null && flaxenScore >= effectiveThreshold;

  // Pangaré expresses on non-black, non-double/pseudo-cream pigmented coats.
  const canShowPangare = !hiddenByPattern && !isDoubleOrPseudoCream && isPigmentedNonBlack;
  const hasPangare = canShowPangare && pangareScore !== null && pangareScore >= effectiveThreshold;

  const labels = [];
  const codes = [];
  if (isSooty) {
    labels.push('Sooty');
    codes.push('sooty');
  }
  if (isFlaxen) {
    labels.push('Flaxen');
    codes.push('flaxen');
  }
  if (hasPangare) {
    labels.push('Pangaré');
    codes.push('pangare');
  }

  return {
    isSooty,
    isFlaxen,
    hasPangare,
    sootyFixedForLife: true,
    scores: { sooty: sootyScore, flaxen: flaxenScore, pangare: pangareScore },
    intensities: {
      sooty: intensityBandForScore(sootyScore, isSooty),
      flaxen: intensityBandForScore(flaxenScore, isFlaxen),
      pangare: intensityBandForScore(pangareScore, hasPangare),
    },
    labels,
    codes,
  };
}
