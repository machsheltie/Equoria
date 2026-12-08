/**
 * tackScoring.mjs (Equoria-k1p62.2)
 *
 * How a horse's tack scores in a ridden discipline show. Owner decision A and
 * decision D (Stacey, 2026-10-23, epic Equoria-k1p62; the competition bible
 * left tack values OPEN):
 *   - only the saddle and bridle slots carry a score bonus, one of each;
 *   - discipline tack gives +5 each, ONLY in its own discipline (0 in any other);
 *   - All Purpose tack gives +2 each, in any discipline;
 *   - flat score points, not a percent, so tack adds at most +10;
 *   - decorations never score in a discipline show (parade presentation only).
 *
 * An item's own disciplines come from its definition: the tack shop
 * catalogue's `disciplines` list, or a crafted item's recipe. An empty list
 * means All Purpose. Each discipline item is for exactly one discipline (owner
 * ruling q02, 2026-10-23). The item in the slot decides: no per-item number is stored or
 * read (the old `numericBonus` and the `saddleBonus` / `bridleBonus` mirrors were
 * retired, Equoria-lsudd; a mirror still stored on an older horse is ignored).
 *
 * Owner rulings 2026-12-08 (Equoria-2ioxx):
 *   - Q-DESK-529 C: in the four driving disciplines only a harness counts in
 *     the saddle place, so the All Purpose Saddle adds nothing there; the All
 *     Purpose Harness (an All Purpose item made for the four driving
 *     disciplines) adds +2 in each of them; the All Purpose Bridle keeps +2.
 *   - Q-DESK-530 / Q-DESK-531 B: in a Conformation Show the halter and lead
 *     rope places count instead, as strong as regular tack: Show tack (marked
 *     `conformationTackDiscipline`) +5 each, a Basic Halter (empty list) +2;
 *     flat points, at most +10 (conformationTackPoints).
 */

import {
  allPurposeTackPoints,
  conformationTackDiscipline,
  disciplineTackPoints,
  drivingDisciplines,
  tackBonusLabel,
  tackCatalogItems,
} from '../../economy/index.mjs';
import { craftedItemRecipes } from '../../crafting/index.mjs';
import { isKnownDiscipline } from './disciplineRules.mjs';

export { allPurposeTackPoints, disciplineTackPoints, tackBonusLabel };

/** The Horse.tack slots that score in a ridden or driving show, one item each. */
const scoringTackSlots = Object.freeze(['saddle', 'bridle']);

/** The Horse.tack slots that score in a Conformation Show, one item each. */
const conformationTackSlots = Object.freeze(['halter', 'leadRope']);

const drivingDisciplineSet = new Set(drivingDisciplines);

const disciplinesOf = definition =>
  Array.isArray(definition.disciplines) ? definition.disciplines : [];

/**
 * The catalogue item or crafted recipe stored in a slot, or null.
 *
 * @param {string} slot - A Horse.tack key ('saddle', 'halter', ...).
 * @param {unknown} itemId
 * @returns {object|null}
 */
function slotItemDefinition(slot, itemId) {
  if (typeof itemId !== 'string') {
    return null;
  }
  return (
    tackCatalogItems(slot).find(item => item.id === itemId) ??
    craftedItemRecipes(slot).find(r => r.result === itemId) ??
    null
  );
}

/**
 * One item's points where its show is judged: an empty list is All Purpose
 * (+2 anywhere); otherwise it counts only in a listed discipline, +2 for an
 * All Purpose item made for those disciplines and +5 for discipline tack.
 */
function itemPointsIn(definition, discipline) {
  const own = disciplinesOf(definition);
  if (own.length === 0) {
    return allPurposeTackPoints;
  }
  if (!own.includes(discipline)) {
    return 0;
  }
  return definition.allPurpose === true ? allPurposeTackPoints : disciplineTackPoints;
}

/**
 * The disciplines an item in a scoring slot was made for.
 *
 * @param {string} slot - 'saddle' or 'bridle'.
 * @param {unknown} itemId - The id stored in Horse.tack[slot].
 * @returns {string[]|null} Its disciplines ([] = All Purpose), or null when the
 *   slot does not score or the id is not a saddle/bridle of that slot.
 */
export function tackItemDisciplines(slot, itemId) {
  if (!scoringTackSlots.includes(slot)) {
    return null;
  }
  const definition = slotItemDefinition(slot, itemId);
  return definition ? disciplinesOf(definition) : null;
}

/**
 * The flat tack points a horse earns in a ridden discipline show.
 *
 * @param {unknown} tack - Horse.tack (JSONB): { saddle?: id, bridle?: id, ... }.
 * @param {string} discipline - The show's discipline.
 * @returns {number} 0..10; 0 outside the 24 competition disciplines.
 */
export function tackPoints(tack, discipline) {
  if (
    !isKnownDiscipline(discipline) ||
    tack === null ||
    typeof tack !== 'object' ||
    Array.isArray(tack)
  ) {
    return 0;
  }
  let points = 0;
  for (const slot of scoringTackSlots) {
    const definition = slotItemDefinition(slot, tack[slot]);
    if (definition === null) {
      continue;
    }
    // Q-DESK-529 C: a driving discipline counts only a harness in the saddle place.
    if (slot === 'saddle' && drivingDisciplineSet.has(discipline) && definition.harness !== true) {
      continue;
    }
    points += itemPointsIn(definition, discipline);
  }
  return points;
}

/**
 * The flat tack points a horse earns in a Conformation Show (owner rulings
 * 2026-12-08, Q-DESK-530 and Q-DESK-531 B): the Show Halter and the Show Lead
 * Rope +5 each, a Basic Halter +2. Saddles, bridles and decorations add nothing.
 *
 * @param {unknown} tack - Horse.tack (JSONB): { halter?: id, leadRope?: id, ... }.
 * @returns {number} 0..10.
 */
export function conformationTackPoints(tack) {
  if (tack === null || typeof tack !== 'object' || Array.isArray(tack)) {
    return 0;
  }
  let points = 0;
  for (const slot of conformationTackSlots) {
    const definition = slotItemDefinition(slot, tack[slot]);
    if (definition !== null) {
      points += itemPointsIn(definition, conformationTackDiscipline);
    }
  }
  return points;
}
