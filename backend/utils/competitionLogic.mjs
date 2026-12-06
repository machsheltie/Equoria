/** Legacy placement and age helpers retained for existing verification. */

import logger from './logger.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../constants/horseAgePolicy.mjs';
import { liveHorseAgeYears } from './horseAge.mjs';

/**
 * Determine competition placement based on scores
 * @param {Array} competitionEntries - Array of {horseId, score} objects
 * @returns {Array} Sorted entries with placement
 */
export function calculatePlacements(competitionEntries) {
  try {
    // Sort by score (highest first)
    const sortedEntries = [...competitionEntries].sort((a, b) => b.score - a.score);

    // Assign placements
    return sortedEntries.map((entry, index) => ({
      ...entry,
      placement: index + 1,
    }));
  } catch (error) {
    logger.error('[competitionLogic.calculatePlacements] Error:', error.message);
    return competitionEntries.map((entry, index) => ({
      ...entry,
      placement: index + 1,
    }));
  }
}

/**
 * Check if horse meets age requirements: the active window in
 * constants/horseAgePolicy.mjs (3-20 inclusive; 21 is retirement, Equoria-2nacc)
 *
 * Equoria-8y0v: Horse.age stores GAME-YEARS (per Equoria-son6). Compare directly;
 * do NOT divide by 7 — that produced a double-divide because the cron already
 * converts days→years before persisting.
 *
 * @param {Object} horse - Horse object (horse.age is in game-years)
 * @returns {boolean} Whether horse meets age requirements
 */
export function checkAgeRequirements(horse) {
  try {
    // Equoria-66qkj: the live Eastern age (a pending birthday counts).
    const ageInYears = liveHorseAgeYears(horse);
    return ageInYears >= minActiveAgeYears && ageInYears <= maxActiveAgeYears;
  } catch (error) {
    logger.error('[competitionLogic.checkAgeRequirements] Error:', error.message);
    return false;
  }
}
