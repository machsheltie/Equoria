/**
 * Breeding Prediction Service
 *
 * The per-horse breeding data summary (GET /horses/:id/breeding-data).
 *
 * Owner ruling 2026-10-19 (Equoria-6dace fix round 1): the pair inheritance
 * functions that read BOTH parents' raw trait history — another player's
 * hidden traits included — had no caller and were deleted
 * (calculateInheritanceProbabilities, calculateFlagInheritanceScore,
 * predictOffspringTraits). Breeding predictions live in the prediction
 * services, which read through predictionHorseView.
 *
 * Business Rules:
 * - Only traits before age 4 are considered
 * - History rows of traits still hidden on the horse are not counted
 * - A trait's rarity is never sent and never scored here: players do not see
 *   how rare a trait is (owner ruling 2026-10-27, q112), and the breeding-
 *   quality label gives no bonus for rare traits, which hinted at which traits
 *   are rare (owner ruling 2026-10-28, q170; Equoria-qw4kp).
 * - No trait category counts (owner ruling 2026-10-28, q169): the six old
 *   categories did not fit the twenty-trait roster.
 * - No breeding compatibility block (owner ruling 2026-10-28, q167; Equoria-
 *   8grnh): no genetics reports for players.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { NotFoundError } from '../../../errors/index.mjs';
import { hiddenTraitSet, publicTraitModifiers, getTraitsByType } from '../../traits/index.mjs';

// Constants for inheritance calculations
const ageCutoffDays = 1460; // 4 years in days

// Negative traits, keyed on the twenty-trait roster's polarity (q135) from
// modules/traits/rules/epigeneticTraits.mjs, their one source (Equoria-qw4kp).
const negativeTraits = Object.freeze(getTraitsByType('negative'));

/**
 * Generate comprehensive breeding data for a horse
 * @param {number} horseId - ID of the horse
 * @returns {Object} Complete breeding data summary
 */
export async function generateBreedingData(horseId) {
  logger.info(
    `[breedingPredictionService.generateBreedingData] Generating breeding data for horse ${horseId}`,
  );

  // Get horse basic info
  const horse = await prisma.horse.findUnique({
    where: { id: horseId },
    select: {
      id: true,
      name: true,
      sex: true,
      epigeneticModifiers: true,
    },
  });

  if (!horse) {
    // Equoria-4xwyi: throw a TYPED NotFoundError (AppError subclass, statusCode
    // 404) instead of a plain Error so the horseBreedingRoutes /:id/breeding-data
    // handler can detect not-found by type (AppError.isAppError +
    // statusCode===404) rather than the fragile error.message.includes('not
    // found') string-sniff (the Equoria-93lhj antipattern). NotFoundError('Horse',
    // horseId) yields the identical message 'Horse with ID <id> not found', so the
    // existing 404 response body is preserved verbatim.
    throw new NotFoundError('Horse', horseId);
  }

  // Get trait history for summary. Rows naming a trait still hidden on the
  // horse are not counted: per-category counts would hint at it (owner ruling
  // 2026-10-19, Equoria-6dace).
  const hiddenTraits = [...hiddenTraitSet(horse.epigeneticModifiers)];
  const traitHistory = await prisma.traitHistoryLog.findMany({
    where: {
      horseId,
      ageInDays: { lt: ageCutoffDays },
      traitName: { notIn: hiddenTraits },
    },
    orderBy: { ageInDays: 'asc' },
  });

  // Calculate trait summary
  const traitSummary = {
    totalTraits: traitHistory.length,
    epigeneticTraits: traitHistory.filter(t => t.isEpigenetic).length,
    negativeTraits: traitHistory.filter(t => negativeTraits.includes(t.traitName)).length,
    traitsBySource: {
      milestone: traitHistory.filter(t => t.sourceType === 'milestone').length,
      groom: traitHistory.filter(t => t.sourceType === 'groom').length,
      breeding: traitHistory.filter(t => t.sourceType === 'breeding').length,
      environmental: traitHistory.filter(t => t.sourceType === 'environmental').length,
    },
    averageBondScore:
      traitHistory.length > 0
        ? traitHistory.reduce((sum, t) => sum + (t.bondScore || 50), 0) / traitHistory.length
        : 50,
    averageInfluenceScore:
      traitHistory.length > 0
        ? traitHistory.reduce((sum, t) => sum + (t.influenceScore || 0), 0) / traitHistory.length
        : 0,
  };

  // Unrevealed hidden traits: a count only, never named (Equoria-6dace).
  const { positive, negative, hiddenCount } = publicTraitModifiers(horse.epigeneticModifiers);
  const epigeneticFlags = {
    positive,
    negative,
    hiddenCount,
    totalFlags: positive.length + negative.length + hiddenCount,
  };

  const result = {
    horseId,
    horseName: horse.name,
    sex: horse.sex,
    traitSummary,
    epigeneticFlags,
    hasInsufficientData: traitHistory.length === 0,
    breedingQuality: calculateBreedingQuality(traitSummary, epigeneticFlags),
    generatedAt: new Date(),
  };

  logger.info(
    `[breedingPredictionService.generateBreedingData] Generated breeding data for horse ${horseId} with ${traitSummary.totalTraits} traits`,
  );

  return result;
}

/**
 * Calculate overall breeding quality score
 * @param {Object} traitSummary - Trait summary data
 * @param {Object} epigeneticFlags - Epigenetic flags data
 * @returns {string} Breeding quality assessment
 */
function calculateBreedingQuality(traitSummary, epigeneticFlags) {
  let score = 0;

  // Trait quantity (max 3 points)
  if (traitSummary.totalTraits >= 6) {
    score += 3;
  } else if (traitSummary.totalTraits >= 4) {
    score += 2;
  } else if (traitSummary.totalTraits >= 2) {
    score += 1;
  }

  // No rare-trait points (owner ruling 2026-10-28, q170).

  // Epigenetic flags (max 2 points). Only revealed, active traits count: a hidden
  // trait has no effect until it is revealed (owner ruling 2026-10-19,
  // Equoria-q4uem.17), so hiddenCount (in totalFlags) earns nothing.
  const activeFlags = epigeneticFlags.positive.length + epigeneticFlags.negative.length;
  if (activeFlags >= 3) {
    score += 2;
  } else if (activeFlags >= 1) {
    score += 1;
  }

  // Negative trait penalty
  score -= traitSummary.negativeTraits;

  // Bond score bonus (max 1 point)
  if (traitSummary.averageBondScore >= 80) {
    score += 1;
  }

  // Determine quality level
  if (score >= 7) {
    return 'exceptional';
  }
  if (score >= 5) {
    return 'excellent';
  }
  if (score >= 3) {
    return 'good';
  }
  if (score >= 1) {
    return 'fair';
  }
  return 'poor';
}
