/**
 * Pregnancy nutrition & bonus formula (feed-system redesign 2026-04-29;
 * updated by owner rulings 2026-12-04, Equoria-6euf8 / BF-13).
 *
 * Pure function: takes the per-tier feeding counters accrued during a mare's
 * 7-day in-foal window and returns the foaling nutrition effects:
 *
 *   1. Positive parent-trait inheritance boost (Option A — 7-day average):
 *      - Basic 0%, Performance +5%, Performance Plus +10%,
 *        High Performance +15%, Elite +20%, missed day = 0%.
 *      - positiveChance = weightedSum / max(gestationDays, totalFeedings)
 *        (adds percentage points to Stage 0 inheritance odds of parents'
 *        positive traits in applyEpigeneticTraitsAtBirth).
 *   2. Extra inherited birth stat boost (only when all 7 gestation days are fed):
 *      - Basic 0%, Performance +1%, Performance Plus +2%,
 *        High Performance +3%, Elite +4%.
 *      - If totalFeedings < gestationDays (any missed day): 0%.
 *      - If totalFeedings >= gestationDays: weightedStatSum / totalFeedings.
 *   3. Canonical feed quality (0-100, replaces stale assessFeedQualityFromMare
 *      BRE-07): derived strictly from real pregnancyFeedingsByTier (0 when unfed,
 *      so no bonus is ever granted without feeding).
 *   Herbs (Equoria-t4ekc.3, Q-DESK-960 A): `herbPoints` beside the counts holds the points the
 *   Raspberry Leaf Blend and Mare's Gold Mash added, each capped at Elite's 20 for its day when
 *   it was given. They join the trait sum, and a fifth of them the stat sum: every feed's stat
 *   weight is a fifth of its trait weight. They are not feedings and change no feed quality.
 *   4. Missed feeds NEVER roll `fragile` (negativeChance is always 0):
 *      owner ruling 2026-12-04 (BF-13) — `fragile` comes strictly from
 *      inbreeding only.
 */

import { gameDayIndex } from '../../../utils/gameTime.mjs';

/**
 * Per-feeding positive-trait inheritance bonus weight (percentage points) by tier.
 * Unknown tier keys are ignored.
 */
export const pregnancyBonusPct = Object.freeze({
  basic: 0,
  performance: 5,
  performancePlus: 10,
  highPerformance: 15,
  elite: 20,
});

/**
 * Per-feeding extra inherited birth stat boost (percentage points) by tier,
 * earned ONLY when all 7 gestation days are fed (Equoria-6euf8 / BF-13).
 */
export const pregnancyStatBoostPct = Object.freeze({
  basic: 0,
  performance: 1,
  performancePlus: 2,
  highPerformance: 3,
  elite: 4,
});

/** Every feed's trait weight is this many times its birth-stat weight. */
const traitPointsPerStatPoint = pregnancyBonusPct.elite / pregnancyStatBoostPct.elite;

/** A stored count or total as a number; anything unreadable or below zero is none. */
function countOf(raw) {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Per-feeding nutrition quality score (0-100) by tier. Divided by
 * max(gestationDays, totalFeedings) so unfed mares score 0 and Basic-fed mares
 * score 60. The score no longer decides the Resilient roll: a mare is well kept by
 * her health at foaling (owner ruling q367, Equoria-y1jo2).
 */
export const pregnancyFeedQualityScore = Object.freeze({
  basic: 60,
  performance: 75,
  performancePlus: 85,
  highPerformance: 95,
  elite: 100,
});

/**
 * Percentage points added to negativeChance per missed day.
 * Owner ruling 2026-12-04 (BF-13): 0 — missed feeds never cause `fragile`
 * (fragile comes strictly from inbreeding only).
 */
export const negPerMissedDay = 0;

/**
 * Length of an Equoria gestation, in days. Doubles as the divisor floor.
 */
export const gestationDays = 7;

/**
 * Is this one of the seven Eastern days whose feeding counts for the foal? The breeding day is the
 * first. The foal is born on the day after the last, at 00:25 or whenever the job gets to her, and
 * a feed before that fills in for no missed day (BF-13-FINAL, Equoria-t7nit).
 *
 * @param {Date|string|null|undefined} inFoalSinceDate
 * @param {Date} now
 */
export function isPregnancyFeedingDay(inFoalSinceDate, now) {
  return (
    Boolean(inFoalSinceDate) && gameDayIndex(now) - gameDayIndex(inFoalSinceDate) < gestationDays
  );
}

/**
 * Calculate the pregnancy nutrition adjustments at foaling from real
 * `pregnancyFeedingsByTier`.
 *
 * @param {Object<string, number>} [feedingsByTier] - Map of tier key → number of feedings.
 *   Keys MUST match `pregnancyBonusPct`, or be `herbPoints`. Unknown keys and non-positive counts are ignored.
 *   Missing/null/undefined input is treated as zero feedings.
 * @returns {{
 *   positiveChance: number,
 *   negativeChance: number,
 *   birthStatBoostPct: number,
 *   feedQuality: number,
 *   allDaysFed: boolean,
 *   totalFeedings: number,
 * }}
 */
export function calculatePregnancyEpigeneticChances(feedingsByTier) {
  const counters =
    feedingsByTier && typeof feedingsByTier === 'object' && !Array.isArray(feedingsByTier)
      ? feedingsByTier
      : {};

  let totalFeedings = 0;
  let weightedTraitSum = 0;
  let weightedStatSum = 0;
  let weightedQualitySum = 0;

  for (const [tier, rawCount] of Object.entries(counters)) {
    if (!Object.hasOwn(pregnancyBonusPct, tier)) {
      continue; // unknown tier key — ignore silently
    }
    const count = countOf(rawCount);
    totalFeedings += count;
    weightedTraitSum += count * pregnancyBonusPct[tier];
    weightedStatSum += count * pregnancyStatBoostPct[tier];
    weightedQualitySum += count * pregnancyFeedQualityScore[tier];
  }

  const herbPoints = countOf(counters.herbPoints);
  weightedTraitSum += herbPoints;
  weightedStatSum += herbPoints / traitPointsPerStatPoint;

  const divisor = Math.max(gestationDays, totalFeedings);
  const positiveChance = weightedTraitSum / divisor;
  const allDaysFed = totalFeedings >= gestationDays;
  const birthStatBoostPct = allDaysFed ? weightedStatSum / divisor : 0;
  const feedQuality = Math.round(weightedQualitySum / divisor);

  return {
    positiveChance,
    negativeChance: 0,
    birthStatBoostPct,
    feedQuality,
    allDaysFed,
    totalFeedings,
  };
}
