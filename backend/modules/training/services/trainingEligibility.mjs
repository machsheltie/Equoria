/**
 * Why a horse may not be trained, by age and health (Equoria-du9bn).
 *
 * The one place these refusals are decided: the train call's eligibility check
 * (trainingController.canTrain) and the trainable-horses list both ask here, so
 * the list can never call a horse ready that the train call refuses. Cooldown
 * and discipline requirements are separate and stay with their callers.
 *
 * Rules (owner rulings 2026-10-23): the active-age window is 3-20 inclusive
 * (constants/horseAgePolicy.mjs; retirement at 21), and a horse must be Fair
 * or better to train (hasBadHealth, the same gate as breeding and every show
 * entry). There is no injury system: a stored legacy vet finding 'Injured'
 * reads as Bad health and is refused in health words (Q-DESK-477). A trainer is required (owner ruling
 * 2026-10-26, Equoria-r8a6h): a horse with no assigned trainer does not train,
 * and every surface says so with the same coded refusal.
 */

import { minActiveAgeYears, maxActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { badHealthMessage, hasBadHealth } from '../../../utils/horseHealth.mjs';
import { competitionDisciplines } from '../../competition/index.mjs';

// Obedience Training has a weekly training score but has no ridden show.
const trainingDisciplines = [...competitionDisciplines, 'Obedience Training'];

const disciplineKey = value =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');

/**
 * The canonical discipline name ('Show Jumping', 'Gaited') for a requested one,
 * whatever its case or separators ('show-jumping', 'gaited'), or null when it
 * names no discipline (Equoria-i42xr). Every training read and write uses the
 * canonical name, so the Gaited breed gate and the disciplineScores key always
 * see the one spelling.
 *
 * @param {unknown} discipline
 * @returns {string|null}
 */
export function canonicalTrainingDiscipline(discipline) {
  if (typeof discipline !== 'string' || discipline.trim() === '') {
    return null;
  }
  const wanted = disciplineKey(discipline);
  return trainingDisciplines.find(name => disciplineKey(name) === wanted) ?? null;
}

/** The authored reason a request naming no discipline is refused. */
export const unknownDisciplineReason = 'That is not a discipline a horse can train in';

/**
 * @param {{ name?: string|null, healthStatus?: string|null }} horse - with the
 *   fields hasBadHealth reads (age, lastFedDate, lastVettedDate, healthStatus)
 * @param {number} effectiveAge - the horse's age in game-years
 * @returns {string|null} the player-facing reason it cannot train, or null
 */
export function trainingRefusalReason(horse, effectiveAge) {
  if (effectiveAge < minActiveAgeYears) {
    return 'Horse is under age';
  }
  if (effectiveAge > maxActiveAgeYears) {
    return 'Horse is too old to train';
  }
  // The stored legacy finding 'Injured' (case-insensitive against casing drift; a
  // null status is not it) is Bad health, refused in health words (Q-DESK-477).
  if (
    String(horse.healthStatus ?? '')
      .trim()
      .toLowerCase() === 'injured'
  ) {
    return 'A horse in Bad health cannot train - visit the Vet';
  }
  if (hasBadHealth(horse)) {
    return badHealthMessage(horse.name ?? 'This horse', 'train');
  }
  return null;
}

/** Machine-readable `code` for a refused training session; for branching, never shown. */
export const trainingRefusal = Object.freeze({
  trainerRequired: 'trainerRequired',
  // The horse may have a trainer, but it could not be read (503, Equoria-jt69g).
  trainerUnavailable: 'trainerUnavailable',
});

/** The authored reason a horse with no assigned trainer cannot train. */
export const trainerRequiredReason = horseName =>
  `${horseName ?? 'This horse'} needs a trainer before training. Assign a trainer first.`;

/**
 * The horses among `horseIds` that have an active, not-retired assigned
 * trainer. One query, used by the train call, the verdict and the list alike.
 *
 * @param {number[]} horseIds
 * @param {object} [client] - a Prisma client
 * @returns {Promise<Set<number>>}
 */
export async function horseIdsWithTrainer(horseIds, client = prisma) {
  if (horseIds.length === 0) {
    return new Set();
  }
  const rows = await client.trainerAssignment.findMany({
    where: { horseId: { in: horseIds }, isActive: true, trainer: { retired: false } },
    select: { horseId: true },
  });
  return new Set(rows.map(r => r.horseId));
}

/**
 * The horse's trainer, and what its next session would earn from the trainer's stars, for
 * the training status and sheet (Q-DESK-974 A): nextSessionGain's input, read with the same
 * trainer rule and order as the training transaction. Null when no trainer is assigned.
 *
 * `carry` is hidden from players (Horse.trainerStarCarry): never send it.
 *
 * @param {number} horseId
 * @param {object} [client] - a Prisma client
 * @returns {Promise<{ name: string, starLevel: string, carry: number }|null>}
 */
export async function trainerStarShareFor(horseId, client = prisma) {
  const row = await client.trainerAssignment.findFirst({
    where: { horseId, isActive: true, trainer: { retired: false } },
    orderBy: { id: 'asc' },
    select: {
      trainer: { select: { firstName: true, lastName: true, starLevel: true } },
      horse: { select: { trainerStarCarry: true } },
    },
  });
  return row
    ? {
        name: `${row.trainer.firstName} ${row.trainer.lastName}`,
        starLevel: row.trainer.starLevel,
        carry: row.horse.trainerStarCarry,
      }
    : null;
}

/**
 * @param {{ id: number, name?: string|null }} horse
 * @returns {Promise<string|null>} the player-facing reason, or null when a trainer is assigned
 */
export async function trainerRefusalReason(horse) {
  const withTrainer = await horseIdsWithTrainer([horse.id]);
  return withTrainer.has(horse.id) ? null : trainerRequiredReason(horse.name);
}
