/**
 * Prestige ledger rows for the rank rules tests (Equoria-jyf8c.4): invented careers, and short
 * ways to read the ranks they earn. Plain objects, no database. Each result is at an event of
 * its own and worth no points unless the test says otherwise.
 */

import { expect } from '@jest/globals';
import { replayPrestigeRanks } from '../rules/horsePrestigeRankRules.mjs';

export const many = 1_000_000;
export const dressage = 'ridden/Dressage';
export const conformation = 'conformation/Conformation';
export const settled = day => new Date(Date.UTC(2027, 0, day, 8));

let keyCount = 0;
/** One settled Dressage result in a valid field, at an event of its own, worth no points. */
export const result = (eventClass, placement, extra = {}) => ({
  showType: 'ridden',
  discipline: 'Dressage',
  eventClass,
  prestigeOccurrenceKey: eventClass === 'regular' ? null : `${eventClass}/${++keyCount}`,
  placement,
  prestigeValid: true,
  points: 0,
  settledAt: settled(1),
  ...extra,
});
export const times = (count, make) => Array.from({ length: count }, make);

export const points = (amount, extra) => result('regular', 1, { points: amount, ...extra });
export const qualifier = (placement, extra) => result('qualifier', placement, extra);
export const championship = (placement, extra) => result('championship', placement, extra);
export const invitational = (placement, extra) => result('prestigeInvitational', placement, extra);
export const registry = (placement, extra) => result('registryChampionship', placement, extra);
export const seasonal = (placement, extra) => result('seasonalChampionship', placement, extra);

export const jumping = { discipline: 'Show Jumping' };
export const reining = { discipline: 'Reining' };
export const inHand = { showType: 'conformation', discipline: 'Conformation' };

/** The horse's ledger: results in the order they were settled, numbered from 1. */
export const ledger = (...results) => results.map((row, index) => ({ id: index + 1, ...row }));

export const replay = (rows, held = []) => replayPrestigeRanks(rows, { held });
export const inScope = (found, scopeKey) => found.filter(rank => rank.scopeKey === scopeKey);
export const ranksIn = (rows, scopeKey, held) =>
  inScope(replay(rows, held), scopeKey).map(r => r.rank);
/** The highest rank a new horse with this ledger holds in one scope. */
export const highest = (rows, scopeKey = dressage) => ranksIn(rows, scopeKey).at(-1) ?? 'unranked';
export const legendaryOf = (rows, scopeKey = dressage, held = []) => {
  const found = inScope(replay(rows, held), scopeKey).filter(r => r.rank === 'legendary');
  expect(found.length).toBeLessThanOrEqual(1);
  return found[0];
};
export const idsOf = found => found.evidence.results.map(r => r.prestigeEventId);

/** Enough of everything for Renowned: six results at six events. */
export const renownedResults = extra => [
  qualifier(1, extra),
  championship(1, extra),
  seasonal(1, extra),
  seasonal(1, extra),
  invitational(1, extra),
  invitational(2, extra),
];
