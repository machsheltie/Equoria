/**
 * showEntryOptions.mjs (Equoria-6y89o)
 *
 * GET /api/v1/competition/show/:showId/entry-options: the player's own horses
 * judged against ONE open show, so the entry screen can say before any coins
 * move which horses may enter and, for each one that may not, why.
 *
 * The verdict is the entry's own, in its order: already entered, the entry window
 * (rules/showEntryWindow.mjs), then the entry transaction's rules (evaluateEntryRules,
 * read the same way checkEntryEligibility reads it inside POST /competition/enter), so
 * the screen never calls a horse eligible for an entry the server refuses.
 * Double entry and the three-active-discipline-type limit are judged against
 * this show. Nothing here writes.
 *
 * `offered` says whether the entry window lists the horse: only those of the Active barn while
 * there is one (BF-03).
 *
 * For a Parade the entry screen also shows the horse's snapshot as it stands
 * now: its rider (a Parade horse needs its rider to enter, design P-27c,
 * Q-DESK-549), its groom (who grooms it for the turnout window, P-6), the
 * different decorations it wears (P-14b, Q-DESK-521) and whether Glitter
 * Spray's week covers the scheduled run night (P-12a, Q-DESK-523). The scorer
 * reads all of these on the run night, not at entry (inputs are frozen at the
 * scheduled run, design round 2). The four-place limit counts TODAY's spray, so a
 * spray on now but gone by parade night is said too, as is whether one used today
 * would still be on then (Equoria-v2ims). No score, no trait and no breakdown is sent
 * (P-20, B-7: players see final score, place, ribbon, Horse Points and rewards).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { teamShowType } from '../../../constants/teamEvents.mjs';
import { themeShowMaterialCounts } from '../../../constants/themedMaterials.mjs';
import { gameDayIndex } from '../../../utils/gameTime.mjs';
import {
  countActiveEntries,
  entryRefusalMessage,
  entryRuleHorseSelect,
  evaluateEntryRules,
  loadActiveAssignments,
  loadPrestigeRanks,
} from '../../../utils/competitionEntryRules.mjs';
import { materialOfThemeShow } from '../../crafting/index.mjs';
import {
  authoredTackName,
  glitterSprayActiveOn,
  ordinaryDecorationIds,
  paradeItemPlaces,
} from '../../economy/index.mjs';
import { checkGroomMayWork, loadHorsesWithConformationGroom } from '../../grooms/index.mjs';
import { readEntryBarn } from '../../horses/index.mjs';
import { horseLevelForShow, horseLevelSelect } from '../rules/competitionLevels.mjs';
import { scheduledRunDayIndex } from '../rules/conformationShowRules.mjs';
import { isGameRunParade, isThemeShow } from '../rules/competitionRewards.mjs';
import { rankRuleOf, showEventSelect } from '../rules/majorEventRules.mjs';
import { entryWindowRefusal } from '../rules/showEntryWindow.mjs';
import { teamEntryOnlyMessage } from './competitionRouteQueries.mjs';
import { playerShowStatus } from './playerShowView.mjs';

/** Thrown for a show this screen does not serve; carries a stable code. */
export class ShowEntryOptionsError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'ShowEntryOptionsError';
    this.code = code;
    this.status = status;
  }
}

const showSelect = Object.freeze({
  id: true,
  name: true,
  showType: true,
  discipline: true,
  status: true,
  openDate: true,
  createdAt: true,
  closeDate: true,
  entryFee: true,
  createdByUserId: true,
  createdByClubId: true,
  levelMin: true,
  levelMax: true,
  ...showEventSelect,
});

/** Who holds the show, in player words. */
function heldBy(show) {
  if (show.createdByClubId) {
    return 'club';
  }
  if (show.showType === 'parade' && isGameRunParade(show)) {
    return 'game';
  }
  return show.createdByUserId ? 'player' : 'game';
}

/**
 * What a theme show's top three take home (Q-DESK-981 A), by the rule its settlement gives it:
 * the material's name, and the pieces for 1st, 2nd and 3rd. Null for any other show.
 */
async function themeMaterialOf(db, show) {
  if (!isThemeShow(show)) {
    return null;
  }
  const { name } = await materialOfThemeShow(db, show);
  return { name, pieces: themeShowMaterialCounts };
}

/**
 * The active groom per horse (GroomAssignment.isActive), with what says whether they may work.
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, { id: number, name: string, retired: boolean, isActive: boolean, feeUnpaidSince: Date|null }>>}
 */
async function loadActiveGrooms(db, horseIds) {
  if (horseIds.length === 0) {
    return new Map();
  }
  const rows = await db.groomAssignment.findMany({
    where: { foalId: { in: horseIds }, isActive: true },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: {
      foalId: true,
      groom: {
        select: { id: true, name: true, retired: true, isActive: true, feeUnpaidSince: true },
      },
    },
  });
  const byHorse = new Map();
  for (const row of rows) {
    if (!byHorse.has(row.foalId) && row.groom && !row.groom.retired) {
      byHorse.set(row.foalId, row.groom);
    }
  }
  return byHorse;
}

/**
 * Why an assigned groom cannot work, by the grooms' own rule, and for an owed fee where to pay
 * it (Equoria-rot84). Null when there is no groom or they may work: the entry rule's words stand.
 */
function assignedGroomRefusal(groom) {
  const work = groom ? checkGroomMayWork(groom) : null;
  if (!work || work.allowed) {
    return null;
  }
  return work.code === 'feeUnpaid'
    ? `${work.reason} Press Pay Groom on the Staff page.`
    : work.reason;
}

/**
 * The active rider per horse, with its name.
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, { id: number, name: string }>>}
 */
async function loadActiveRiderNames(db, horseIds) {
  if (horseIds.length === 0) {
    return new Map();
  }
  const rows = await db.riderAssignment.findMany({
    where: { horseId: { in: horseIds }, isActive: true },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: { horseId: true, rider: { select: { id: true, firstName: true, lastName: true } } },
  });
  const byHorse = new Map();
  for (const row of rows) {
    if (!byHorse.has(row.horseId) && row.rider) {
      byHorse.set(row.horseId, {
        id: row.rider.id,
        name: `${row.rider.firstName} ${row.rider.lastName}`.trim(),
      });
    }
  }
  return byHorse;
}

/**
 * The entry options for one show and one player.
 *
 * @param {{ showId: number, userId: string, db?: object, now?: Date }} input
 * @returns {Promise<{ show: object, horses: object[] }>}
 * @throws {ShowEntryOptionsError} showNotFound (404), conformationEntryOnly (400),
 *   teamEntryOnly (400)
 */
export async function getShowEntryOptions({ showId, userId, db = prisma, now = new Date() }) {
  const show = await db.show.findUnique({ where: { id: showId }, select: showSelect });
  if (!show) {
    throw new ShowEntryOptionsError('showNotFound', 404, 'Show not found');
  }
  if (show.showType === 'conformation') {
    throw new ShowEntryOptionsError(
      'conformationEntryOnly',
      400,
      'Conformation shows take entries through the conformation entry, where a groom presents the horse.',
    );
  }
  if (show.showType === teamShowType) {
    throw new ShowEntryOptionsError('teamEntryOnly', 400, teamEntryOnlyMessage);
  }
  const notTakingEntries = entryWindowRefusal(show, now);

  const horses = await db.horse.findMany({
    where: { userId },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      customBarnId: true,
      ...horseLevelSelect,
      ...entryRuleHorseSelect,
    },
  });
  const { offers } = await readEntryBarn(db, userId);
  const horseIds = horses.map(h => h.id);
  const { rankNeeded, rankScope, rankRequirement } = rankRuleOf(show);
  const ranksHeldBy = await loadPrestigeRanks(db, rankNeeded === null ? [] : horseIds);
  const [assignments, activeEntries, entered, riders, grooms, groomsReady] = await Promise.all([
    loadActiveAssignments(db, horseIds),
    countActiveEntries(db, horseIds),
    horseIds.length
      ? db.showEntry.findMany({
          where: { showId, horseId: { in: horseIds } },
          select: { horseId: true },
        })
      : [],
    loadActiveRiderNames(db, horseIds),
    loadActiveGrooms(db, horseIds),
    loadHorsesWithConformationGroom(db, horseIds, userId),
  ]);
  const enteredIds = new Set(entered.map(e => e.horseId));
  const isParade = show.showType === 'parade';
  const runDayIndex = isParade && show.closeDate ? scheduledRunDayIndex(show.closeDate) : null;

  const today = gameDayIndex(now);

  const options = horses.map(horse => {
    const activeTypes = activeEntries.get(horse.id).types;
    const alreadyEntered = enteredIds.has(horse.id);
    const horseLevel = horseLevelForShow(show, horse);
    const ruleCode = evaluateEntryRules({
      show,
      horse,
      assignment: assignments.get(horse.id),
      alreadyEntered,
      activeTypes,
      userId,
      groomReady: groomsReady.has(horse.id),
      horseLevel,
      rankNeeded,
      ranksHeld: ranksHeldBy(horse.id, rankScope),
      now,
    });
    const closed = alreadyEntered ? null : notTakingEntries;
    const code = closed?.code ?? ruleCode;
    const groom = grooms.get(horse.id);
    const option = {
      horseId: horse.id,
      name: horse.name,
      offered: offers(horse),
      alreadyEntered,
      eligible: code === null,
      code,
      reason:
        closed?.message ??
        (code
          ? ((code === 'groomRequired' ? assignedGroomRefusal(groom) : null) ??
            entryRefusalMessage(code, { activeTypes, show, horseLevel, rankRequirement }))
          : null),
      rider: riders.get(horse.id) ?? null,
      groom: groom ? { id: groom.id, name: groom.name } : null,
    };
    if (isParade) {
      option.decorations = ordinaryDecorationIds(horse.tack).map(itemId => ({
        itemId,
        name: authoredTackName(itemId) ?? 'Decoration',
      }));
      option.glitterSprayOnRunNight = glitterSprayActiveOn(horse.tack, runDayIndex);
      if (!option.glitterSprayOnRunNight && glitterSprayActiveOn(horse.tack, today)) {
        option.glitterSprayWearsOff = true;
      }
    }
    return option;
  });

  const themeMaterial = await themeMaterialOf(db, show);
  return {
    show: {
      id: show.id,
      name: show.name,
      showType: show.showType,
      discipline: show.discipline,
      entryFee: show.entryFee,
      levelMin: show.levelMin,
      levelMax: show.levelMax,
      closeDate: show.closeDate,
      status: await playerShowStatus(show, { client: db }),
      entryOpen: notTakingEntries === null,
      heldBy: heldBy(show),
      ...(isParade
        ? {
            decorationPlaces: paradeItemPlaces,
            glitterSprayTodayLasts: glitterSprayActiveOn(
              { glitterSpray: { sprayedAt: now.toISOString() } },
              runDayIndex,
            ),
          }
        : {}),
      ...(themeMaterial ? { themeMaterial } : {}),
    },
    horses: options,
  };
}
