/**
 * Equoria-jyf8c.4: the Legendary rank (the new major event and the four career paths), and the
 * evidence kept with every rank. The other ranks are in horsePrestigeRankRules.test.mjs.
 *
 * Every expected answer comes from Stacey's rulings (Q-DESK-768, 769, 988, 989) or from the
 * edge table in section 4 of the rank design. Pure functions, no database and no clock.
 */

import { describe, it, expect } from '@jest/globals';
import {
  conformationPointsForMultiDisciplineGreat,
  prestigeRankRulesVersion,
} from '../rules/horsePrestigeRankRules.mjs';
import { prestigeRanks } from '../../../constants/prestigeRanks.mjs';
import {
  many,
  dressage,
  conformation,
  settled,
  times,
  points,
  qualifier,
  championship,
  invitational,
  registry,
  seasonal,
  jumping,
  reining,
  inHand,
  ledger,
  replay,
  inScope,
  ranksIn,
  highest,
  legendaryOf,
  idsOf,
  renownedResults,
} from './prestigeLedgerRows.mjs';

describe('7. the new major event Legendary needs', () => {
  // Four Major Wins across two classes: the Major-Event Legend path is there from the start.
  const career = () => [...renownedResults(), seasonal(1)];
  const after = (...results) => highest(ledger(...career(), points(20000), ...results));

  it.each([
    ['nothing new', () => [], 'renowned'],
    ['a new Championship win', () => [championship(1)], 'renowned'],
    ['a new major fourth', () => [seasonal(4)], 'renowned'],
    ['a new Major Win in a field that was not valid', () => [seasonal(1, { prestigeValid: false })], 'renowned'],
    ['a new Major Win', () => [seasonal(1)], 'legendary'],
    ['a new major second', () => [invitational(2)], 'legendary'],
    ['a new major third', () => [registry(3)], 'legendary'],
  ])('%s after Renowned: %s', (_label, results, rank) => {
    expect(after(...results())).toBe(rank);
  });

  it('every row of these careers has the same time, so row order alone decided', () => {
    const rows = ledger(...career(), points(20000), seasonal(1));
    expect(new Set(rows.map(row => row.settledAt.getTime())).size).toBe(1);
  });

  it('the row that makes the horse Renowned is not its own new major event', () => {
    const rows = ledger(
      points(many),
      qualifier(1),
      championship(1),
      seasonal(1),
      invitational(1),
      ...times(2, () => seasonal(1)),
    );
    const renowned = inScope(replay(rows), dressage).find(r => r.rank === 'renowned');
    expect(renowned.prestigeEventId).toBe(7);
    expect(highest(rows)).toBe('renowned');
    expect(highest([...rows, { ...seasonal(3), id: 8 }])).toBe('legendary');
  });

  it('may come before the last points do', () => {
    const rows = ledger(...career(), points(10000), seasonal(2), seasonal(1), points(10000));
    expect(legendaryOf(rows)).toMatchObject({
      prestigeEventId: 11,
      prestigeTotal: 20000,
      evidence: { freshMajor: { prestigeEventId: 9 } },
    });
  });

  it('has to be in the discipline for the discipline rank, and anywhere for the overall rank', () => {
    const rows = ledger(...career(), points(20000), seasonal(1, jumping));
    expect(highest(rows)).toBe('renowned');
    expect(highest(rows, 'overall')).toBe('legendary');
  });
});

describe('8. Conformation Legend', () => {
  /** Conformation only, Renowned and new major included, with no other path open. */
  const legendWith = (...results) => {
    const rows = ledger(points(many, inHand), ...results);
    const held = [conformation, 'overall'].map(scopeKey => ({
      scopeKey,
      rank: 'renowned',
      prestigeEventId: 1,
      reachedAt: settled(1),
    }));
    return [conformation, 'overall'].map(scope => legendaryOf(rows, scope, held)?.legendaryPath ?? null);
  };
  const wins = count => times(count, () => registry(1, inHand));
  const yes = ['conformationLegend', 'conformationLegend'];
  const no = [null, null];
  const oneEvent = { ...inHand, prestigeOccurrenceKey: 'championship/one-event' };

  it.each([
    ['3 + 0', () => wins(3), no],
    ['3 + 1', () => [...wins(3), championship(3, inHand)], no],
    ['3 + 2', () => [...wins(3), championship(3, inHand), championship(2, inHand)], yes],
    ['3 + 2 major placings', () => [...wins(3), invitational(3, inHand), registry(2, inHand)], yes],
    ['2 + 3', () => [...wins(2), ...times(3, () => championship(1, inHand))], no],
    ['4 + 0', () => wins(4), no],
    ['4 + 1', () => [...wins(4), championship(3, inHand)], yes],
    ['5 + 0', () => wins(5), ['dominantSpecialist', 'dominantSpecialist']],
    ['3 + 2 from one event', () => [...wins(3), championship(3, oneEvent), championship(2, oneEvent)], no],
    ['3 + 2 ridden Championship wins', () => [...wins(3), championship(1), championship(1)], no],
    ['3 + 2 Qualifier wins', () => [...wins(3), qualifier(1, inHand), qualifier(1, inHand)], no],
    ['3 + 2 Championship fourths', () => [...wins(3), championship(4, inHand), championship(4, inHand)], no],
    [
      '3 Invitational wins + 2',
      () => [...times(3, () => invitational(1, inHand)), ...times(2, () => championship(3, inHand))],
      no,
    ],
    ['3 ridden + 5', () => [...times(3, () => registry(1)), ...times(5, () => championship(3, inHand))], no],
  ])('%s Registry Championship wins and other placings', (_label, results, answer) => {
    expect(legendWith(...results())).toEqual(answer);
  });
});

describe('10. Legendary for a horse that already holds Renowned', () => {
  const career = [...renownedResults(), seasonal(1), points(20000)];
  const held = (prestigeEventId, reachedAt = settled(1)) => [
    { scopeKey: dressage, rank: 'renowned', prestigeEventId, reachedAt },
  ];

  it('counts from the stored Renowned row, not from where the replay would put it', () => {
    const rows = ledger(...career, seasonal(3), points(1), seasonal(2));
    expect(legendaryOf(rows).prestigeEventId).toBe(9);
    expect(legendaryOf(rows, dressage, held(9)).evidence.freshMajor.prestigeEventId).toBe(11);
    expect(legendaryOf(rows, dressage, held(11))).toBeUndefined();
  });

  it('does not need its Renowned to be earned over again', () => {
    const thirds = times(2, () => championship(3, inHand));
    const rows = ledger(points(many, inHand), ...times(3, () => registry(1, inHand)), ...thirds);
    const lower = ['recognized', 'accomplished', 'distinguished', 'elite'];
    const renowned = [{ ...held(1)[0], scopeKey: conformation }];
    expect(ranksIn(rows, conformation)).toEqual(lower);
    expect(ranksIn(rows, conformation, renowned)).toEqual([...lower, 'legendary']);
  });

  it('when the Renowned row is gone, a major settled after that moment is new', () => {
    const sameTime = ledger(...career, seasonal(3, { settledAt: settled(5) }));
    expect(legendaryOf(sameTime, dressage, held(null, settled(5)))).toBeUndefined();
    const later = ledger(...career, seasonal(3, { settledAt: settled(6) }));
    expect(legendaryOf(later, dressage, held(null, settled(5)))).toMatchObject({
      prestigeEventId: 9,
      evidence: { freshMajor: { prestigeEventId: 9 } },
    });
  });

  it('a Legendary horse gets nothing more', () => {
    const rows = ledger(...career, seasonal(3));
    const all = replay(rows).map(r => ({ ...r, reachedAt: settled(1) }));
    expect(replay([...rows, { ...seasonal(1), id: 10, points: many }], all)).toEqual([]);
  });
});

describe('12. the four ways to Legendary', () => {
  const held = ['overall', dressage].map(scopeKey => ({
    scopeKey,
    rank: 'renowned',
    prestigeEventId: 1,
    reachedAt: settled(1),
  }));
  const pathOf = (scopeKey, ...results) =>
    legendaryOf(ledger(points(many), ...results), scopeKey, held)?.legendaryPath ?? null;
  const oneEvent = { prestigeOccurrenceKey: 'prestigeInvitational/one-event' };

  it('Dominant Specialist: five Major Wins in one kind of competition, at five events', () => {
    const wins = count => times(count, () => invitational(1));
    expect(pathOf(dressage, ...wins(4))).toBeNull();
    expect(pathOf(dressage, ...wins(5))).toBe('dominantSpecialist');
    expect(pathOf('overall', ...wins(5))).toBe('dominantSpecialist');
    expect(pathOf(dressage, ...wins(4), invitational(2))).toBeNull();
    expect(pathOf('overall', ...wins(4), invitational(1, jumping))).toBeNull();
    expect(pathOf(dressage, ...wins(3), invitational(1, oneEvent), invitational(1, oneEvent))).toBeNull();
  });

  it('Major-Event Legend: four Major Wins across two of the three major classes', () => {
    const wins = (inOne, inTwo) => [...times(inOne, () => invitational(1)), ...times(inTwo, () => seasonal(1))];
    expect(pathOf(dressage, ...wins(2, 1))).toBeNull();
    expect(pathOf(dressage, ...wins(3, 1))).toBe('majorEventLegend');
    expect(pathOf(dressage, ...wins(2, 2))).toBe('majorEventLegend');
    expect(pathOf(dressage, ...wins(4, 0))).toBeNull();
    expect(pathOf(dressage, ...wins(3, 0), seasonal(2))).toBeNull();
  });

  describe('Multi-Discipline Great: Distinguished in three kinds, four Major Wins across two', () => {
    const distinguishedIn = (kind, amount = 2500) => [points(amount, kind), qualifier(1, kind), championship(1, kind)];
    const wins = (inOne, inTwo) => [
      ...times(inOne, () => invitational(1)),
      ...times(inTwo, () => invitational(1, jumping)),
    ];
    const two = () => [...distinguishedIn({}), ...distinguishedIn(jumping)];
    const three = () => [...two(), ...distinguishedIn(reining)];

    it('is short with two kinds, three wins, or wins in one kind only', () => {
      expect(pathOf('overall', ...two(), ...wins(3, 1))).toBeNull();
      expect(pathOf('overall', ...two(), ...distinguishedIn(reining, 2499), ...wins(3, 1))).toBeNull();
      expect(pathOf('overall', ...three(), ...wins(2, 1))).toBeNull();
      expect(pathOf('overall', ...three(), ...wins(4, 0))).toBeNull();
    });

    it('is reached with exactly that, and is an overall path only', () => {
      expect(pathOf('overall', ...three(), ...wins(3, 1))).toBe('multiDisciplineGreat');
      expect(pathOf(dressage, ...three(), ...wins(3, 1))).toBeNull();
    });

    it('is reached on the row that makes the horse Distinguished in the third kind', () => {
      const rows = ledger(points(many), ...two(), ...wins(3, 1), ...distinguishedIn(reining));
      expect(legendaryOf(rows, 'overall', held)).toMatchObject({
        legendaryPath: 'multiDisciplineGreat',
        prestigeEventId: rows.at(-1).id,
      });
    });

    it('a rank higher than Distinguished counts as well', () => {
      expect(pathOf('overall', ...three(), points(7500), points(7500, jumping), ...wins(3, 1))).toBe(
        'multiDisciplineGreat',
      );
    });

    it('a Distinguished rank the horse already holds counts, though its results are gone', () => {
      const rows = ledger(points(many), ...two(), ...wins(3, 1), points(0));
      const heldIn = (prestigeEventId, reachedAt, rank = 'distinguished') => [
        ...held,
        { scopeKey: 'ridden/Reining', rank, prestigeEventId, reachedAt },
      ];
      const pathWith = heldRanks => legendaryOf(rows, 'overall', heldRanks)?.prestigeEventId ?? null;
      const lastWin = rows.at(-2).id;
      expect(pathWith(heldIn(1, settled(1)))).toBe(lastWin);
      expect(pathWith(heldIn(1, settled(1), 'elite'))).toBe(lastWin);
      expect(pathWith(heldIn(1, settled(1), 'accomplished'))).toBeNull();
      // From the row that completed it on, or from its date when that row is gone.
      expect(pathWith(heldIn(rows.at(-1).id, settled(1)))).toBe(rows.at(-1).id);
      expect(pathWith(heldIn(null, settled(1)))).toBe(lastWin);
      expect(pathWith(heldIn(null, settled(2)))).toBeNull();
    });
  });

  it('when several paths fit on one row, the first in the written order is stored', () => {
    // The points come last, so every path is already there on the row that completes the rank.
    const storedPath = (...results) =>
      legendaryOf(ledger(points(0), ...results, points(20000)), 'overall', held)?.legendaryPath;
    const threeKinds = [{}, jumping, reining].flatMap(kind => [
      points(2500, kind),
      qualifier(1, kind),
      championship(1, kind),
    ]);
    const fourWins = [invitational(1), invitational(1), seasonal(1), seasonal(1, jumping)];
    const conformationCareer = [
      ...times(3, () => registry(1, inHand)),
      invitational(1, inHand),
      championship(2, inHand),
    ];
    expect(storedPath(...fourWins)).toBe('majorEventLegend');
    expect(storedPath(...conformationCareer)).toBe('conformationLegend');
    expect(storedPath(...threeKinds, ...fourWins)).toBe('multiDisciplineGreat');
    expect(storedPath(...threeKinds, ...conformationCareer, seasonal(1))).toBe('multiDisciplineGreat');
    expect(storedPath(...threeKinds, ...fourWins, ...times(2, () => invitational(1)))).toBe('dominantSpecialist');
  });
});

describe("13. Stacey's answers to the open questions", () => {
  // Q-DESK-988 A is in group 1 (Conformation points) and Q-DESK-989 A in group 5.
  it('Q-DESK-1131 A: Conformation is a third kind at its own 125 points', () => {
    expect(conformationPointsForMultiDisciplineGreat).toBe(0);
    const held = [{ scopeKey: 'overall', rank: 'renowned', prestigeEventId: 1, reachedAt: settled(1) }];
    const pathAt = conformationPoints => {
      const rows = ledger(
        points(many),
        ...[{}, jumping].flatMap(kind => [points(2500, kind), qualifier(1, kind), championship(1, kind)]),
        ...times(3, () => invitational(1)),
        invitational(1, jumping),
        qualifier(1, inHand),
        championship(1, inHand),
        points(conformationPoints, inHand),
      );
      return legendaryOf(rows, 'overall', held)?.legendaryPath ?? null;
    };
    expect(pathAt(124)).toBeNull();
    expect(pathAt(125)).toBe('multiDisciplineGreat');
  });
});

describe('the evidence kept with a rank', () => {
  const idsByRank = rows => Object.fromEntries(inScope(replay(rows), dressage).map(r => [r.rank, idsOf(r)]));

  it('is the results that filled that rank, the earliest that fit', () => {
    const rows = ledger(
      qualifier(3),
      qualifier(1),
      qualifier(1),
      championship(1),
      championship(1),
      seasonal(1),
      seasonal(1),
      invitational(2),
      seasonal(1),
      points(10000),
    );
    expect(idsByRank(rows)).toEqual({
      recognized: [],
      accomplished: [2],
      distinguished: [4],
      elite: [6],
      renowned: [7, 8, 9],
    });
  });

  it('proves its own rank only: two ranks in a row may name the same result (Equoria-jyf8c.5)', () => {
    // The Championship win makes it Accomplished. A Qualifier win can stand for that later, which
    // frees the Championship win for Distinguished; the first list is not worked out again.
    const rows = ledger(points(1000), championship(1), points(1500), qualifier(1));
    expect(idsByRank(rows)).toEqual({ recognized: [], accomplished: [2], distinguished: [2] });
    expect(idsByRank(rows.slice(0, 3))).toEqual({ recognized: [], accomplished: [2] });
  });

  it('names each result in full, and the new major event for Legendary only', () => {
    const rows = ledger(
      points(20000),
      seasonal(1),
      qualifier(1),
      championship(1),
      ...times(3, () => invitational(1)),
      registry(2),
    );
    const found = inScope(replay(rows), dressage);
    expect(found.map(r => [r.rank, r.evidence.freshMajor?.prestigeEventId ?? null])).toEqual([
      ['recognized', null],
      ['accomplished', null],
      ['distinguished', null],
      ['elite', null],
      ['renowned', null],
      ['legendary', 8],
    ]);
    expect(found.at(-1)).toEqual({
      scopeKey: dressage,
      showType: 'ridden',
      discipline: 'Dressage',
      rank: 'legendary',
      prestigeEventId: 8,
      prestigeTotal: 20000,
      legendaryPath: 'majorEventLegend',
      evidence: {
        results: [2, 5, 6, 7].map(id => ({
          prestigeEventId: id,
          eventClass: rows[id - 1].eventClass,
          showType: 'ridden',
          discipline: 'Dressage',
          placement: 1,
          occurrenceKey: rows[id - 1].prestigeOccurrenceKey,
        })),
        freshMajor: {
          prestigeEventId: 8,
          eventClass: 'registryChampionship',
          showType: 'ridden',
          discipline: 'Dressage',
          placement: 2,
          occurrenceKey: rows[7].prestigeOccurrenceKey,
        },
      },
    });
  });

  it('shows the second class or kind of competition a path needed, however late it came', () => {
    const rows = ledger(points(many), ...times(4, () => invitational(1)), seasonal(1, jumping));
    const held = [{ scopeKey: 'overall', rank: 'renowned', prestigeEventId: 1, reachedAt: settled(1) }];
    const found = legendaryOf(rows, 'overall', held);
    expect(found.legendaryPath).toBe('majorEventLegend');
    expect(idsOf(found)).toEqual([2, 3, 4, 6]);
  });

  it('for Conformation Legend is three Registry wins and two other results', () => {
    const rows = ledger(points(many, inHand), championship(3, inHand), ...times(3, () => registry(1, inHand)));
    const { prestigeOccurrenceKey } = rows[1];
    // A second result at the first event is not another event.
    rows.push({ ...championship(2, { ...inHand, prestigeOccurrenceKey }), id: 6 });
    rows.push({ ...championship(2, inHand), id: 7 });
    const held = [{ scopeKey: conformation, rank: 'renowned', prestigeEventId: 1, reachedAt: settled(1) }];
    const found = legendaryOf(rows, conformation, held);
    expect(found.legendaryPath).toBe('conformationLegend');
    expect(idsOf(found)).toEqual([2, 3, 4, 5, 7]);
  });

  it('is the same every time, so settlement and catch-up store the same thing', () => {
    const rows = ledger(points(10000), ...renownedResults(), ...renownedResults(jumping), points(10000), seasonal(1));
    expect(replay(rows)).toEqual(replay(rows));
    // Judged show by show, as the settlement does, or all at once, as the catch-up does.
    const held = [];
    rows.forEach((_row, index) => {
      for (const found of replay(rows.slice(0, index + 1), held)) {
        held.push({ ...found, reachedAt: settled(1) });
      }
    });
    expect(held.map(({ reachedAt: _reachedAt, ...found }) => found)).toEqual(replay(rows));
  });

  it('carries a rules version', () => {
    expect(prestigeRankRulesVersion).toBe('ranks.1');
  });

  it('several ranks on one row come lowest first, the own discipline before overall', () => {
    const rows = ledger(...renownedResults(), points(10000));
    const five = prestigeRanks.slice(0, 5);
    expect(replay(rows).map(r => `${r.scopeKey} ${r.rank}`)).toEqual([
      ...five.map(rank => `${dressage} ${rank}`),
      ...five.map(rank => `overall ${rank}`),
    ]);
  });
});
// title probe
