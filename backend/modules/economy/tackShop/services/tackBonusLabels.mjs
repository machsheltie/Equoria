/**
 * Tack bonus policy and labels (economy / tackShop): the points a saddle,
 * harness, bridle, halter or lead rope scores, the driving-discipline list, and
 * the player-facing words for a bonus and an item category. Split out of
 * tackInventory.mjs (Equoria-994lp) so the catalogue file keeps room to grow.
 * The rulings behind these numbers are recorded in tackInventory.mjs.
 */

/** Points for each discipline saddle, harness or bridle in its own discipline. */
export const disciplineTackPoints = 5;
/** Points for each All Purpose saddle, harness or bridle where it counts. */
export const allPurposeTackPoints = 2;

/**
 * The four driving disciplines: they wear a harness in the saddle place, and
 * only a harness counts there (owner ruling 2026-12-08, Q-DESK-529 C).
 */
export const drivingDisciplines = Object.freeze([
  'Combined Driving',
  'Fine Harness',
  'Harness Racing',
  'Pleasure Driving',
]);

/**
 * The word in a halter's or lead rope's `disciplines` list that makes it Show
 * tack for Conformation Shows (+5). It is not one of the 24 ridden disciplines,
 * so the ridden score never matches it.
 */
export const conformationTackDiscipline = 'Conformation';

/**
 * The player-facing bonus label for a saddle, harness or bridle, derived from
 * the same disciplines list the score reads, so the shop, the crafted item and
 * the inventory say what the score really does with it.
 *
 * @param {string[]} disciplines - The item's disciplines ([] = All Purpose).
 * @param {{ allPurpose?: boolean }} [options] - allPurpose: an All Purpose item
 *   made for the listed disciplines only (the All Purpose Harness).
 * @returns {string} '+2 all disciplines', '+5 in A, B and C shows' or
 *   '+2 in A and B shows'.
 */
export function tackBonusLabel(disciplines, { allPurpose = false } = {}) {
  if (disciplines.length === 0) {
    return `+${allPurposeTackPoints} all disciplines`;
  }
  const names =
    disciplines.length === 1
      ? disciplines[0]
      : `${disciplines.slice(0, -1).join(', ')} and ${disciplines[disciplines.length - 1]}`;
  return `+${allPurpose ? allPurposeTackPoints : disciplineTackPoints} in ${names} shows`;
}

/**
 * The bonus label for a halter or lead rope (owner ruling 2026-12-08,
 * Q-DESK-531 B: "+5 presentation in Conformation Shows"; a Basic Halter's +2
 * in the same words).
 *
 * @param {string[]} disciplines - [conformationTackDiscipline] for Show tack, [] for basic.
 * @returns {string}
 */
export function conformationTackBonusLabel(disciplines) {
  const points = disciplines.length === 0 ? allPurposeTackPoints : disciplineTackPoints;
  return `+${points} presentation in Conformation Shows`;
}

/**
 * An item category as a word (Equoria-no441, owner rulings 2026-10-28
 * q164/q165: players read names, not stored codes). Accepts either spelling of
 * a two-word category (saddlePad, or the legacy saddle_pad that rows written
 * before 20261030110000_tack_trainer_values_camelcase held); an unknown one
 * reads "Tack".
 * Matches frontend/src/lib/tackLabels.ts.
 */
const tackCategoryWords = Object.freeze({
  saddle: 'Saddle',
  bridle: 'Bridle',
  halter: 'Halter',
  leadRope: 'Lead Rope',
  saddlePad: 'Saddle Pad',
  legWraps: 'Leg Wraps',
  reins: 'Reins',
  girth: 'Girth',
  breastplate: 'Breastplate',
  decorative: 'Decorative',
  feed: 'Feed',
  grooming: 'Grooming',
  herb: 'Herb',
});

/**
 * Whether a category is horse tack: the words above (not feed, grooming or herbs) plus the crafted blanket. Either
 * spelling of a two-word category counts, as for the label.
 * @param {unknown} category
 * @returns {boolean}
 */
export function isTackCategory(category) {
  if (typeof category !== 'string') {
    return false;
  }
  const key = category.trim().replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
  // Feed keeps its word for the inventory page but is not tack: it goes to the horse by its own
  // path (horse.equippedFeedType), never into Horse.tack (Equoria-e31ko.1, Codex round-1211b M1).
  // A grooming product is used on a horse, never worn (Equoria-ool9i), and an herb is given with
  // a feeding or as a treat (Equoria-t4ekc.1).
  if (key === 'feed' || key === 'grooming' || key === 'herb') {
    return false;
  }
  return key === 'blanket' || Object.hasOwn(tackCategoryWords, key);
}

export function tackCategoryLabel(category) {
  if (typeof category !== 'string') {
    return 'Tack';
  }
  const key = category.trim().replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
  return Object.hasOwn(tackCategoryWords, key) ? tackCategoryWords[key] : 'Tack';
}

/** An inventory or catalogue item with its category's word beside the code. */
export function withCategoryLabel(item) {
  return { ...item, categoryLabel: tackCategoryLabel(item?.category) };
}
