// Equoria-pq3oi: relocated from backend/models/ to backend/modules/horses/models/.
// Paths adjusted for the new depth (models→horses→modules→backend→repo).
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { gameYearsFromDays, getHorseAgeDays } from '../../../utils/horseAge.mjs';
import { isFoalAge } from '../../../constants/schema.mjs';
import {
  bondMilestoneThresholds,
  detectAndRecordFoalMilestonesCore,
  firstTraitMilestoneId,
} from '../services/foalMilestoneService.mjs';
import AppError from '../../../errors/AppError.mjs';
import { readStoredText } from '../../../constants/storedText.mjs';

// Equoria-fr2kg (owner ruling 2026-10-14/15): foal enrichment is the groom's
// job and there is no graduation. The player-run getAvailableActivities (day
// 0-6 table), completeActivity, completeEnrichmentActivity and graduateFoal
// were AI inventions and were removed; this model serves the development read.

const displayMilestones = new Set([
  ...bondMilestoneThresholds.map(({ id }) => id),
  firstTraitMilestoneId,
]);

function parseFoalId(foalId) {
  const parsedFoalId = parseInt(foalId, 10);
  if (isNaN(parsedFoalId) || parsedFoalId <= 0) {
    throw new Error('Foal ID must be a positive integer');
  }
  return parsedFoalId;
}

/**
 * Get foal development data including current status and activity history
 * @param {number} foalId - ID of the foal
 * @param {string} [ownerId] - Required current owner for an authenticated player read
 * @returns {Object} - Foal development data with current status and activity log
 * @throws {Error} - If validation fails or database error occurs
 */
async function getFoalDevelopment(foalId, ownerId) {
  const parsedFoalId = parseFoalId(foalId);

  logger.info(`[foalModel.getFoalDevelopment] Getting development data for foal ${parsedFoalId}`);

  const development = await prisma.$transaction(
    async tx => {
      // Grooming locks Horse before updating bond, activity and milestones.
      // Take the same lock before reading those fields or checking current ownership.
      await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${parsedFoalId} FOR UPDATE`;
      const foal = await tx.horse.findUnique({
        where: { id: parsedFoalId, ...(ownerId === undefined ? {} : { userId: ownerId }) },
        select: {
          id: true,
          name: true,
          dateOfBirth: true,
          bondScore: true,
          breed: { select: { name: true } },
          user: { select: { firstName: true } },
          foalDevelopment: { select: { id: true } },
        },
      });

      if (!foal) {
        // Equoria-4xwyi: typed 404 (AppError) so foalController.getFoalDevelopmentHandler
        // can detect not-found by type, not error.message.includes('not found'). Raw
        // AppError preserves the exact 'Foal not found' message the controller echoes.
        throw new AppError('Foal not found', 404);
      }

      const now = new Date();
      const ageInDays = getHorseAgeDays(foal.dateOfBirth, now);
      const ageInWeeks = gameYearsFromDays(ageInDays);
      if (!isFoalAge(ageInWeeks)) {
        throw new Error('Horse is not a foal (age 3 or older)');
      }

      // Keep the development record available to the next-actions feed.
      if (!foal.foalDevelopment) {
        await tx.$executeRaw`
          INSERT INTO "foal_development" ("foalId", "updatedAt")
          VALUES (${parsedFoalId}, NOW())
          ON CONFLICT ("foalId") DO NOTHING`;
      }

      const activityHistory = await tx.foalActivity.findMany({
        where: { foalId: parsedFoalId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });

      // Keep display badges current even if the foal has never had a groom interaction.
      const { completedMilestones: milestoneStore } = await detectAndRecordFoalMilestonesCore(
        tx,
        parsedFoalId,
        { now },
      );

      return {
        foal: {
          id: foal.id,
          name: foal.name,
          age: ageInWeeks,
          breed: foal.breed?.name || 'Unknown',
          owner: readStoredText(foal.user?.firstName) || 'Unknown',
        },
        ageInDays,
        ageInWeeks,
        birthDate: foal.dateOfBirth.toISOString(),
        bondScore: foal.bondScore,
        // Owner ruling Q-DESK-540 A (2026-12-08, Equoria-tj2j9): the bond number
        // stays, but each grooming's bond change is not sent; it would show a
        // groom's hidden like or dislike (6 or 4 instead of 5) before the stars
        // reveal it. The stored row keeps it. Old contract: activityHistory[].bondingChange.
        activityHistory: activityHistory.map(activity => ({
          id: activity.id,
          day: activity.day,
          activityType: activity.activityType,
          outcome: activity.outcome,
          description: activity.description,
          timestamp: activity.createdAt,
        })),
        completedMilestones: toCompletedMilestonesArray(milestoneStore),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );

  logger.info(`[foalModel.getFoalDevelopment] Retrieved development data for foal ${parsedFoalId}`);
  return development;
}

/**
 * Transform the persisted FoalDevelopment.completedMilestones JSONB store into
 * the persisted response contract: Array<{ id, timestamp }>.
 *
 * The store is a JSONB map of `{ <milestoneId>: <ISO timestamp> }`. Prisma
 * returns JSONB as JsonValue (may be null / primitive / array / object), so a
 * full four-part type guard (CONTRIBUTING.md § JSONB) precedes any read.
 *
 * @param {import('@prisma/client').Prisma.JsonValue} store
 * @returns {Array<{ id: string, timestamp: string }>}
 */
function toCompletedMilestonesArray(store) {
  if (store === null || store === undefined || typeof store !== 'object' || Array.isArray(store)) {
    return [];
  }
  return Object.entries(store)
    .filter(([id, timestamp]) => displayMilestones.has(id) && typeof timestamp === 'string')
    .map(([id, timestamp]) => ({ id, timestamp }));
}

export { getFoalDevelopment };
