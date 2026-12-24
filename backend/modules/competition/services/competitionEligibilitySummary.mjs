/** Competition entry eligibility for the horse summary endpoint. */

import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { getHorseAgeYears } from '../../../utils/horseAge.mjs';
import { getDisplayedHealth, horseHealthGrade } from '../../../utils/horseHealth.mjs';
import {
  ageRefusal,
  entryRefusalMessage,
  evaluateEntryRules,
  gaitingRefusal,
  loadActiveAssignments,
  loadActiveDisciplineTypes,
  riderRefusal,
} from '../../../utils/competitionEntryRules.mjs';
import { calculateHorseLevel } from '../rules/competitionLevels.mjs';
import { getDisciplineStats } from '../rules/disciplineRules.mjs';

/**
 * Get competition eligibility summary for a horse (GET /competition/eligibility).
 *
 * Equoria-576c0 B9: the verdict comes from the entry transaction's own rules
 * (utils/competitionEntryRules), so this never calls a horse eligible for an
 * entry the server refuses. Old contract: ageEligible was 3-21 from the age
 * column, traitEligible an epigenetic 'gaited' trait, no rider check and no
 * overall verdict. There is no show here, so "already entered", the level and the
 * Prestige rank a major event asks for (Equoria-3siaj.3) are not judged.
 *
 * @param {Object} horse - Horse row (dateOfBirth, healthStatus, gaitScores, ...)
 * @param {string} discipline - Competition discipline
 * @param {{ userId: string, db?: object, now?: Date }} options - the owner, for C10
 * @returns {Promise<Object>} Eligibility summary
 */
export async function getCompetitionEligibilitySummary(
  horse,
  discipline,
  { userId, db = prisma, now = new Date() } = {},
) {
  try {
    const assignment = (await loadActiveAssignments(db, [horse.id])).get(horse.id);
    const activeTypes = (await loadActiveDisciplineTypes(db, [horse.id])).get(horse.id);
    const code = evaluateEntryRules({
      show: { discipline },
      horse,
      assignment,
      activeTypes,
      userId,
      judgeLevel: false,
      now,
    });
    const disciplineStats = [...getDisciplineStats(discipline)];
    const displayedHealth = getDisplayedHealth(horse, now);
    const healthGrade = horseHealthGrade(horse, now);

    return {
      eligible: code === null,
      refusal: code ? { code, message: entryRefusalMessage(code, { activeTypes }) } : null,
      activeDisciplineTypes: activeTypes,
      horseLevel: calculateHorseLevel(horse, discipline),
      ageEligible: ageRefusal(horse.dateOfBirth, now) === null,
      riderEligible: riderRefusal(assignment, userId) === null,
      // Gaited: a gaited breed with named special gaits (Equoria-uszhf).
      traitEligible: gaitingRefusal(discipline, horse.gaitScores, horse.breed) === null,
      disciplineStats,
      currentAge: getHorseAgeYears(horse.dateOfBirth, now),
      healthStatus: displayedHealth,
      displayedHealth,
      healthGrade,
      disciplineScore: horse.disciplineScores?.[discipline] || 0,
    };
  } catch (error) {
    logger.error('[competitionEligibilitySummary] Error:', error.message);
    return {
      eligible: false,
      refusal: null,
      activeDisciplineTypes: [],
      horseLevel: 1,
      ageEligible: false,
      riderEligible: false,
      traitEligible: false,
      disciplineStats: [],
      currentAge: 0,
      healthStatus: 'Unknown',
      displayedHealth: 'Unknown',
      healthGrade: null,
      disciplineScore: 0,
    };
  }
}

/**
 * The discipline types a horse is active in (0-3), by the same rule the entry
 * check uses (loadActiveDisciplineTypes). Equoria-glwx5: the horse page and the
 * show entry screen name them; a count is never shown.
 *
 * @param {number} horseId
 * @param {{ db?: object }} [options]
 * @returns {Promise<string[]>} sorted, unique
 */
export async function getActiveDisciplineTypes(horseId, { db = prisma } = {}) {
  return (await loadActiveDisciplineTypes(db, [horseId])).get(horseId) ?? [];
}
