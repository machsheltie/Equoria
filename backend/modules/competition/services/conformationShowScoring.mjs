/**
 * Conformation Show Scoring & Rewards
 *
 * Pure, DB-free helpers extracted from conformationShowService.mjs
 * (Equoria-urqic.7 file-size split): the score, age-class assignment and the
 * placement -> reward / title-threshold / breeding-boost resolution. No Prisma
 * I/O here; the settlement reads and freezes the inputs
 * (conformationShowInputs.mjs) and settles them (conformationShowRun.mjs).
 *
 * The score (Equoria-k1p62.9; owner rulings Q-G6, Q-G6-FINAL, Q-DESK-463,
 * Q-DESK-479..483, Q-DESK-530/531; arithmetic in ../rules/conformationShowRules.mjs):
 *   base  = 0.50 x overall conformation + 0.20 x movement + 0.15 x Presentation
 *         + temperament (10 / 5 / 0) + 0.05 x bond
 *   Presentation = Show Handling (0..35) + Turnout (0..35)
 *                + Handling Readiness (0..20) + Items (0..10, nothing approved yet: 0)
 *   final = round((base + halter and lead rope points) x (1 + (health% + luck%) / 100))
 * Fractions are kept until that one rounding (x.5 up). The halter and lead rope
 * join the base before the percentages, as a saddle and bridle do in a ridden
 * show ("as strong as regular tack", Q-DESK-531). The groom's old
 * showHandlingSkill and personality synergy are not read: the field left the
 * Groom model in Equoria-car5d.6 and its column is dropped by Equoria-car5d.8.
 */

import logger from '../../../utils/logger.mjs';
import { conformationClasses } from '../../../constants/schema.mjs';

import { calculateOverallConformation } from '../../horses/index.mjs';
import {
  conformationBaseScore,
  presentationItemsPoints,
  presentationPoints,
} from '../rules/conformationShowRules.mjs';
import { applyPercentTerms } from './competitionScoring.mjs';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const conformationShowConfig = Object.freeze({
  /**
   * Minimum age for show entry (0 = Weanlings allowed).
   * Reject only age < 0 (negative age is invalid).
   */
  minAge: 0,
});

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

// ---------------------------------------------------------------------------
// Pure helpers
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
 * The overall conformation of 8 regions for display and entry advice. Returns
 * 50 when the scores are missing. The show score never uses that stand-in: a
 * horse whose regions are broken is held (overallConformationOrNull, Q-DESK-482).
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
 * The Conformation Show score of one frozen entry (Equoria-k1p62.9).
 *
 * @param {{ conformation: number, movement: number, temperamentPoints: number,
 *   bond: number, showHandling: { points: number }, turnout: { points: number },
 *   readiness: { familiarityPoints: number, foalPoints: number }, tackPoints: number,
 *   healthPercent: number, luckPercent: number }} f - every input, read at the run
 * @returns {{ finalScore: number, base: number, presentation: number, itemsPoints: number }}
 * @throws {Error} when a core input is missing: broken data is held, never scored
 */
export function calculateConformationShowScore(f) {
  if (f === null || typeof f !== 'object') {
    throw new Error('Conformation score inputs are required');
  }
  for (const key of ['conformation', 'movement', 'temperamentPoints']) {
    if (typeof f[key] !== 'number' || !Number.isFinite(f[key])) {
      throw new Error(
        `Conformation score input ${key} is missing; the entry must be held, not scored`,
      );
    }
  }
  for (const key of ['healthPercent', 'luckPercent']) {
    if (typeof f[key] !== 'number' || !Number.isFinite(f[key])) {
      throw new Error(`Conformation score input ${key} is missing`);
    }
  }
  const presentation = presentationPoints({
    showHandling: f.showHandling.points,
    turnout: f.turnout.points,
    familiarity: f.readiness.familiarityPoints,
    foalHandling: f.readiness.foalPoints,
  });
  const base = conformationBaseScore({
    conformation: f.conformation,
    movement: f.movement,
    presentation,
    temperamentPoints: f.temperamentPoints,
    bond: f.bond,
  });
  const finalScore = applyPercentTerms(base + (f.tackPoints ?? 0), [
    f.healthPercent,
    f.luckPercent,
  ]);
  return {
    finalScore,
    base,
    presentation,
    itemsPoints: presentationItemsPoints,
    tackPoints: f.tackPoints ?? 0,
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
