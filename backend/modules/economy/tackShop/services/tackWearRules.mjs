/**
 * tackWearRules.mjs (economy / tackShop, Equoria-szhht)
 *
 * The rules for wearing tack, read by more than one place:
 *   - tackItemPoints: where an item adds show points and how many, the one
 *     rule the show scorer (competition/rules/tackScoring.mjs) adds up;
 *   - tackCountsIn: the shows where an item counts, from that rule, which the
 *     Tack Shop's discipline filter lists it under;
 *   - tackAgeRefusal: the age limit an item states (the Foal Halter's
 *     `ageRestriction: 2`), which the equip path enforces.
 */

import { DISCIPLINES } from '../../../../constants/schema.mjs';
import {
  allPurposeTackPoints,
  conformationTackDiscipline,
  disciplineTackPoints,
  drivingDisciplines,
  isTackCategory,
} from './tackBonusLabels.mjs';

const allDisciplines = Object.values(DISCIPLINES);

/** The places that score in a ridden or driving show, one item each. */
const riddenScoringPlaces = new Set(['saddle', 'bridle']);
/** The places that score in a Conformation Show, one item each. */
const conformationScoringPlaces = new Set(['halter', 'leadRope']);
const drivingDisciplineSet = new Set(drivingDisciplines);

/**
 * The flat points one tack item earns from the place it is worn in, in a show
 * of `discipline` (a competition discipline, or conformationTackDiscipline for
 * a Conformation Show). competition/rules/tackScoring.mjs adds these up for a
 * horse; the Tack Shop's discipline filter lists an item where they are above
 * 0 (tackCountsIn). Owner rulings 2026-10-23 and 2026-12-08:
 *   - a saddle or bridle counts in ridden and driving shows: an empty
 *     `disciplines` list is All Purpose (+2 anywhere); otherwise only in a listed
 *     discipline, +2 for an All Purpose item made for those (`allPurpose`, the
 *     All Purpose Harness), +5 for discipline tack;
 *   - in the four driving disciplines only a harness counts in the saddle place
 *     (Q-DESK-529 C);
 *   - a halter or lead rope counts only in a Conformation Show (Q-DESK-530,
 *     Q-DESK-531 B), by the same rule: Show tack +5, a Basic Halter +2;
 *   - every other place counts nowhere.
 * The caller checks that `discipline` is a real show; this does not.
 *
 * @param {{ disciplines?: string[], allPurpose?: boolean, harness?: boolean } | null | undefined} definition
 *   A catalogue item or crafting recipe.
 * @param {string} place - The Horse.tack key it is worn in (its category).
 * @param {string} discipline
 * @returns {number}
 */
export function tackItemPoints(definition, place, discipline) {
  if (definition === null || typeof definition !== 'object') {
    return 0;
  }
  const inConformation = discipline === conformationTackDiscipline;
  if (riddenScoringPlaces.has(place)) {
    if (inConformation) {
      return 0;
    }
    if (place === 'saddle' && drivingDisciplineSet.has(discipline) && definition.harness !== true) {
      return 0;
    }
  } else if (!(conformationScoringPlaces.has(place) && inConformation)) {
    return 0;
  }
  const own = Array.isArray(definition.disciplines) ? definition.disciplines : [];
  if (own.length === 0) {
    return allPurposeTackPoints;
  }
  if (!own.includes(discipline)) {
    return 0;
  }
  return definition.allPurpose === true ? allPurposeTackPoints : disciplineTackPoints;
}

/**
 * The shows where a tack item adds points: each competition discipline where
 * tackItemPoints gives it points in its own place, then conformationTackDiscipline
 * when it counts in Conformation Shows. The Tack Shop's discipline filter lists
 * the item under exactly these (Equoria-szhht); an empty list (Coming soon tack,
 * decorations) means it counts nowhere yet.
 *
 * @param {{ category: string } & object} item - A catalogue item.
 * @returns {string[]}
 */
export function tackCountsIn(item) {
  return [...allDisciplines, conformationTackDiscipline].filter(
    discipline => tackItemPoints(item, item?.category, discipline) > 0,
  );
}

/**
 * Why a horse cannot wear a catalogue item for its age, or null. An item with
 * an `ageRestriction` (the Foal Halter: 2, shown in the shop as "≤ 2 yrs") fits
 * horses of that many game years or fewer, by the live age the other age gates
 * read (liveHorseAgeYears).
 *
 * @param {{ name: string, ageRestriction?: number } | null | undefined} definition
 * @param {number} horseAgeYears - The horse's live age in game years.
 * @returns {string|null}
 */
export function tackAgeRefusal(definition, horseAgeYears) {
  const limit = definition?.ageRestriction;
  if (!Number.isFinite(limit) || horseAgeYears <= limit) {
    return null;
  }
  return `The ${definition.name} only fits horses aged ${limit} or under.`;
}

/**
 * The refusal for putting something that is not horse tack on a horse, or null when it is
 * tack. Only tack goes into `Horse.tack`, which the show scorer reads (Equoria-e31ko.1,
 * design X-02a): a rider's clothing piece or any unknown category is refused.
 *
 * @param {unknown} category - The inventory record's category.
 * @returns {string|null}
 */
export function tackEquipRefusal(category) {
  return isTackCategory(category) ? null : 'That item is not tack and cannot be put on a horse.';
}
