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

import { legacyAgoutiBands, tendencyMax, tendencyMin } from './appearanceTendencyModel.mjs';

export const bayProfileClassifierVersion = 'bay-profile-v1';

/** Default quantitative expression threshold on the 0-1000 tendency scale (midpoint). */
export const quantitativeModifierThreshold = 500;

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
  if (!active) {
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
 * Build the multidimensional `BayAppearanceProfile` (spec §6.2.1).
 * Sooty/pangare/sun-fade never alter `blackDistribution`.
 *
 * @param {{
 *   bayBlackDistribution?: number,
 *   bodyToneScore?: number,
 *   saturation?: number,
 *   eumelaninDepth?: number,
 *   sootyActive?: boolean,
 *   pangareActive?: boolean,
 *   sunFaded?: boolean,
 * }} input
 */
export function buildBayAppearanceProfile(input = {}) {
  const safe = isPlainObject(input) ? input : {};
  const distributionScore = clampScore(safe.bayBlackDistribution);
  const bodyToneScore = clampScore(safe.bodyToneScore);
  const saturation = clampScore(safe.saturation);
  const eumelaninDepth = clampScore(safe.eumelaninDepth);

  const blackDistribution = classifyBayBlackDistribution(distributionScore);
  const bodyTone = classifyBayBodyTone(bodyToneScore);
  const blackQuality = classifyBlackPigmentQuality(eumelaninDepth);

  const modifiers = [];
  if (safe.sootyActive === true) {
    modifiers.push('sooty');
  }
  if (safe.pangareActive === true) {
    modifiers.push('pangare');
  }
  if (safe.sunFaded === true || blackQuality === 'faded') {
    modifiers.push('sunFaded');
  }

  let compositeName;
  if (blackDistribution === 'restrictedPoints') {
    compositeName = 'Wild Bay';
  } else if (blackDistribution === 'nearBodyWide') {
    compositeName = 'Sealskin';
  } else if (blackDistribution === 'extendedShading') {
    if (bodyTone === 'honeyGold' || bodyTone === 'golden') {
      compositeName = 'Light Seal Brown';
    } else if (bodyTone === 'mahogany') {
      compositeName = 'Dark Seal Brown';
    } else {
      compositeName = 'Standard Seal Brown';
    }
  } else if (bodyTone === 'honeyGold') {
    compositeName = 'Honey Bay';
  } else if (bodyTone === 'golden') {
    compositeName = 'Golden Bay';
  } else if (bodyTone === 'red') {
    compositeName = saturation >= 700 ? 'Blood Bay' : 'Standard Bay';
  } else if (bodyTone === 'copper') {
    compositeName = 'Copper Bay';
  } else {
    compositeName = 'Mahogany Bay';
  }

  return {
    bodyTone,
    blackDistribution,
    blackQuality,
    modifiers,
    compositeName,
    classifierVersion: bayProfileClassifierVersion,
  };
}

/**
 * Resolve continuous shade name for any of the six color families (`q329`)
 * from continuous pigment axes (0-1000) without fictional `I1-I4` loci.
 *
 * @param {string} familyName
 * @param {{
 *   pheomelaninDepth?: number,
 *   saturation?: number,
 *   eumelaninDepth?: number,
 *   bayProfile?: object | null,
 * }} axes
 * @returns {{ colorName: string, shadeKey: string }}
 */
export function resolveContinuousFamilyShade(familyName, axes = {}) {
  const safeAxes = isPlainObject(axes) ? axes : {};
  const depth = clampScore(safeAxes.pheomelaninDepth);
  const saturation = clampScore(safeAxes.saturation);
  const eumelaninDepth = clampScore(safeAxes.eumelaninDepth);

  if (familyName === 'Bay') {
    const profile =
      safeAxes.bayProfile ??
      buildBayAppearanceProfile({ bodyToneScore: depth, saturation, eumelaninDepth });
    const shadeByName = {
      'Honey Bay': 'honey',
      'Golden Bay': 'light',
      'Standard Bay': 'standard',
      'Blood Bay': 'blood',
      'Copper Bay': 'copper',
      'Mahogany Bay': 'dark',
      'Wild Bay': 'wild',
    };
    const colorName = Object.hasOwn(shadeByName, profile.compositeName)
      ? profile.compositeName
      : 'Standard Bay';
    return { colorName, shadeKey: shadeByName[colorName] };
  }

  if (familyName === 'Seal Brown') {
    const dist = safeAxes.bayProfile?.blackDistribution ?? 'extendedShading';
    if (dist === 'nearBodyWide') {
      return { colorName: 'Sealskin', shadeKey: 'sealskin' };
    }
    if (depth < 350) {
      return { colorName: 'Light Seal Brown', shadeKey: 'light' };
    }
    if (depth >= 700) {
      return { colorName: 'Dark Seal Brown', shadeKey: 'dark' };
    }
    return { colorName: 'Standard Seal Brown', shadeKey: 'standard' };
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
      return { colorName: 'Light Yellow Chestnut', shadeKey: 'light' };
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
    if (classifyBlackPigmentQuality(eumelaninDepth) === 'faded') {
      return { colorName: 'Fading Black', shadeKey: 'faded' };
    }
    return { colorName: 'Nonfading Black', shadeKey: 'standard' };
  }

  return { colorName: familyName, shadeKey: 'standard' };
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
  const isDoubleCream = creamCopies >= 2;
  const hiddenByWhiteOrGrey = safeInput.isWhite === true || safeInput.isGrey === true;
  const baseFamily = typeof safeInput.baseFamily === 'string' ? safeInput.baseFamily : null;

  const sootyScore = safeTendencies ? clampScore(safeTendencies.sooty, 0) : null;
  const flaxenScore = safeTendencies ? clampScore(safeTendencies.flaxen, 0) : null;
  const pangareScore = safeTendencies ? clampScore(safeTendencies.pangare, 0) : null;

  // Sooty (q418: fixed for life) darkens pigmented non-black, non-double-cream coats.
  const canShowSooty = !hiddenByWhiteOrGrey && !isDoubleCream && baseFamily !== 'black';
  const isSooty = canShowSooty && sootyScore !== null && sootyScore >= effectiveThreshold;

  // Flaxen expresses only on chestnut/red-base coats (never bay or black).
  const canShowFlaxen = !hiddenByWhiteOrGrey && !isDoubleCream && baseFamily === 'red';
  const isFlaxen = canShowFlaxen && flaxenScore !== null && flaxenScore >= effectiveThreshold;

  // Pangaré expresses on non-black, non-double-cream pigmented coats.
  const canShowPangare = !hiddenByWhiteOrGrey && !isDoubleCream && baseFamily !== 'black';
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
      sooty: intensityBandForScore(sootyScore ?? 0, isSooty),
      flaxen: intensityBandForScore(flaxenScore ?? 0, isFlaxen),
      pangare: intensityBandForScore(pangareScore ?? 0, hasPangare),
    },
    labels,
    codes,
  };
}
