/**
 * Coat shade selection (split out of phenotypeCalculationService.mjs, Equoria-de7ts).
 *
 * A breed's shadeBias maps each color to { shade: weight }. A new horse's shade is
 * rolled by those weights (owner ruling q277, 2026-10-29: every breed); without a
 * roll the shade comes from the genotype hash (deterministic).
 */

/**
 * Turn a shadeBias weight map into integer slot counts, in the map's own order.
 * Weights are scaled to 10 slots (0.1 precision) so that, e.g.
 * { dark: 0.3, light: 0.3, standard: 0.4 } is 3 dark, 3 light and 4 standard.
 *
 * Equoria-5okvg: a map with a weight under 0.05 (a rare shade) is scaled to
 * 10,000 slots (0.0001 precision) instead, because at 10 slots such a shade
 * could not be rarer than 1 in 10 (Abaga's Fading Black is 0.0216 of its
 * blacks). No breed before then carried such a weight, so no other breed's
 * odds change.
 *
 * @param {Object} shadeObj - { shadeName: probability }
 * @returns {{ shade: string, slots: number }[]}
 */
function shadeSlots(shadeObj) {
  const weights = Object.entries(shadeObj).filter(
    ([, weight]) => typeof weight === 'number' && weight > 0,
  );
  // Equoria-1fyfa: a shade weighted zero (or less, or not a number) gets no
  // slot, so it can never be picked; any positive weight keeps at least one.
  const scale = weights.some(([, weight]) => weight < 0.05) ? 10000 : 10;
  return weights.map(([shade, weight]) => ({
    shade,
    slots: Math.max(1, Math.round(weight * scale)),
  }));
}

/**
 * Select the shade from breed shadeBias for the given colorName: by shadeRng when
 * given (rolled by weight), else by genotypeHash (deterministic).
 *
 * @param {string} colorName
 * @param {Object|null} shadeBias - breed's shadeBias map
 * @param {number} genotypeHash
 * @param {(() => number)|null} [shadeRng]
 * @returns {string} shade string
 */
export function selectShade(colorName, shadeBias, genotypeHash, shadeRng) {
  if (!shadeBias || typeof shadeBias !== 'object') {
    return 'standard';
  }

  const shadeObj = shadeBias[colorName];
  if (!shadeObj || typeof shadeObj !== 'object') {
    return 'standard';
  }

  const slotList = shadeSlots(shadeObj);
  const totalSlots = slotList.reduce((sum, { slots }) => sum + slots, 0);
  if (totalSlots === 0) {
    return 'standard';
  }

  // Equoria-de7ts: a rolled shade follows the weights. The genotype hash cannot:
  // a breed's few common genotypes each fix one shade, so some shades of a color
  // came up almost never (one Bay shade 23 times in ~20,000 Saddlebred bays).
  const index =
    typeof shadeRng === 'function'
      ? Math.min(totalSlots - 1, Math.floor(shadeRng() * totalSlots))
      : genotypeHash % totalSlots;
  let passed = 0;
  for (const { shade, slots } of slotList) {
    passed += slots;
    if (index < passed) {
      return shade;
    }
  }
  return slotList[slotList.length - 1].shade;
}
