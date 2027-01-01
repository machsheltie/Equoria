import logger from '../../../utils/logger.mjs';
import { isLevelLimited, maxRiddenHorseLevel } from '../../../utils/competitionEntryRules.mjs';
import { disciplineStandingScore } from '../services/competitionScoring.mjs';
import { overallConformationOrNull } from './conformationShowRules.mjs';
import { disciplineStats } from './disciplineRules.mjs';

/** The top horse level (owner ruling 2026-10-23, Equoria-v89t8). */
export const maxHorseLevel = maxRiddenHorseLevel;

/** Everything a ridden level is read from: the ten competition stats, training and tack. */
export const horseLevelSelect = Object.freeze({
  speed: true,
  stamina: true,
  agility: true,
  balance: true,
  precision: true,
  intelligence: true,
  strength: true,
  flexibility: true,
  obedience: true,
  focus: true,
  disciplineScores: true,
  tack: true,
});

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

/**
 * A level-limited Conformation Show cannot judge a horse whose conformation scores
 * are missing or incomplete, and horseLevelForShow throws for one (Equoria-jfj1u):
 * entry asks this first and refuses in words. Scores that were never read
 * (undefined) are not "missing": they still throw there.
 *
 * @param {object} show - showType, levelMin, levelMax
 * @param {object} horse - conformationScores
 * @returns {boolean}
 */
export function lacksConformationLevel(show, horse) {
  return (
    show.showType === 'conformation' &&
    isLevelLimited(show) &&
    horse.conformationScores !== undefined &&
    overallConformationOrNull(horse.conformationScores) === null
  );
}

/**
 * The level a show judges a horse on at entry (Equoria-eb13w), or null for a
 * show that limits no one (nothing is calculated then). Strict, unlike
 * calculateHorseLevel: a value that was not read or cannot be computed throws,
 * so an incomplete row can never pass as Level 1.
 *
 * @param {object} show - showType, discipline, levelMin, levelMax
 * @param {object} horse - ridden: horseLevelSelect; conformation: conformationScores
 * @returns {number|null}
 */
export function horseLevelForShow(show, horse) {
  if (!isLevelLimited(show)) {
    return null;
  }
  if (show.showType === 'conformation') {
    const score = overallConformationOrNull(horse.conformationScores);
    if (score === null) {
      throw new Error('Cannot judge a Conformation level without complete conformation scores');
    }
    return levelForScore(score);
  }
  const stats = disciplineStats[show.discipline];
  if (!stats) {
    throw new Error(`Cannot judge a level in unknown discipline "${show.discipline}"`);
  }
  const unread = [
    ...stats.filter(stat => !Number.isFinite(horse[stat])),
    ...['disciplineScores', 'tack'].filter(field => horse[field] === undefined),
  ];
  if (unread.length > 0) {
    throw new Error(`Cannot judge a level: the horse was read without ${unread.join(', ')}`);
  }
  return levelForScore(disciplineStandingScore(horse, show.discipline));
}
