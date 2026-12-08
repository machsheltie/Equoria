/**
 * conformationShowRules.mjs (Equoria-k1p62.9)
 *
 * The pure arithmetic of a Conformation Show score: no database, no clock, no
 * randomness. The settlement (services/conformationShowRun.mjs) reads the
 * inputs at the scheduled run and hands them to these rules.
 *
 * Owner rulings (Stacey):
 *   Q-G6 (2026-12-04)        50% overall conformation / 20% movement / 15%
 *                            Presentation / 10% temperament / 5% bond. Groom stars
 *                            give nothing.
 *   Q-G6-FINAL (2026-12-04)  Show Handling = clamp(0, 35, 17.5 + 5T + 5B + 2R)
 *                            from the groom's growth items, hidden and revealed
 *                            alike: T = +1 / -1 / 0 for a temperament item that
 *                            matches the horse, B = 1 / 0 for a favorite breed
 *                            that is the horse's breed, R = matching positive
 *                            minus matching negative trait items among the
 *                            horse's active traits. Half points are kept; only
 *                            the final score is rounded. Neutral 17.5 when an
 *                            old entry's groom or profile is gone.
 *   Q-DESK-463 (2026-12-07)  The Conformation temperament row: + Calm, Steady,
 *                            Willing, Bold, Spirited, Driven; 0 Independent,
 *                            Lazy; - Nervous, Reactive, Stubborn, Aggressive.
 *                            The 10% part pays 10 / 5 / 0 (full, half, none).
 *   Q-DESK-479 (2026-12-07)  Turnout = 5 points a day the player pressed
 *                            "Groom horse" in the 7 days before the show runs
 *                            (window set by the run date), up to 35.
 *   Q-DESK-480 (2026-12-07)  Handling Readiness = up to 10 for familiarity with
 *                            the groom showing the horse (familiarity / 10) plus
 *                            up to 10 for how many of its first 21 days of life
 *                            it was groomed.
 *   Q-DESK-481 (2026-12-07)  Only missing history scores half: a horse not born
 *                            in the game gets 5 of the 10 foal points; a pair
 *                            already together when groom familiarity went live
 *                            gets at least 5 of the 10 familiarity points.
 *   Q-DESK-483 (2026-12-07)  A gaited horse's special gaits are averaged into
 *                            one score that counts as a fifth gait.
 *   Q-DESK-530 / 531 (2026-12-08, Equoria-2ioxx) The halter and lead rope are
 *                            flat points on top, like tack (rules/tackScoring.mjs),
 *                            so they are NOT also the 10-point Presentation
 *                            Items part. Nothing approved fills that part yet:
 *                            it scores 0 for every horse (gap recorded on
 *                            Equoria-k1p62.9; owner question queued).
 */

import { horseTemperamentValues } from '../../../constants/schema.mjs';
import { gameDateParts, gameDayIndex } from '../../../utils/gameTime.mjs';
import {
  calculateOverallConformation,
  conformationRegions,
  standardGaits,
} from '../../horses/index.mjs';

/**
 * The hour (Eastern) of the nightly show run that settles a due show
 * (services/jobs/nightlyShowExecutionJob.mjs, '0 3 * * *'; a test pins the two together).
 */
export const nightlyShowRunHourEastern = 3;

/**
 * The game day of a show's scheduled run: the first nightly run at or after its
 * closeDate (7 days after it was created). Fixed by the show, so a delayed
 * settlement never moves it.
 * @param {Date|string} closeDate
 * @returns {number} a gameDayIndex
 */
export function scheduledRunDayIndex(closeDate) {
  const { hour, minute, second } = gameDateParts(closeDate);
  const pastRunTime = hour * 3600 + minute * 60 + second > nightlyShowRunHourEastern * 3600;
  return gameDayIndex(closeDate) + (pastRunTime ? 1 : 0);
}

/**
 * The Turnout grooming week (Q-DESK-479): the 7 Eastern dates immediately
 * before the scheduled run date, whenever the horse was entered.
 * @param {Date|string} closeDate
 * @returns {{ firstDayIndex: number, lastDayIndex: number }}
 */
export function turnoutWindowDayIndexes(closeDate) {
  const run = scheduledRunDayIndex(closeDate);
  return { firstDayIndex: run - turnoutRule.windowDays, lastDayIndex: run - 1 };
}

/**
 * When groom familiarity went live (Equoria-40uae landed on master,
 * 2026-12-07 11:54:19 Eastern). A groom with an active assignment to the horse
 * at this moment was "already together" with it (Q-DESK-481). Derived from the
 * landing commit: no recorded deploy instant exists (gap noted on Equoria-k1p62.9).
 */
export const groomFamiliarityLiveAt = new Date('2026-12-07T16:54:19.000Z');

/**
 * Was this assignment active at the moment groom familiarity went live?
 * @param {{ startDate: Date|string, endDate: Date|string|null }} assignment
 * @returns {boolean}
 */
export function assignmentActiveAtFamiliarityLaunch({ startDate, endDate }) {
  const live = groomFamiliarityLiveAt.getTime();
  return (
    new Date(startDate).getTime() <= live &&
    (endDate === null || endDate === undefined || new Date(endDate).getTime() > live)
  );
}

/** The outer weights (Q-G6). Temperament is paid as points, below. */
export const conformationScoreWeights = Object.freeze({
  conformation: 0.5,
  movement: 0.2,
  presentation: 0.15,
  bond: 0.05,
});

/** Q-DESK-463: the Conformation row, 1 Positive, 0 Neutral, -1 Negative. */
export const conformationTemperamentRow = Object.freeze({
  Calm: 1,
  Steady: 1,
  Willing: 1,
  Bold: 1,
  Spirited: 1,
  Driven: 1,
  Independent: 0,
  Lazy: 0,
  Nervous: -1,
  Reactive: -1,
  Stubborn: -1,
  Aggressive: -1,
});

/** The 10% temperament part: full, half or none of 10 points. */
const temperamentPointsByEffect = Object.freeze({ 1: 10, 0: 5, '-1': 0 });

/**
 * @param {unknown} temperament
 * @returns {number|null} 10, 5 or 0; null when it is not one of the 12.
 */
export function conformationTemperamentPoints(temperament) {
  if (typeof temperament !== 'string' || !horseTemperamentValues.includes(temperament)) {
    return null;
  }
  return temperamentPointsByEffect[conformationTemperamentRow[temperament]];
}

const isScore = value =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

/**
 * The overall conformation through the game's one overall-conformation rule,
 * or null when any of the 8 body regions is missing or not a score (never a
 * neutral stand-in: broken data is held, Q-DESK-482).
 * @param {unknown} conformationScores
 * @returns {number|null}
 */
export function overallConformationOrNull(conformationScores) {
  if (conformationScores === null || typeof conformationScores !== 'object') {
    return null;
  }
  if (!conformationRegions.every(region => isScore(conformationScores[region]))) {
    return null;
  }
  return calculateOverallConformation(conformationScores);
}

/**
 * Movement (Q-DESK-483): the mean of walk, trot, canter and gallop; a gaited
 * horse's special gaits are averaged into one fifth gait beside them. Null when
 * a basic gait or a special gait is missing or not a score.
 * @param {unknown} gaitScores
 * @returns {number|null}
 */
export function movementScoreOrNull(gaitScores) {
  if (gaitScores === null || typeof gaitScores !== 'object') {
    return null;
  }
  const basic = standardGaits.map(gait => gaitScores[gait]);
  if (!basic.every(isScore)) {
    return null;
  }
  const special = gaitScores.gaiting;
  if (special === null || special === undefined) {
    return basic.reduce((a, b) => a + b, 0) / basic.length;
  }
  if (!Array.isArray(special) || special.length === 0) {
    return null;
  }
  const specialScores = special.map(entry => entry?.score);
  if (!specialScores.every(isScore)) {
    return null;
  }
  const fifth = specialScores.reduce((a, b) => a + b, 0) / specialScores.length;
  return (basic.reduce((a, b) => a + b, 0) + fifth) / (basic.length + 1);
}

/**
 * The core data every horse must have to be judged. A missing value is never
 * replaced by an invented one: the settlement freezes the class and holds it
 * (Q-DESK-482).
 * @param {{ temperament: unknown, conformationScores: unknown, gaitScores: unknown }} horse
 * @returns {string[]} the broken parts ('temperament', 'conformation', 'gaits'), empty when whole
 */
export function brokenCoreInputs(horse) {
  const broken = [];
  if (conformationTemperamentPoints(horse.temperament) === null) {
    broken.push('temperament');
  }
  if (overallConformationOrNull(horse.conformationScores) === null) {
    broken.push('conformation');
  }
  if (movementScoreOrNull(horse.gaitScores) === null) {
    broken.push('gaits');
  }
  return broken;
}

/** Q-G6-FINAL. */
export const showHandlingRule = Object.freeze({
  neutral: 17.5,
  perTemperament: 5,
  perBreed: 5,
  perTrait: 2,
  max: 35,
});

/**
 * Show Handling (0..35) from the groom's growth items, hidden and revealed
 * alike, against the horse (Q-G6-FINAL). Only the horse's active (shown) traits
 * can match: a hidden trait does nothing.
 *
 * @param {unknown} items - the groom's GroomGrowthProfile.items
 * @param {{ temperament: string|null, breedId: number|null, activeTraitKeys: string[] }} horse
 * @returns {{ points: number, temperament: number, breed: number, traits: number }}
 */
export function showHandlingPoints(items, { temperament, breedId, activeTraitKeys }) {
  const list = Array.isArray(items) ? items : [];
  const traits = new Set(Array.isArray(activeTraitKeys) ? activeTraitKeys : []);
  const sign = item => (item.sign === 'negative' ? -1 : 1);
  let t = 0;
  let b = 0;
  let r = 0;
  for (const item of list) {
    if (item?.kind === 'temperament' && item.value === temperament) {
      t += sign(item);
    } else if (item?.kind === 'breed' && Number.isInteger(breedId) && item.value === breedId) {
      b = 1;
    } else if (item?.kind === 'trait' && traits.has(item.value)) {
      r += sign(item);
    }
  }
  t = Math.max(-1, Math.min(1, t));
  const rule = showHandlingRule;
  const raw = rule.neutral + rule.perTemperament * t + rule.perBreed * b + rule.perTrait * r;
  return { points: Math.max(0, Math.min(rule.max, raw)), temperament: t, breed: b, traits: r };
}

/** Q-DESK-479. */
export const turnoutRule = Object.freeze({ pointsPerDay: 5, windowDays: 7, max: 35 });

/**
 * @param {number} groomedDays - distinct Eastern dates in the window with a grooming
 * @returns {number} 0..35
 */
export function turnoutPoints(groomedDays) {
  const days = Math.max(0, Math.min(turnoutRule.windowDays, Math.trunc(groomedDays) || 0));
  return Math.min(turnoutRule.max, days * turnoutRule.pointsPerDay);
}

/** Q-DESK-480 / Q-DESK-481. */
export const readinessRule = Object.freeze({
  familiarityMax: 10,
  foalMax: 10,
  foalDays: 21,
  missingHistoryPoints: 5,
});

/**
 * The familiarity half of Handling Readiness: stored familiarity (0..100) / 10.
 * A pair already together when groom familiarity went live scores at least 5
 * (Q-DESK-481); the stored familiarity is never changed.
 * @param {{ familiarity: number, alreadyTogether: boolean }} input
 * @returns {number} 0..10
 */
export function familiarityPoints({ familiarity, alreadyTogether }) {
  const stored = Math.max(0, Math.min(100, Number(familiarity) || 0)) / 10;
  const points = alreadyTogether ? Math.max(readinessRule.missingHistoryPoints, stored) : stored;
  return Math.min(readinessRule.familiarityMax, points);
}

/**
 * The foal half of Handling Readiness: groomed days among the horse's first 21
 * days of life, 10/21 of a point each. A horse not born in the game has no foal
 * history to read and scores half, 5 (Q-DESK-481). A foal born here and never
 * groomed scores 0.
 * @param {{ bornInGame: boolean, groomedFoalDays: number }} input
 * @returns {number} 0..10
 */
export function foalHandlingPoints({ bornInGame, groomedFoalDays }) {
  if (!bornInGame) {
    return readinessRule.missingHistoryPoints;
  }
  const days = Math.max(0, Math.min(readinessRule.foalDays, Math.trunc(groomedFoalDays) || 0));
  return (days * readinessRule.foalMax) / readinessRule.foalDays;
}

/**
 * The 10-point Presentation Items part. The halter and lead rope moved on top
 * of the score (Q-DESK-530 / 531), and no other item has an approved value, so
 * the part pays 0 to every horse until Stacey rules (Equoria-k1p62.9 gap).
 */
export const presentationItemsPoints = 0;

/**
 * Presentation (0..100): Show Handling 35 + Turnout 35 + Readiness 20 + Items 10.
 * @param {{ showHandling: number, turnout: number, familiarity: number, foalHandling: number }} parts
 * @returns {number}
 */
export function presentationPoints({ showHandling, turnout, familiarity, foalHandling }) {
  return showHandling + turnout + familiarity + foalHandling + presentationItemsPoints;
}

/**
 * The judged base before the health and luck percentages, fractions kept.
 * @param {{ conformation: number, movement: number, presentation: number,
 *   temperamentPoints: number, bond: number }} input
 * @returns {number}
 */
export function conformationBaseScore({
  conformation,
  movement,
  presentation,
  temperamentPoints,
  bond,
}) {
  const w = conformationScoreWeights;
  const clampedBond = Math.max(0, Math.min(100, Number(bond) || 0));
  return (
    w.conformation * conformation +
    w.movement * movement +
    w.presentation * presentation +
    temperamentPoints +
    w.bond * clampedBond
  );
}
