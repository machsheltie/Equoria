/**
 * Coat shade selection (split out of phenotypeCalculationService.mjs, Equoria-de7ts).
 *
 * A breed's shadeBias maps each color to { shade: weight }. A new horse's shade is
 * rolled by those weights (owner ruling q277, 2026-10-29: every breed); without a
 * roll the shade comes from the genotype hash (deterministic).
 */

import { shadesReadFrom } from './leopardPattern.mjs';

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
 * Equoria-n67nc: a map whose weights are not all equal and include one that is
 * not a multiple of 0.05 (Guizhou Pony's Golden Bay 0.09) also takes the
 * 10,000-slot scale, because 10 slots cannot hold 0.09 : 0.11 : 0.16. The seed
 * files before then held only multiples of 0.05 (10 slots kept) or maps of
 * equal weights such as 0.167 x 6 (equal at any scale, so left on 10 slots with
 * the exact picks they had), so no other breed's odds change. A map whose weights
 * are all multiples of 0.05 stays on 10 slots and rounds (0.75 : 0.25 becomes 8 : 3
 * slots, 72.7% : 27.3%); a breed that needs such a split exact writes it with a
 * fourth decimal (0.7501 : 0.2499), which takes the fine scale.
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
  const allEqual = weights.every(([, weight]) => weight === weights[0][1]);
  const notFiveHundredths = ([, weight]) => Math.abs(weight * 20 - Math.round(weight * 20)) > 1e-9;
  const fine =
    weights.some(([, weight]) => weight < 0.05) || (!allEqual && weights.some(notFiveHundredths));
  const scale = fine ? 10000 : 10;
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
  return pickShade(colorName, shadeBias, genotypeHash, shadeRng).shade;
}

/**
 * selectShade plus where the roll landed inside the picked shade's own slots
 * (0 up to, not including, 1). One shade can hold two owner names (Dark and Liver
 * Chestnut); the position picks between them without another random draw. It is
 * null when nothing was rolled, and the genotype hash then picks the name.
 *
 * @returns {{ shade: string, within: number|null }}
 */
export function pickShade(colorName, shadeBias, genotypeHash, shadeRng) {
  const plain = { shade: 'standard', within: null };
  if (!shadeBias || typeof shadeBias !== 'object') {
    return plain;
  }

  const shadeObj = shadeBias[colorName] ?? shadeBias[shadesReadFrom[colorName]];
  if (!shadeObj || typeof shadeObj !== 'object') {
    return plain;
  }

  const slotList = shadeSlots(shadeObj);
  const totalSlots = slotList.reduce((sum, { slots }) => sum + slots, 0);
  if (totalSlots === 0) {
    return plain;
  }

  // Equoria-de7ts: a rolled shade follows the weights. The genotype hash cannot:
  // a breed's few common genotypes each fix one shade, so some shades of a color
  // came up almost never (one Bay shade 23 times in ~20,000 Saddlebred bays).
  const rolled = typeof shadeRng === 'function' ? shadeRng() * totalSlots : null;
  const index =
    rolled === null ? genotypeHash % totalSlots : Math.min(totalSlots - 1, Math.floor(rolled));
  let passed = 0;
  for (const { shade, slots } of slotList) {
    if (index < passed + slots) {
      return {
        shade,
        within: rolled === null ? null : Math.min((rolled - passed) / slots, 0.999999),
      };
    }
    passed += slots;
  }
  return { ...plain, shade: slotList[slotList.length - 1].shade };
}
