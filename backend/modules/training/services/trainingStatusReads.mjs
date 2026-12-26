/**
 * What the training status reads from the database (Equoria-o4ziu).
 *
 * getTrainingStatus and the eligibility check behind it (canTrain) work out their answer from
 * these reads, so there is one set of rules whether one discipline is asked or all of them:
 *
 *  - freshTrainingReads: every call reads again. The train call, the eligibility check and the
 *    one-discipline status use it.
 *  - sharedTrainingReads: the horse, its trainer and its training history are read once and
 *    shared by every discipline of ONE request (the all-disciplines status). Never keep it
 *    beyond that request: it is not a cache, and the horse can change.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { getHorseById } from '../../horses/index.mjs';
import { getAnyRecentTraining, getLastTrainingDate } from './trainingModelService.mjs';
import { trainerRefusalReason, trainerStarShareFor } from './trainingEligibility.mjs';

/**
 * @param {number|string} horseId
 */
export function freshTrainingReads(horseId) {
  return {
    horse: () => getHorseById(horseId),
    trainerRefusal: horse => trainerRefusalReason(horse),
    lastTrainingIn: discipline => getLastTrainingDate(horseId, discipline),
    lastTraining: () => getAnyRecentTraining(horseId),
    starShare: () => trainerStarShareFor(parseInt(horseId, 10)),
  };
}

/** Runs `read` on the first call only; later calls share its result, or its failure. */
function once(read) {
  let result = null;
  return (...args) => (result ??= read(...args));
}

/** The newest session in each trained discipline, and the newest of all: one statement. */
async function trainingDates(horseId) {
  const rows = await prisma.trainingLog.groupBy({
    by: ['discipline'],
    where: { horseId },
    _max: { trainedAt: true },
  });
  const byDiscipline = new Map(rows.map(row => [row.discipline, row._max.trainedAt]));
  let latest = null;
  for (const trainedAt of byDiscipline.values()) {
    if (latest === null || trainedAt > latest) {
      latest = trainedAt;
    }
  }
  return { byDiscipline, latest };
}

/**
 * @param {number} horseId - a positive integer
 */
export function sharedTrainingReads(horseId) {
  const fresh = freshTrainingReads(horseId);
  const dates = once(() => trainingDates(horseId));
  return {
    horse: once(fresh.horse),
    trainerRefusal: once(fresh.trainerRefusal),
    lastTrainingIn: async discipline => (await dates()).byDiscipline.get(discipline) ?? null,
    lastTraining: async () => (await dates()).latest,
    starShare: once(fresh.starShare),
  };
}
