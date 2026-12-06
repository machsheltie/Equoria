import logger from '../../../utils/logger.mjs';
import { disciplineStandingScore } from '../services/competitionScoring.mjs';

/** The top horse level (owner ruling 2026-10-23, Equoria-v89t8). */
export const maxHorseLevel = 20;

/**
 * The one level table. Up to a weighted stat score of 500 each level spans 50
 * points (level 1 = 0-49 ... level 10 = 450-499); from 500 each level spans
 * 100 points (level 11 = 500-599 ... level 20 = 1400 and up).
 * @param {number} totalScore
 * @returns {number} Level 1-20
 */
export function levelForScore(totalScore) {
  const score = Number.isFinite(totalScore) && totalScore > 0 ? totalScore : 0;
  const level = score < 500 ? Math.floor(score / 50) + 1 : 11 + Math.floor((score - 500) / 100);
  return Math.min(maxHorseLevel, Math.max(1, level));
}

/**
 * A horse's level in a ridden discipline: the one level table applied to the
 * nightly show scorer's own flat score (`disciplineStandingScore`: the
 * discipline's three stats weighted 50/30/20, plus the trained value in that
 * discipline, plus saddle and bridle points, rounded x.5 up). The horse page's
 * Discipline Scores, the show's entered field and the eligibility summary all
 * read this level, so they cannot disagree (Equoria-n56bt). Traits add nothing
 * until the trait rework (owner ruling 2026-10-23).
 *
 * @param {Object} horse - Horse row: the ten stats, disciplineScores and tack.
 * @param {string} discipline - One of the 24 competition disciplines.
 * @returns {number} Level 1-20; 1 when the score cannot be computed.
 */
export function calculateHorseLevel(horse, discipline) {
  try {
    return levelForScore(disciplineStandingScore(horse, discipline));
  } catch (error) {
    logger.error('[competitionLevels.calculateHorseLevel] Error:', error.message);
    return 1;
  }
}
