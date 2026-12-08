/**
 * Conformation Show Scoring & Rewards
 *
 * Pure, DB-free helpers extracted from conformationShowService.mjs
 * (Equoria-urqic.7 file-size split): the scoring formula components, age-class
 * assignment, temperament synergy, and the placement→reward / title-threshold /
 * breeding-boost resolution. These are referentially-transparent functions and
 * frozen config tables with no Prisma I/O and no transaction wrapping — the
 * stateful `executeConformationShow` / `validateConformationEntry` paths (and
 * their Equoria-2ksil retryable-tx wrap) remain in conformationShowService.mjs.
 *
 * Scoring formula (65/20/8/7 per PRD-03 §3.6):
 *   finalScore = (conformationScore * 0.65)
 *              + (handlerScore * 0.20)
 *              + (horse.bondScore * 0.08)
 *              + (synergyScore * 0.07)
 *   Clamped to [0, 100], then the halter and lead rope points are added flat
 *   (Equoria-2ioxx) and the total rounded to an integer.
 */

import logger from '../../../utils/logger.mjs';
import { conformationClasses } from '../../../constants/schema.mjs';

import { calculateOverallConformation } from '../../horses/index.mjs';
import { conformationTackPoints } from '../rules/tackScoring.mjs';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Scoring weights per spec (must sum to 1.00) */
export const conformationShowConfig = Object.freeze({
  conformationWeight: 0.65,
  handlerWeight: 0.2,
  bondWeight: 0.08,
  temperamentWeight: 0.07,

  /**
   * Minimum age for show entry (0 = Weanlings allowed).
   * Reject only age < 0 (negative age is invalid).
   */
  minAge: 0,
});

// ---------------------------------------------------------------------------
// showHandlingSkill → handler score (0-100) — AC5
// ---------------------------------------------------------------------------

/**
 * Maps Prisma enum `groom.showHandlingSkill` to a 0-100 numeric handler score.
 * Unknown values default to the novice score (20).
 */
export const showHandlingSkillScores = {
  novice: 20,
  competent: 40,
  skilled: 60,
  expert: 80,
  master: 100,
};

// ---------------------------------------------------------------------------
// Age classes — AC4
// ---------------------------------------------------------------------------

/**
 * Age class definitions for conformation shows.
 * SEPARATE from conformationClasses (sex/category) in schema.mjs — do NOT merge.
 */
export const conformationAgeClasses = {
  WEANLING: 'Weanling',
  YEARLING: 'Yearling',
  YOUNGSTOCK: 'Youngstock',
  JUNIOR: 'Junior',
  SENIOR: 'Senior',
};

/**
 * Score-irrelevant class default for execution-time scoring (Equoria-axad9.1).
 *
 * `calculateConformationShowScore` validates `className` against
 * conformationClasses but NEVER uses it in the score math (the formula reads
 * only conformationScores, showHandlingSkill, bondScore, and
 * temperament/personality). `ShowEntry` has no per-entry class column in the
 * schema (packages/database/prisma/schema.prisma model ShowEntry), so there is
 * genuinely no persisted class to read at execution time. This named constant
 * documents that the value passed here is a deliberate, score-neutral default
 * required only to satisfy the class-validity guard — NOT fabricated domain
 * data that influences any outcome. If a future migration adds a per-entry
 * class column, replace this with the persisted value.
 */
export const scoreNeutralConformationClass = Object.values(conformationClasses)[0];

// ---------------------------------------------------------------------------
// Temperament synergy table (PRD-03 §3.6) — AC2
// Returns 0-100+ scale value; the finalScore formula clamps the aggregate to [0, 100].
// ---------------------------------------------------------------------------

// Synergy scores are on a [0, 100] scale (normalized from PRD-03 §3.6 0.80–1.15 multiplier range).
// Formula: Math.round((oldMultiplier * 100 - 80) / 35 * 100)
// neutral (0.80) → 0, nervous+beneficial (1.15) → 100
// Canonical Set A groom personalities only: gentle, energetic, patient, strict (Equoria-1e1jt).
const synergyTable = {
  calm: {
    beneficial: ['gentle', 'patient'],
    detrimental: ['energetic', 'strict'],
    beneficialScore: 86,
    detrimentalScore: 23,
  },
  spirited: {
    beneficial: ['energetic', 'strict'],
    detrimental: ['gentle', 'patient'],
    beneficialScore: 91,
    detrimentalScore: 23,
  },
  nervous: {
    beneficial: ['gentle', 'patient'],
    detrimental: ['energetic', 'strict'],
    beneficialScore: 100,
    detrimentalScore: 14,
  },
  aggressive: {
    beneficial: ['strict'],
    detrimental: ['gentle', 'patient'],
    beneficialScore: 80,
    detrimentalScore: 34,
  },
};

const neutralSynergyScore = 0;

// ---------------------------------------------------------------------------
// Pure scoring functions
// ---------------------------------------------------------------------------

/**
 * Check if a class name is a valid conformation show class (sex/category).
 * @param {string} className
 * @returns {boolean}
 */
export function isValidConformationClass(className) {
  return Object.values(conformationClasses).includes(className);
}

/**
 * Calculate the conformation score component using arithmetic mean of all 8 regions.
 * Delegates to `calculateOverallConformation` from conformationService.mjs.
 * Returns 50 (neutral) when conformationScores is null or invalid.
 *
 * @param {Object|null} conformationScores - Horse's 8-region conformation scores
 * @returns {number} Integer arithmetic mean (0-100)
 */
export function calculateConformationScore(conformationScores) {
  try {
    if (!conformationScores || typeof conformationScores !== 'object') {
      logger.warn('[conformationShowService] Invalid conformation scores — returning neutral 50');
      return 50;
    }
    return calculateOverallConformation(conformationScores);
  } catch (error) {
    logger.error(
      `[conformationShowService] Error calculating conformation score: ${error.message}`,
    );
    return 50;
  }
}

/**
 * Map groom.showHandlingSkill enum to a 0-100 handler score — AC5.
 * @param {string|null|undefined} showHandlingSkill
 * @returns {number} Handler score (0-100); defaults to novice (20) for unknown values
 */
export function getHandlerScore(showHandlingSkill) {
  return showHandlingSkillScores[showHandlingSkill] ?? showHandlingSkillScores.novice;
}

/**
 * Assign an age class to a horse based on age in years — AC4.
 * @param {number} ageInYears
 * @returns {string} One of conformationAgeClasses values
 */
export function getConformationAgeClass(ageInYears) {
  if (!Number.isFinite(ageInYears) || ageInYears < 0) {
    return conformationAgeClasses.WEANLING;
  }
  if (ageInYears < 1) {
    return conformationAgeClasses.WEANLING;
  }
  if (ageInYears < 2) {
    return conformationAgeClasses.YEARLING;
  }
  if (ageInYears < 3) {
    return conformationAgeClasses.YOUNGSTOCK;
  }
  if (ageInYears < 6) {
    return conformationAgeClasses.JUNIOR;
  }
  return conformationAgeClasses.SENIOR;
}

/**
 * Calculate temperament synergy between horse and groom — AC2.
 * Returns a [0, 100] scale value (normalized from PRD-03 §3.6 0.80–1.15 range).
 *
 * @param {string} temperament - Horse temperament (calm|spirited|nervous|aggressive, case-insensitive)
 * @param {string} personality - Groom personality
 * @returns {number} Synergy score [0, 100]
 */
export function calculateSynergy(temperament, personality) {
  // Normalize temperament to lowercase — DB stores title-case ('Calm') but table uses lowercase
  const config = synergyTable[typeof temperament === 'string' ? temperament.toLowerCase() : ''];
  if (!config) {
    return neutralSynergyScore;
  }
  const p = typeof personality === 'string' ? personality : '';
  if (config.beneficial.includes(p)) {
    return config.beneficialScore;
  }
  if (config.detrimental.includes(p)) {
    return config.detrimentalScore;
  }
  return neutralSynergyScore;
}

/**
 * Calculate final conformation show score — AC1.
 *
 * Formula:
 *   judged     = (conformationScore * 0.65)
 *              + (handlerScore * 0.20)
 *              + (horse.bondScore * 0.08)
 *              + (synergyScore * 0.07), clamped to [0, 100]
 *   finalScore = round(judged + tackPoints). No random factor.
 *
 * tackPoints (Equoria-2ioxx, owner rulings 2026-12-08 Q-DESK-530 and Q-DESK-531
 * B): the Show Halter and the Show Lead Rope +5 each and a Basic Halter +2, "as
 * strong as regular tack", so, like a saddle and bridle in a ridden show, they
 * are flat points on top of the judged score (0..10; the total is 0..110).
 *
 * @param {Object} horse - Horse with conformationScores, bondScore, temperament, tack
 * @param {Object} groom - Groom with showHandlingSkill, personality
 * @param {string} className - Conformation class name (validated against conformationClasses)
 * @returns {Object} Scoring breakdown including finalScore
 */
export function calculateConformationShowScore(horse, groom, className) {
  if (!horse || !groom) {
    throw new Error('horse and groom are required');
  }
  if (!isValidConformationClass(className)) {
    throw new Error(`${className} is not a valid conformation show class`);
  }

  // 1. Conformation component (65%) — arithmetic mean of 8 regions
  const conformationScore = calculateConformationScore(horse.conformationScores);
  const conformationComponent = conformationScore * conformationShowConfig.conformationWeight;

  // 2. Handler component (20%) — showHandlingSkill mapped to 0-100
  const handlerScore = getHandlerScore(groom.showHandlingSkill);
  const handlerComponent = handlerScore * conformationShowConfig.handlerWeight;

  // 3. Bond component (8%) — horse.bondScore used directly (0-100), clamped to valid range
  const bondScore = Math.min(100, Math.max(0, horse.bondScore ?? 0));
  const bondComponent = bondScore * conformationShowConfig.bondWeight;

  // 4. Temperament synergy component (7%)
  // Every horse has a temperament (Equoria-576c0.5: NOT NULL). Old contract: a
  // missing one was scored as 'calm'.
  const personality = groom.personality ?? 'gentle';
  const synergyScore = calculateSynergy(horse.temperament, personality);
  const synergyComponent = synergyScore * conformationShowConfig.temperamentWeight;

  // 5. Halter and lead rope points (Equoria-2ioxx), flat on top of the judged score
  const tackPoints = conformationTackPoints(horse.tack);

  // 6. Final score — judged part clamped to [0, 100], plus tack, integer, no random factor
  const rawScore = conformationComponent + handlerComponent + bondComponent + synergyComponent;
  const finalScore = Math.round(Math.min(100, Math.max(0, rawScore)) + tackPoints);

  logger.info(
    `[conformationShowService] Score: ${finalScore} for horse ${horse.name ?? horse.id} with handler ${groom.name ?? groom.id}`,
  );

  return {
    finalScore,
    breakdown: {
      conformationScore,
      conformationComponent: Math.round(conformationComponent * 10) / 10,
      handlerScore,
      handlerComponent: Math.round(handlerComponent * 10) / 10,
      bondScore,
      bondComponent: Math.round(bondComponent * 10) / 10,
      synergyScore,
      synergyComponent: Math.round(synergyComponent * 10) / 10,
      tackPoints,
    },
    weights: {
      conformation: conformationShowConfig.conformationWeight,
      handler: conformationShowConfig.handlerWeight,
      bond: conformationShowConfig.bondWeight,
      temperament: conformationShowConfig.temperamentWeight,
    },
  };
}

// ---------------------------------------------------------------------------
// Reward table and title thresholds (PRD-03 §3.6 / FR-40)
// ---------------------------------------------------------------------------

/**
 * Reward by placement.
 * Placement 1/2/3 = podium; 4+ = participation.
 */
export const rewardTable = Object.freeze({
  1: { ribbon: 'Blue', titlePoints: 10, breedingBoostDelta: 0.05 },
  2: { ribbon: 'Red', titlePoints: 7, breedingBoostDelta: 0.03 },
  3: { ribbon: 'Yellow', titlePoints: 5, breedingBoostDelta: 0.01 },
  default: { ribbon: 'White', titlePoints: 2, breedingBoostDelta: 0 },
});

/** Maximum breedingValueBoost a horse can accumulate (FR-41). */
export const breedingBoostCap = 0.15;

/**
 * Title thresholds — sorted descending so we find the highest reached.
 * @type {Array<{points: number, title: string}>}
 */
export const titleThresholds = Object.freeze([
  { points: 200, title: 'Grand Champion' },
  { points: 100, title: 'Champion' },
  { points: 50, title: 'Distinguished' },
  { points: 25, title: 'Noteworthy' },
]);

// ---------------------------------------------------------------------------
// Pure reward helpers
// ---------------------------------------------------------------------------

/**
 * Return ribbon, titlePoints, and breedingBoostDelta for a given placement.
 * @param {number} placement - 1-indexed ranking (1 = first)
 * @returns {{ ribbon: string, titlePoints: number, breedingBoostDelta: number }}
 */
export function resolveReward(placement) {
  return rewardTable[placement] ?? rewardTable.default;
}

/**
 * Return the highest title string earned for accumulated points, or null.
 * Titles are permanent — once the threshold is passed the title is granted.
 *
 * @param {number} accumulatedPoints - Total title points after this show
 * @returns {string|null}
 */
export function resolveTitle(accumulatedPoints) {
  for (const { points, title } of titleThresholds) {
    if (accumulatedPoints >= points) {
      return title;
    }
  }
  return null;
}

/**
 * Apply breeding value boost increment, capped at breedingBoostCap.
 *
 * @param {number} currentBoost - Horse's existing breedingValueBoost (0.0 – 0.15)
 * @param {number} delta - Boost amount to add (0.05 / 0.03 / 0.01 / 0)
 * @returns {number} New capped boost value
 */
export function applyBreedingValueBoost(currentBoost, delta) {
  if (delta <= 0) {
    return currentBoost;
  }
  return Math.min(breedingBoostCap, currentBoost + delta);
}
