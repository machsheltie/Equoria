/**
 * Equoria-3siaj.1: the ranks and the major events make no circle. A horse that starts in ordinary
 * shows reaches Elite by entering only events its rank already opens, and without a premier
 * Invitational. The competition module's event rules and the horses module's rank rules, together.
 * Pure functions, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { prestigeRankAtLeast, prestigeScopeOf } from '../constants/prestigeRanks.mjs';
import { majorEventsOfWeek, rankNeededFor } from '../modules/competition/rules/majorEventRules.mjs';
import { replayPrestigeRanks } from '../modules/horses/rules/horsePrestigeRankRules.mjs';
import { startOfGameDayIndex } from '../utils/gameTime.mjs';

/** Mondays from February 1, 2027, midnight Eastern. */
const monday = week => startOfGameDayIndex(Date.UTC(2027, 1, 1 + 7 * week) / 86_400_000);
const firstMondays = { weekly: monday(0), invitational: monday(0) };

describe.each([
  ['Dressage', { showType: 'ridden', discipline: 'Dressage' }],
  ['Conformation', { showType: 'conformation', discipline: 'Conformation' }],
])('a horse in %s', (_, competition) => {
  const { scopeKey } = prestigeScopeOf(competition);

  /** Win everything the horse's rank opens for some weeks, leaving out the kinds named. */
  function career({ weeks, without = [] }) {
    const rows = [];
    const add = (eventClass, prestigeOccurrenceKey, points) =>
      rows.push({
        id: rows.length + 1,
        ...competition,
        eventClass,
        prestigeOccurrenceKey,
        placement: 1,
        prestigeValid: true,
        points,
        settledAt: monday(0),
      });
    const ranks = () => replayPrestigeRanks(rows, { held: [] }).filter(found => found.scopeKey === scopeKey);
    const entered = [];

    // Ordinary shows only, with far more points than Elite asks for.
    add('regular', null, 6000);
    const start = ranks().map(({ rank }) => rank);
    for (let week = 0; week < weeks; week += 1) {
      const held = ranks().at(-1).rank;
      const open = majorEventsOfWeek(monday(week), firstMondays).filter(
        event => event.showType === competition.showType && event.discipline === competition.discipline,
      );
      for (const event of open) {
        if (!without.includes(event.kind) && prestigeRankAtLeast(held, rankNeededFor(event))) {
          entered.push([week, event.kind]);
          add(event.eventClass, event.occurrenceKey, 0);
        }
      }
    }
    return { start, entered, ranks: ranks().map(({ rank }) => rank) };
  }

  it('climbs from ordinary shows to Elite, one kind of event after another', () => {
    const { start, entered, ranks } = career({ weeks: 5, without: ['Premier Invitational'] });
    expect(start).toEqual(['recognized']);
    expect(entered).toEqual([
      [0, 'Qualifier'],
      [1, 'Qualifier'],
      [1, 'Championship'],
      [2, 'Qualifier'],
      [2, 'Championship'],
      [2, 'Prestige Invitational'],
      [3, 'Qualifier'],
      [3, 'Championship'],
      [4, 'Qualifier'],
      [4, 'Championship'],
      [4, 'Prestige Invitational'],
    ]);
    expect(ranks).toEqual(['recognized', 'accomplished', 'distinguished', 'elite']);
  });

  it('stays Recognized when it never enters a Qualifier', () => {
    const { entered, ranks } = career({ weeks: 5, without: ['Qualifier'] });
    expect(entered).toEqual([]);
    expect(ranks).toEqual(['recognized']);
  });

  it('enters a premier Invitational only once it is Elite', () => {
    // Elite after the Invitational of week 2; March 1 is week 4.
    const { entered } = career({ weeks: 5 });
    expect(entered.filter(([, kind]) => kind === 'Premier Invitational')).toEqual([[4, 'Premier Invitational']]);
  });
});
// title probe
