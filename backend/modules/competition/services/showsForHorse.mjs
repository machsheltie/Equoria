/**
 * The open shows as one horse's owner sees them (Equoria-r29zc): may this horse enter, and if not,
 * why; and the list of only the shows it may enter now.
 *
 * Every verdict is the entry's own: the entry window (rules/showEntryWindow.mjs), the shared entry
 * rules (evaluateEntryRules, fed as entry-options feeds it) and, for a Conformation Show, the
 * Conformation entry's rules (judgeConformationEntry). Nothing here decides a rule, and nothing
 * here writes.
 *
 * The horse is read once for any number of shows. To list only the shows it may enter, the open
 * shows are first grouped by everything the rules read of a show; the rules judge each group once
 * and the accepted groups become the filter. The total and the pages then come from the database,
 * and no show costs a query.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  entryRefusalMessage,
  entryRuleHorseSelect,
  evaluateEntryRules,
  loadActiveAssignments,
  loadActiveDisciplineTypes,
  loadPrestigeRanks,
} from '../../../utils/competitionEntryRules.mjs';
import logger from '../../../utils/logger.mjs';
import { checkGroomMayWork, loadHorsesWithConformationGroom } from '../../grooms/index.mjs';
import { loadRegistryBreeds } from '../../horses/index.mjs';
import { horseLevelForShow, horseLevelSelect } from '../rules/competitionLevels.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { rankRuleOf } from '../rules/majorEventRules.mjs';
import { entryWindowRefusal, entryWindowWhere } from '../rules/showEntryWindow.mjs';
import { judgeConformationEntry } from './conformationShowService.mjs';

/** Everything of a show that the rules read, its dates apart: shows alike in these are judged alike. */
const judgedFields = [
  'showType',
  'discipline',
  'levelMin',
  'levelMax',
  'prestigeEventClass',
  'prestigeOccurrenceKey',
  'registryBreedId',
];

/** For a show whose rules cannot be worked out: entry would fail there too. */
const notJudged = Object.freeze({
  code: 'entryNotJudged',
  reason: 'This show cannot be checked for this horse right now.',
});

/**
 * The groom who would present this horse: one who may work now, if it has one. Otherwise the newest
 * assigned, whose own reason is then the answer.
 */
async function readPresentingGroom(db, horseId, userId) {
  const rows = await db.groomAssignment.findMany({
    where: { foalId: horseId, userId, isActive: true, groom: { userId } },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: { groom: true },
  });
  const grooms = rows.map(({ groom }) => groom);
  return grooms.find(groom => checkGroomMayWork(groom).allowed) ?? grooms[0] ?? null;
}

/** Why the horse is refused in any Conformation Show, or null. */
async function readConformationRefusal(db, { horse, userId }) {
  const groom = await readPresentingGroom(db, horse.id, userId);
  const { refusal } = await judgeConformationEntry(db, { horse, groom, userId });
  return refusal && { code: refusal.code, reason: refusal.message ?? refusal.errors[0] };
}

/**
 * One of the player's own horses, read for judging any number of shows.
 *
 * @param {{ horseId: number, userId: string, db?: object, now?: Date }} input
 * @returns {Promise<object|null>} null when the player has no such horse
 */
export async function readHorseForShows({ horseId, userId, db = prisma, now = new Date() }) {
  const horse = await db.horse.findFirst({
    where: { id: horseId, userId },
    select: {
      id: true,
      name: true,
      conformationScores: true,
      ...horseLevelSelect,
      ...entryRuleHorseSelect,
    },
  });
  if (!horse) {
    return null;
  }
  const ids = [horseId];
  const [assignments, typesByHorse, ranksHeldBy, breedHeldBy, groomsReady, conformationRefusal] =
    await Promise.all([
      loadActiveAssignments(db, ids),
      loadActiveDisciplineTypes(db, ids),
      loadPrestigeRanks(db, ids),
      loadRegistryBreeds(db, ids),
      loadHorsesWithConformationGroom(db, ids, userId),
      readConformationRefusal(db, { horse, userId }),
    ]);
  const activeTypes = typesByHorse.get(horseId);
  const known = {
    horse,
    userId,
    activeTypes,
    assignment: assignments.get(horseId),
    groomReady: groomsReady.has(horseId),
    now,
  };

  /** The entry rules on a show, or on a kind of show: what is not of the horse comes in `asked`. */
  function refusalOn(show, { rankRequirement, breedRequirement, ...asked }) {
    const code = evaluateEntryRules({ ...known, show, ...asked });
    if (code) {
      const { horseLevel } = asked;
      const words = { activeTypes, show, horseLevel, rankRequirement, breedRequirement };
      return { code, reason: entryRefusalMessage(code, words) };
    }
    return show.showType === 'conformation' ? conformationRefusal : null;
  }

  function rulesRefusal(show, alreadyEntered) {
    const { rankScope, ...eventRule } = rankRuleOf(show);
    return refusalOn(show, {
      alreadyEntered,
      horseLevel: horseLevelForShow(show, horse),
      ...eventRule,
      ranksHeld: ranksHeldBy(horseId, rankScope),
      breedHeld: breedHeldBy(horseId),
    });
  }

  /** One show that cannot be judged must not empty the whole list. */
  function judged(judge, what) {
    try {
      return judge();
    } catch (error) {
      logger.warn(`[showsForHorse] Horse ${horseId} is not judged for ${what}: ${error.message}`);
      return notJudged;
    }
  }

  function yourHorseOn(show, entered) {
    const closed = entered ? null : entryWindowRefusal(show, now);
    const refusal = closed
      ? { code: closed.code, reason: closed.message }
      : judged(() => rulesRefusal(show, entered), `show ${show.id}`);
    return {
      eligible: refusal === null,
      code: refusal?.code ?? null,
      reason: refusal?.reason ?? null,
      entered,
    };
  }

  return {
    /** `yourHorse` of each of these shows, by show id. */
    async yourHorseOnShows(shows) {
      const entries = await db.showEntry.findMany({
        where: { horseId, showId: { in: shows.map(({ id }) => id) } },
        select: { showId: true },
      });
      const entered = new Set(entries.map(({ showId }) => showId));
      return new Map(shows.map(show => [show.id, yourHorseOn(show, entered.has(show.id))]));
    },

    /** The filter `where` narrowed to the shows this horse may enter now. */
    async onlyEnterable(where) {
      const open = {
        AND: [
          where,
          entryWindowWhere(now),
          { closeDate: { not: null } },
          { entries: { none: { horseId } } },
        ],
      };
      const groups = await db.show.groupBy({ by: judgedFields, where: open });
      const accepted = groups.filter(
        group => judged(() => rulesRefusal(group, false), JSON.stringify(group)) === null,
      );
      // Prisma drops an empty OR inside an AND, which would list every open show.
      const enterable = accepted.length > 0 ? { OR: accepted } : { id: { in: [] } };
      return { AND: [open, enterable] };
    },

    /**
     * Why the horse can enter nothing of what was asked for, whatever a show's level or rank, or
     * null while some kind of show is open to it. Every kind is judged by the entry rules, each
     * discipline on its own: the three-type limit leaves the horse's active types open to it.
     * Ridden shows speak first. A discipline is ridden or paraded, never Conformation.
     */
    reasonForNone({ showType, discipline }) {
      const anyType = discipline ? ['ridden', 'parade'] : ['ridden', 'parade', 'conformation'];
      const disciplines = discipline ? [discipline] : competitionDisciplines;
      const kinds = (showType ? [showType] : anyType).flatMap(type =>
        type === 'conformation'
          ? [{ showType: type }]
          : disciplines.map(name => ({ showType: type, discipline: name })),
      );
      let first = null;
      for (const kind of kinds) {
        const refusal = refusalOn(kind, { judgeLevel: false });
        if (!refusal) {
          return null;
        }
        first ??= refusal;
      }
      return first.reason;
    },
  };
}
