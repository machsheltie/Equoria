/**
 * Who has earned a quarter's Prestige award (Equoria-0q8zk). No database, clock or logger.
 *
 * The rule: three different horses, or three different owners, each with a Qualifier-or-higher
 * placing in the quarter, and among those results a first place in a class above Qualifier.
 * Counted by horse it is the Prestige Breeder and Prestige Stable award (Q-DESK-775); counted by
 * owner it is Club Prestige (Q-DESK-777).
 *
 * The caller picks whose rows these are (one breeder, one stable or one club), which quarter
 * they ran in and which shows are paid. Nothing here checks any of that.
 */

import { credentialLevelOf } from '../../../constants/prestigeRanks.mjs';
import { isPrestigeCredential } from './horsePrestigeRankRules.mjs';

/** Stored with every award, so awards from later rules can be told apart. */
export const quarterlyPrestigeRulesVersion = 'quarter.1';

const countedColumns = ['horseId', 'runOwnerId'];
const differentNeeded = 3;

/** A first place in a class above Qualifier. Asked only of a row that already counts. */
const isQuarterWin = ({ eventClass, placement }) =>
  placement === 1 && credentialLevelOf(eventClass) !== 'qualifier';

/**
 * Stop on a row that was not read whole. The shared database client hides runOwnerId from a
 * read that does not name it, and an award lost that way would never be noticed.
 */
function checkRow(row, countBy) {
  for (const column of ['showId', 'horseId', 'placement']) {
    if (!Number.isInteger(row[column])) {
      throw new Error(`A quarter's result was read without ${column}`);
    }
  }
  if (typeof row.prestigeValid !== 'boolean') {
    throw new Error("A quarter's result was read without prestigeValid");
  }
  if (row[countBy] === undefined) {
    throw new Error(`A quarter's result was read without ${countBy}`);
  }
}

/**
 * Judge one quarter of one breeder, stable or club.
 *
 * A row whose `countBy` column is null (a horse nobody owned at the run) is left out before
 * both checks, so it is neither one of the three nor the win.
 *
 * @param {Array<{ showId: number, horseId: number, eventClass: string, placement: number,
 *   prestigeValid: boolean, runOwnerId?: string|null }>} rows - horse_prestige_events rows,
 *   in any order. `runOwnerId` must be read when counting by it.
 * @param {'horseId'|'runOwnerId'} countBy - what there must be three different ones of
 * @returns {null|Array<{ showId: number, horseId: number, eventClass: string,
 *   placement: number, runOwnerId?: string }>} null when not earned; otherwise the evidence:
 *   every counting result, by show and then horse. `runOwnerId` only when counting by it.
 */
export function judgeQuarter(rows, countBy) {
  if (!countedColumns.includes(countBy)) {
    throw new Error(`countBy must be ${countedColumns.join(' or ')}, not ${countBy}`);
  }
  rows.forEach(row => checkRow(row, countBy));

  const counting = rows.filter(row => isPrestigeCredential(row) && row[countBy] !== null);
  const different = new Set(counting.map(row => row[countBy]));
  if (different.size < differentNeeded || !counting.some(isQuarterWin)) {
    return null;
  }

  return counting
    .toSorted((a, b) => a.showId - b.showId || a.horseId - b.horseId)
    .map(({ showId, horseId, eventClass, placement, runOwnerId }) => ({
      showId,
      horseId,
      eventClass,
      placement,
      ...(countBy === 'runOwnerId' && { runOwnerId }),
    }));
}
