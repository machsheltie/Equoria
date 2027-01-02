/**
 * Prestige ranks and major events for the entry suites (Equoria-3siaj.3).
 *
 * A horse is given its rank and every rank below it in that kind of competition, as the rank
 * judging records them. A major event is the game's own show (no host, creator or club) with a
 * real key: every event built here gets a week of its own, because the database refuses the same
 * event twice.
 */

import { randomInt } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  overallPrestigeScope,
  prestigeRanks,
  prestigeScopeOf,
} from '../../../../constants/prestigeRanks.mjs';
import { majorEventKey, registryChampionshipKey } from '../../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../../rules/showHostingLimits.mjs';

const weekMs = 7 * 24 * 60 * 60 * 1000;
const firstWeek = Date.UTC(2100, 0, 6, 12);
let nextWeek = randomInt(0, 9000);

/** The start of a Monday that no other event of this run uses. */
function unusedWeek() {
  nextWeek += 1;
  return startOfShowWeek(new Date(firstWeek + nextWeek * weekMs));
}

/** The class and key columns of a major event; `premier` for a premier Invitational. */
export function majorEventColumns({ eventClass, premier = false, showType, discipline }) {
  return {
    prestigeEventClass: eventClass,
    prestigeOccurrenceKey: majorEventKey({
      eventClass,
      premier,
      showType,
      discipline,
      weekStart: unusedWeek(),
    }),
  };
}

/** The class, key and breed columns of a Registry Championship (Equoria-2xni0.6). */
export function registryChampionshipColumns(breedId) {
  return {
    prestigeEventClass: 'registryChampionship',
    prestigeOccurrenceKey: registryChampionshipKey({ weekStart: unusedWeek(), breedId }),
    registryBreedId: breedId,
  };
}

export const riddenScope = discipline => prestigeScopeOf({ showType: 'ridden', discipline });
export const conformationScope = prestigeScopeOf({ showType: 'conformation', discipline: 'Any' });
export { overallPrestigeScope };

/** The rank rows a horse holds once it has reached `rank`, lowest first. */
export function rankRows(horseId, rank, scope) {
  return prestigeRanks.slice(0, prestigeRanks.indexOf(rank) + 1).map(reached => ({
    horseId,
    ...scope,
    rank: reached,
    prestigeTotal: 300,
    evidence: [],
    legendaryPath: reached === 'legendary' ? 'dominantSpecialist' : null,
    rulesVersion: 'ranks.1',
    reachedAt: new Date(),
  }));
}

/** Give a horse `rank` and every rank below it; null gives none. */
export async function giveRank(horseId, rank, scope, db = prisma) {
  if (rank !== null) {
    await db.horsePrestigeRank.createMany({ data: rankRows(horseId, rank, scope) });
  }
}
