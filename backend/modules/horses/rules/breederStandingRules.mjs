/**
 * What a breeder needs for each standing in one breed (Equoria-2xni0.4). No database, clock or
 * logger.
 *
 * Sources: Stacey's rulings Q-DESK-765 (the three levels: recognition for good, never a score or
 * genetic bonus), 890 and 1022 (their names) and 1081 (a podium is a place in the first three of
 * the horse's own age class, when that class had at least five horses with five different owners).
 *
 * Every level asks for three different horses, and contains the one below it. The caller picks
 * whose rows these are (horses of one breed, bred by one player) and which shows are paid.
 */

import { credentialLevelOf } from '../../../constants/prestigeRanks.mjs';

/** Stored with every standing, so standings from later rules can be told apart. */
export const breederStandingRulesVersion = 'standing.1';

/** How many different horses every level needs. */
export const horsesForStanding = 3;

const isRegistryWin = ({ eventClass, placement }) =>
  eventClass === 'registryChampionship' && placement === 1;

/** Lowest first. `counts` is asked only of a podium. */
const levels = [
  { standing: 'established', registryChampions: 0, counts: () => true },
  {
    standing: 'respected',
    registryChampions: 1,
    counts: ({ eventClass }) => credentialLevelOf(eventClass) !== null,
  },
  {
    standing: 'celebrated',
    registryChampions: 2,
    counts: ({ eventClass, placement }) =>
      placement === 1 && ['championship', 'major'].includes(credentialLevelOf(eventClass)),
  },
];

/** The standings, lowest first. */
export const breederStandings = Object.freeze(levels.map(({ standing }) => standing));

const isPodium = ({ showType, placement, prestigeValid }) =>
  showType === 'conformation' && prestigeValid && placement >= 1 && placement <= 3;

const readColumns = [
  'id',
  'horseId',
  'showType',
  'eventClass',
  'placement',
  'prestigeValid',
  'settledAt',
];

/** Stop on a row that was not read whole: a standing lost that way would never be noticed. */
function checkRow(row) {
  const unread = readColumns.find(column => row[column] === undefined);
  if (unread) {
    throw new Error(`A breeder's result was read without ${unread}`);
  }
}

const bySettlement = (a, b) => a.settledAt - b.settledAt || a.id - b.id;

/** The first result of each horse, in the order given. */
const firstOfEachHorse = rows =>
  [...Map.groupBy(rows, ({ horseId }) => horseId).values()].map(([first]) => first);

/**
 * The earliest results that complete a level: the first Registry Champions it needs, then the
 * first other horses.
 *
 * @returns {null|Array<object>} null when the level is not reached
 */
function completing(podiums, { registryChampions, counts }) {
  const counting = podiums.filter(counts);
  const champions = firstOfEachHorse(counting.filter(isRegistryWin)).slice(0, registryChampions);
  if (champions.length < registryChampions) {
    return null;
  }
  const chosen = new Set(champions.map(({ horseId }) => horseId));
  const others = firstOfEachHorse(counting.filter(({ horseId }) => !chosen.has(horseId)));
  const results = [...champions, ...others.slice(0, horsesForStanding - registryChampions)];
  return results.length === horsesForStanding ? results.toSorted(bySettlement) : null;
}

/**
 * Judge one breeder in one breed.
 *
 * @param {Array<{ id: number, horseId: number, showType: string, eventClass: string,
 *   placement: number, prestigeValid: boolean, settledAt: Date }>} rows - horse_prestige_events
 *   rows of the breed's horses this player bred, in any order
 * @returns {Array<{ standing: string, reachedAt: Date,
 *   evidence: { results: Array<{ prestigeEventId: number, horseId: number }> } }>} every level
 *   reached, lowest first. `reachedAt` is when the last result it needed was settled.
 */
export function judgeBreederStandings(rows) {
  rows.forEach(checkRow);
  const podiums = rows.filter(isPodium).toSorted(bySettlement);
  return levels.flatMap(level => {
    const results = completing(podiums, level);
    if (!results) {
      return [];
    }
    return {
      standing: level.standing,
      reachedAt: results.at(-1).settledAt,
      evidence: { results: results.map(({ id, horseId }) => ({ prestigeEventId: id, horseId })) },
    };
  });
}
