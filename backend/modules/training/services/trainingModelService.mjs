import prisma from '../../../../packages/database/prismaClient.mjs';
import DatabaseError from '../../../errors/DatabaseError.mjs';
import logger from '../../../utils/logger.mjs';
import { getHorseAgeYears, liveHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { breedAllowsDiscipline } from '../../../utils/gaitedBreed.mjs';
import { getAllDisciplines } from '../../../utils/statMap.mjs';
import { asFlagObject } from '../../../utils/jsonbArrayGuard.mjs';
import {
  horseIdsWithTrainer,
  trainerRequiredReason,
  trainingRefusal,
  trainingRefusalReason,
} from './trainingEligibility.mjs';

/**
 * Log a training session for a horse in a specific discipline
 * @param {Object} trainingData - Training session data
 * @param {number} trainingData.horseId - ID of the horse being trained
 * @param {string} trainingData.discipline - Discipline being trained
 * @returns {Object} - Created training log record
 * @throws {Error} - If validation fails or database error occurs
 */
async function logTrainingSession({ horseId, discipline }) {
  try {
    // Validate required fields
    if (horseId === undefined || horseId === null) {
      throw new Error('Horse ID is required');
    }

    if (!discipline) {
      throw new Error('Discipline is required');
    }

    // Validate horseId is a positive integer
    const parsedHorseId = parseInt(horseId, 10);
    if (isNaN(parsedHorseId) || parsedHorseId <= 0) {
      throw new Error('Horse ID must be a positive integer');
    }

    logger.info(
      `[trainingModel.logTrainingSession] Logging training session for horse ${parsedHorseId} in ${discipline}`,
    );

    // Insert training log record using Prisma
    const trainingLog = await prisma.trainingLog.create({
      data: {
        horseId: parsedHorseId,
        discipline,
        trainedAt: new Date(),
      },
    });

    logger.info(
      `[trainingModel.logTrainingSession] Successfully logged training session: ID ${trainingLog.id}`,
    );

    return trainingLog;
  } catch (error) {
    logger.error(`[trainingModel.logTrainingSession] Database error: ${error.message}`);
    throw new Error(`Database error: ${error.message}`, { cause: error });
  }
}

/**
 * Get the most recent training date for a horse in a specific discipline
 * @param {number} horseId - ID of the horse
 * @param {string} discipline - Discipline to check
 * @returns {Date|null} - Most recent training date or null if never trained
 * @throws {Error} - If validation fails or database error occurs
 */
async function getLastTrainingDate(horseId, discipline) {
  try {
    // Validate horseId is a positive integer
    const parsedHorseId = parseInt(horseId, 10);
    if (isNaN(parsedHorseId) || parsedHorseId <= 0) {
      throw new Error('Horse ID must be a positive integer');
    }

    // Validate discipline is provided
    if (!discipline) {
      throw new Error('Discipline is required');
    }

    logger.info(
      `[trainingModel.getLastTrainingDate] Checking last training date for horse ${parsedHorseId} in ${discipline}`,
    );

    // Query for most recent training date using Prisma
    const trainingLog = await prisma.trainingLog.findFirst({
      where: {
        horseId: parsedHorseId,
        discipline,
      },
      orderBy: {
        trainedAt: 'desc',
      },
    });

    if (!trainingLog) {
      logger.info(
        `[trainingModel.getLastTrainingDate] No training records found for horse ${parsedHorseId} in ${discipline}`,
      );
      return null;
    }

    const lastTrainingDate = trainingLog.trainedAt;
    logger.info(
      `[trainingModel.getLastTrainingDate] Last training date for horse ${parsedHorseId} in ${discipline}: ${lastTrainingDate}`,
    );

    return lastTrainingDate;
  } catch (error) {
    logger.error(`[trainingModel.getLastTrainingDate] Database error: ${error.message}`);
    throw new Error(`Database error: ${error.message}`, { cause: error });
  }
}

/**
 * Get the age of a horse from the database
 * @param {number} horseId - ID of the horse
 * @returns {number|null} - Age of the horse or null if horse not found
 * @throws {Error} - If validation fails or database error occurs
 */
async function getHorseAge(horseId) {
  try {
    // Validate horseId is a positive integer
    const parsedHorseId = parseInt(horseId, 10);
    if (isNaN(parsedHorseId) || parsedHorseId <= 0) {
      throw new Error('Horse ID must be a positive integer');
    }

    logger.info(`[trainingModel.getHorseAge] Getting age for horse ${parsedHorseId}`);

    // Query for horse dateOfBirth using Prisma
    const horse = await prisma.horse.findUnique({
      where: { id: parsedHorseId },
      select: { dateOfBirth: true },
    });

    if (!horse || !horse.dateOfBirth) {
      logger.info(
        `[trainingModel.getHorseAge] Horse ${parsedHorseId} not found or missing dateOfBirth`,
      );
      return null;
    }

    // Equoria-ffsi: age MUST be canonical game-years (1 game-week = 1
    // game-year, floor(realDays / 7)) — NOT calendar-years. trainingController
    // gates training eligibility on age >= 3; the old /365.25 calendar math
    // wrongly blocked horses that are 3+ game-years old (21+ real days) but
    // < 3 real calendar years. Delegate to the canonical helper.
    const age = getHorseAgeYears(horse.dateOfBirth);

    logger.info(`[trainingModel.getHorseAge] Horse ${parsedHorseId} is ${age} years old`);

    return age;
  } catch (error) {
    logger.error(`[trainingModel.getHorseAge] Database error: ${error.message}`);
    throw new Error(`Database error: ${error.message}`, { cause: error });
  }
}

/**
 * When a horse's training cooldown ends, from Horse.trainingCooldown, the one
 * source of truth (Equoria-w0qb7). The train call claims it atomically
 * (trainingSessionTx), so every reader of "can this horse train yet" asks here
 * instead of inferring it from TrainingLog, which is history only.
 *
 * @param {Date|string|null|undefined} trainingCooldown - the column value
 * @param {Date} [now]
 * @returns {Date|null} the end of the running cooldown, or null when none is running
 */
function activeTrainingCooldownEnd(trainingCooldown, now = new Date()) {
  if (!trainingCooldown) {
    return null;
  }
  const end = new Date(trainingCooldown);
  return Number.isNaN(end.getTime()) || end <= now ? null : end;
}

/**
 * Get the most recent training date for a horse across all disciplines
 * @param {number} horseId - ID of the horse
 * @returns {Date|null} - Most recent training date across all disciplines or null if never trained
 * @throws {Error} - If validation fails or database error occurs
 */
async function getAnyRecentTraining(horseId) {
  try {
    // Validate horseId is a positive integer
    const parsedHorseId = parseInt(horseId, 10);
    if (isNaN(parsedHorseId) || parsedHorseId <= 0) {
      throw new Error('Horse ID must be a positive integer');
    }

    logger.info(
      `[trainingModel.getAnyRecentTraining] Checking most recent training date for horse ${parsedHorseId} across all disciplines`,
    );

    // Query for most recent training date across all disciplines using Prisma
    const trainingLog = await prisma.trainingLog.findFirst({
      where: {
        horseId: parsedHorseId,
      },
      orderBy: {
        trainedAt: 'desc',
      },
    });

    if (!trainingLog) {
      logger.info(
        `[trainingModel.getAnyRecentTraining] No training records found for horse ${parsedHorseId}`,
      );
      return null;
    }

    const lastTrainingDate = trainingLog.trainedAt;
    logger.info(
      `[trainingModel.getAnyRecentTraining] Most recent training date for horse ${parsedHorseId}: ${lastTrainingDate} (discipline: ${trainingLog.discipline})`,
    );

    return lastTrainingDate;
  } catch (error) {
    logger.error(`[trainingModel.getAnyRecentTraining] Database error: ${error.message}`);
    throw new Error(`Database error: ${error.message}`, { cause: error });
  }
}

/**
 * Get all horses owned by a user that are eligible for training in at least one discipline
 * @param {string} userId - UUID of the user
 * @returns {Array} - Array of horses with their trainable disciplines
 * @throws {Error} - If validation fails or database error occurs
 */
async function getTrainableHorses(userId) {
  try {
    // Validate input parameters
    if (!userId) {
      throw new Error('User ID is required');
    }

    logger.info(
      `[trainingModelService.getTrainableHorses] Getting trainable horses for user ${userId}`,
    );

    const player = await prisma.user
      .findUnique({
        where: { id: userId },
        select: {
          id: true,
          horses: {
            select: {
              id: true,
              name: true,
              sex: true,
              age: true,
              dateOfBirth: true,
              phenotype: true,
              disciplineScores: true,
              trainingCooldown: true,
              healthStatus: true,
              lastFedDate: true,
              hungerSince: true,
              lastVettedDate: true,
              inFoalSinceDate: true,
              breed: { select: { name: true, breedGeneticProfile: true } },
            },
          },
        },
      })
      .catch(error => {
        throw new DatabaseError(`Lookup failed: ${error.message}`);
      });

    if (!player) {
      logger.warn(`[trainingModelService.getTrainableHorses] User ${userId} not found`);
      return [];
    }

    if (!player.horses || player.horses.length === 0) {
      logger.info(`[trainingModelService.getTrainableHorses] User ${userId} has no horses`);
      return [];
    }

    // All 24 disciplines — Gaited filtered per horse breed
    const allDisciplines = getAllDisciplines();

    const allHorses = [];
    // One lookup for the whole stable: a horse with no trainer cannot train
    // (owner ruling 2026-10-26, Equoria-r8a6h), the same rule the train call applies.
    const withTrainer = await horseIdsWithTrainer(player.horses.map(h => h.id));

    for (const horse of player.horses) {
      try {
        // The live age (Equoria-5b2nj): a birthday the nightly job has not
        // recorded yet counts at once; the same rule the train call applies.
        const effectiveAge = liveHorseAgeYears(horse);

        // Gaited is only available to gaited breeds (owner ruling 2026-10-19,
        // Equoria-uszhf); the same rule the train call applies.
        const availableDisciplines = allDisciplines.filter(d =>
          breedAllowsDiscipline(horse.breed, d),
        );

        // Equoria-lvjy: ageYears is computed from dateOfBirth at response
        // time (not the cached horse.age column). The legacy `age` field
        // continues to surface the cached/effective integer for backwards
        // compat during the Equoria-son6 → Equoria-x49d rollout.
        // Equoria-7l75: phenotype surfaced for HorseCard.tsx coat-color chip
        // (sibling fix of tkyx for the /horses list endpoint).
        const horseData = {
          id: horse.id,
          horseId: horse.id,
          name: horse.name,
          age: effectiveAge,
          ageYears: getHorseAgeYears(horse.dateOfBirth),
          // No horse-wide level (owner ruling 2026-10-28, q227, Equoria-vtgeh): Horse
          // Points are not a level; a level exists only per discipline.
          breed: horse.breed?.name ?? null,
          sex: liveHorseSex(horse) ?? null,
          phenotype: horse.phenotype ?? null,
          trainableDisciplines: availableDisciplines,
          // disciplineScores is a Json column: asFlagObject (Equoria-8sic9) so a
          // drifted string/array/null yields [] rather than Object.entries garbage.
          bestDisciplines: Object.entries(asFlagObject(horse.disciplineScores))
            .sort(([, a], [, b]) => b - a)
            .slice(0, 3)
            .map(([name]) => name),
          nextEligibleAt: null,
          // The server's verdict, from the same rules the train call applies (age
          // window, Fair-or-better health: Equoria-du9bn), so a client never
          // has to re-derive it. Cooldown is reported by nextEligibleAt below.
          canTrain: true,
          ineligibleReason: null,
        };

        // Age and health refusals use effectiveAge so horses with a stale dateOfBirth
        // but a correct stored age field are not incorrectly blocked
        const refusal = trainingRefusalReason(horse, effectiveAge);
        if (refusal) {
          horseData.canTrain = false;
          horseData.ineligibleReason = refusal;
          horseData.trainableDisciplines = [];
          allHorses.push(horseData);
          continue;
        }

        if (!withTrainer.has(horse.id)) {
          horseData.canTrain = false;
          horseData.ineligibleReason = trainerRequiredReason(horse.name);
          horseData.ineligibleCode = trainingRefusal.trainerRequired;
          horseData.trainableDisciplines = [];
          allHorses.push(horseData);
          continue;
        }

        // Cooldown check: Horse.trainingCooldown is the single source of truth
        // (Equoria-w0qb7); the train call claims that same column.
        const cooldownEnd = activeTrainingCooldownEnd(horse.trainingCooldown);
        if (cooldownEnd) {
          horseData.nextEligibleAt = cooldownEnd.toISOString();
          horseData.canTrain = false;
        }

        allHorses.push(horseData);
      } catch (error) {
        logger.warn(
          `[trainingModelService.getTrainableHorses] Error checking training eligibility for horse ${horse.id}: ${error.message}`,
        );
      }
    }

    logger.info(
      `[trainingModelService.getTrainableHorses] Returning ${allHorses.length} horses for user ${userId}`,
    );
    return allHorses;
  } catch (error) {
    logger.error(
      `[trainingModelService.getTrainableHorses] Error getting trainable horses: ${error.message}`,
    );
    throw new Error(`Failed to get trainable horses: ${error.message}`, { cause: error });
  }
}

export {
  logTrainingSession,
  getLastTrainingDate,
  getHorseAge,
  getAnyRecentTraining,
  getTrainableHorses,
  activeTrainingCooldownEnd,
};
