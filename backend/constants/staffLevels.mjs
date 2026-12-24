/**
 * Staff star levels — the ONE level, star count, label and price table for riders,
 * trainers and grooms (Equoria-nawn5).
 *
 * Owner ruling 2026-10-28 (Stacey): riders, trainers and grooms all use the same five
 * levels with stars, so players understand them easily:
 *
 *   Rookie 1 star 100 · Novice 2 stars 200 · Intermediate 3 stars 300 ·
 *   Advanced 4 stars 400 · Expert 5 stars 500
 *
 * Riders and grooms are priced per WEEK (hire charges one week; weekly payday);
 * trainers per training SESSION. The price comes from the level, never a random
 * draw. Riders and grooms start as Rookies and climb by shows completed (owner rulings
 * 2026-10-28, q160/q177; backend/constants/staffGrowth.mjs); a trainer's star level is
 * drawn once, when the game generates it, and never changes.
 *
 * The stored value is `starLevel` on riders, trainers and grooms (migration
 * 20261028120000_staff_star_levels), and it is their only level: riders lost their old
 * skill word with q282, grooms with G4, and trainers with owner ruling 2026-12-03 #1
 * (Equoria-2yb2b.2). A new trainer draws its star level directly (trainerStarLevelOdds).
 *
 * This file is pure data and arithmetic: no database, no module imports.
 */

/** The five levels, lowest first. Stored values are camelCase words. */
export const staffLevels = Object.freeze([
  'rookie',
  'novice',
  'intermediate',
  'advanced',
  'expert',
]);

const staffLevelTable = Object.freeze({
  rookie: Object.freeze({ stars: 1, label: 'Rookie', fee: 100 }),
  novice: Object.freeze({ stars: 2, label: 'Novice', fee: 200 }),
  intermediate: Object.freeze({ stars: 3, label: 'Intermediate', fee: 300 }),
  advanced: Object.freeze({ stars: 4, label: 'Advanced', fee: 400 }),
  expert: Object.freeze({ stars: 5, label: 'Expert', fee: 500 }),
});

/** @param {unknown} value @returns {boolean} */
export function isStaffLevel(value) {
  return typeof value === 'string' && Object.hasOwn(staffLevelTable, value);
}

/**
 * The price of a level: per week for riders and grooms, per session for trainers.
 * @param {string} level - one of `staffLevels`
 * @returns {number}
 */
export function staffLevelFee(level) {
  if (!isStaffLevel(level)) {
    throw new Error(`Unknown staff level: ${String(level)}`);
  }
  return staffLevelTable[level].fee;
}

/** @param {string} level @returns {number} 1-5 */
export function staffLevelStars(level) {
  return isStaffLevel(level) ? staffLevelTable[level].stars : 0;
}

/** @param {string} level @returns {string} the authored label, e.g. "Advanced" */
export function staffLevelLabel(level) {
  return isStaffLevel(level) ? staffLevelTable[level].label : 'Unrated';
}

/**
 * The career level the rider, trainer and groom modifiers, the discovery-slot reveal,
 * and groom mentoring use: the old bottom level, 1, for every
 * rider, trainer and groom.
 *
 * Owner ruling 2026-10-28 (q244): stars give no bonus for now, so nothing changes from
 * before the old 1-10 level column was dropped (q229), when every game-made rider,
 * trainer and groom sat at level 1. That level term therefore adds no show bonus, no
 * training bonus and no mentoring. Staff growth (Equoria-xlw03)
 * raises riders' and grooms' star levels, but q244 still holds, so these modifiers keep
 * reading this constant. Two exceptions read the star level itself, not this constant:
 * a rider's own show bonus (owner ruling 2026-10-29, q302: riderStarLevelBonus in the
 * riders module), and the point a trainer with 2 or more stars adds to a horse's training
 * now and then (owner ruling 2026-12-21, Q-DESK-974 A: addTrainerStarGain in the training
 * module).
 */
export const staffCareerLevel = 1;

/**
 * `staffCareerLevel` on the star scale: the old levels sit two to a star (old 1-2
 * Rookie, 3-4 Novice, 5-6 Intermediate, 7-8 Advanced, 9-10 Expert), so old level 1 is
 * a Rookie. Gates that used to read an old level (groom mentoring)
 * are written as the equivalent star level and compared against this.
 */
export const staffCareerStarLevel = 'rookie';

/**
 * Whether `level` is at or above `minLevel` on the five-level scale. An unknown word
 * is below every level.
 *
 * @param {string} level
 * @param {string} minLevel - one of `staffLevels`
 * @returns {boolean}
 */
export function staffLevelAtLeast(level, minLevel) {
  if (!isStaffLevel(minLevel)) {
    throw new Error(`Unknown staff level: ${String(minLevel)}`);
  }
  return staffLevelStars(level) >= staffLevelStars(minLevel);
}

/**
 * The odds (out of 100) the game draws a new trainer's star level with. Owner ruling
 * 2026-12-03 #1 (Equoria-2yb2b.2): the star level is a trainer's only level, and these are
 * exactly the odds each level had under the retired two-step draw (a skill tier first,
 * novice 45 / developing 40 / expert 15, then an even pick among that tier's levels).
 * Keys run lowest level first, in `staffLevels` order.
 */
export const trainerStarLevelOdds = Object.freeze({
  rookie: 22.5,
  novice: 22.5,
  intermediate: 20,
  advanced: 20,
  expert: 15,
});

/**
 * Draw a new trainer's star level with `trainerStarLevelOdds`, from one random number.
 *
 * @param {() => number} [random] - returns [0, 1)
 * @returns {string} one of `staffLevels`
 */
export function drawTrainerStarLevel(random = Math.random) {
  const roll = random() * 100;
  let ceiling = 0;
  for (const level of staffLevels) {
    ceiling += trainerStarLevelOdds[level];
    if (roll < ceiling) {
      return level;
    }
  }
  return staffLevels[staffLevels.length - 1];
}

/**
 * Where a trainer's retired skill word sat on the five levels, for the one thing that
 * still carries the word without a star level: a marketplace offer cached before star
 * levels existed (2026-10-28). A tier with two levels is split by where the offer's old
 * session price sat in that tier's old range (`splitAt`): below it the lower level, at
 * or above it the higher. The same split the backfill in migration
 * 20261028120000_staff_star_levels used for hired trainers (old session rates
 * 100-200 / 200-350 / 350-600). No stored trainer carries the word: the column is dropped
 * (Equoria-2yb2b.2).
 */
const legacyTiers = Object.freeze({
  trainer: Object.freeze({
    novice: Object.freeze({ levels: ['rookie', 'novice'], splitAt: 150 }),
    developing: Object.freeze({ levels: ['intermediate', 'advanced'], splitAt: 275 }),
    expert: Object.freeze({ levels: ['expert'] }),
  }),
});

/**
 * The star level of a marketplace offer cached before star levels existed: from its old
 * skill word and, inside a two-level trainer tier, its old session price. A rider or
 * groom offer, or a trainer offer with an unknown skill word, is a Rookie.
 *
 * @param {'rider'|'trainer'|'groom'} staffType
 * @param {string|null|undefined} skillLevel
 * @param {number|null|undefined} measure - the old trainer session price
 * @returns {string}
 */
export function legacyStaffLevel(staffType, skillLevel, measure) {
  if (staffType === 'rider' || staffType === 'groom') {
    // Older groom offers are normalized by the G4 migration.
    return 'rookie';
  }
  const tiers = legacyTiers[staffType];
  if (!tiers) {
    throw new Error(`Unknown staff type: ${String(staffType)}`);
  }
  const tier =
    typeof skillLevel === 'string' && Object.hasOwn(tiers, skillLevel) ? tiers[skillLevel] : null;
  if (!tier) {
    return 'rookie';
  }
  if (tier.levels.length === 1) {
    return tier.levels[0];
  }
  return Number(measure) >= tier.splitAt ? tier.levels[1] : tier.levels[0];
}

/**
 * The level of a marketplace offer and what hiring it costs: always the level's price
 * (owner ruling 2026-10-28, q226: "change it now").
 *
 * An offer generated since star levels carries `starLevel`, which decides; a trainer
 * offer cached before Equoria-2yb2b.2 also still carries its retired skill word, which
 * is ignored. An offer still sitting in a player's marketplace from before star levels
 * carries only its old skill word (and, for a trainer, its old session price), which
 * places it on a level the same way the backfill placed hired staff (legacyStaffLevel).
 *
 * @param {'rider'|'trainer'|'groom'} staffType
 * @param {{ starLevel?: string, skillLevel?: string }} offer
 * @param {number} [legacyMeasure] - see legacyStaffLevel; only read for an old offer
 * @returns {{ starLevel: string, fee: number }}
 */
export function offerLevelAndFee(staffType, offer, legacyMeasure) {
  const starLevel = isStaffLevel(offer?.starLevel)
    ? offer.starLevel
    : legacyStaffLevel(staffType, offer?.skillLevel, legacyMeasure);
  return { starLevel, fee: staffLevelFee(starLevel) };
}

/**
 * A marketplace offer as a player sees it: its star level and, in `priceField`, the
 * price hiring it will actually charge (offerLevelAndFee). An offer generated before
 * star levels still advertises its old price in storage; the list must show the price
 * the hire charges, never the stale one.
 *
 * @param {'rider'|'trainer'|'groom'} staffType
 * @param {Object} offer
 * @param {'weeklyRate'|'sessionRate'|'weeklyFee'} priceField
 * @param {number} [legacyMeasure] - see legacyStaffLevel
 * @returns {Object}
 */
export function offerAtLevelPrice(staffType, offer, priceField, legacyMeasure) {
  const { starLevel, fee } = offerLevelAndFee(staffType, offer, legacyMeasure);
  return { ...offer, starLevel, [priceField]: fee };
}

/**
 * What a hired rider or groom costs per week, or a hired trainer per session: its star
 * level's price. Owner ruling 2026-10-28 (q226): staff hired before star levels pay
 * their level's price too; nobody keeps an older rate.
 *
 * Throws for a row without a valid `starLevel` (the column is NOT NULL and CHECKed),
 * so a read that forgot to select it fails loudly instead of charging nothing.
 *
 * @param {{ starLevel?: string }} staff - the hired rider, trainer or groom row
 * @returns {number}
 */
export function hiredStaffFee(staff) {
  return staffLevelFee(staff?.starLevel);
}
