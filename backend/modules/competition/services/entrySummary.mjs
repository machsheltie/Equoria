/**
 * GET /api/v1/competition/entry-summary (Equoria-r29zc): one line for each of the player's own
 * horses, so the Arena can list them beside the shows: how many open entries the horse has, the
 * discipline types it is active in, why no ridden show takes it, and whether the entry window
 * offers it (only the Active barn's horses while there is one, BF-03).
 *
 * The refusal is the shared entry rules' own, asked without a show: age, health and rider. A
 * young horse refused here may still enter Conformation Shows. Nothing here writes.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  activeEntryShowWhere,
  entryRefusalMessage,
  entryRuleHorseSelect,
  evaluateEntryRules,
  loadActiveAssignments,
  loadActiveDisciplineTypes,
} from '../../../utils/competitionEntryRules.mjs';
import { readEntryBarn } from '../../horses/index.mjs';

/**
 * @param {{ userId: string, db?: object, now?: Date }} input
 * @returns {Promise<{ horses: Array<{ horseId: number, openEntries: number,
 *   activeDisciplines: string[], refusal: { code: string, reason: string }|null,
 *   offered: boolean }> }>} by horse name
 */
export async function getEntrySummary({ userId, db = prisma, now = new Date() }) {
  const [horses, { offers }] = await Promise.all([
    db.horse.findMany({
      where: { userId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, customBarnId: true, ...entryRuleHorseSelect },
    }),
    readEntryBarn(db, userId),
  ]);
  const ids = horses.map(({ id }) => id);
  const [assignments, typesByHorse, entryCounts] = await Promise.all([
    loadActiveAssignments(db, ids),
    loadActiveDisciplineTypes(db, ids),
    db.showEntry.groupBy({
      by: ['horseId'],
      where: { horseId: { in: ids }, show: activeEntryShowWhere },
      _count: { _all: true },
    }),
  ]);
  const openEntries = new Map(entryCounts.map(({ horseId, _count }) => [horseId, _count._all]));

  return {
    horses: horses.map(horse => {
      const code = evaluateEntryRules({
        show: { showType: 'ridden' },
        horse,
        assignment: assignments.get(horse.id),
        userId,
        judgeLevel: false,
        now,
      });
      return {
        horseId: horse.id,
        openEntries: openEntries.get(horse.id) ?? 0,
        activeDisciplines: typesByHorse.get(horse.id),
        refusal: code && { code, reason: entryRefusalMessage(code) },
        offered: offers(horse),
      };
    }),
  };
}
