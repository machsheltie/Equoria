/**
 * Equoria-jyf8c.4: which Prestige ranks a horse's settled results have earned.
 *
 * Legendary has its own file, horsePrestigeLegendary.test.mjs. The numbers in the group titles
 * are the acceptance points of the bead.
 *
 * Every expected answer comes from Stacey's rulings (Q-DESK-766 to 769, 988, 989) or from the
 * edge table in section 4 of the rank design. Numbers are written out here on purpose, never
 * read from the rules file. Pure functions, no database and no clock.
 */

import { describe, it, expect } from '@jest/globals';
import { isPrestigeCredential, prestigeRankPointsFor, replayPrestigeRanks } from '../rules/horsePrestigeRankRules.mjs';
import { horsePrestigeRules, scoreHorsePrestigeEvent } from '../services/horsePrestige.mjs';
import {
  many,
  dressage,
  conformation,
  settled,
  result,
  times,
  points,
  qualifier,
  championship,
  invitational,
  registry,
  seasonal,
  jumping,
  inHand,
  ledger,
  replay,
  inScope,
  ranksIn,
  highest,
  renownedResults,
} from './prestigeLedgerRows.mjs';

describe('1. the points for each rank', () => {
  it.each([
    [299, 'unranked'],
    [300, 'recognized'],
    [301, 'recognized'],
    [999, 'recognized'],
    [1000, 'accomplished'],
    [1001, 'accomplished'],
    [2499, 'accomplished'],
    [2500, 'distinguished'],
    [2501, 'distinguished'],
    [4999, 'distinguished'],
    [5000, 'elite'],
    [5001, 'elite'],
    [9999, 'elite'],
    [10000, 'renowned'],
    [10001, 'renowned'],
  ])('%i with every credential is %s, in the discipline and overall', (amount, rank) => {
    const rows = ledger(...renownedResults(), points(amount));
    expect(highest(rows)).toBe(rank);
    expect(highest(rows, 'overall')).toBe(rank);
  });

  it.each([
    [19999, 'renowned'],
    [20000, 'legendary'],
    [20001, 'legendary'],
  ])('%i with a career path and a new major placing is %s', (amount, rank) => {
    const rows = ledger(...renownedResults(), seasonal(1), points(10000), seasonal(3), points(amount - 10000));
    expect(highest(rows)).toBe(rank);
    expect(highest(rows, 'overall')).toBe(rank);
  });

  it.each([
    [14, 'unranked'],
    [15, 'recognized'],
    [16, 'recognized'],
    [49, 'recognized'],
    [50, 'accomplished'],
    [51, 'accomplished'],
    [124, 'accomplished'],
    [125, 'distinguished'],
    [126, 'distinguished'],
    [249, 'distinguished'],
    [250, 'elite'],
    [251, 'elite'],
    [499, 'elite'],
    [500, 'renowned'],
    [501, 'renowned'],
  ])('Conformation has its own points: %i with every credential is %s', (amount, rank) => {
    expect(highest(ledger(...renownedResults(inHand), points(amount, inHand)), conformation)).toBe(rank);
  });

  it.each([
    [999, 'renowned'],
    [1000, 'legendary'],
    [1001, 'legendary'],
  ])('Conformation: %i with a career path and a new major placing is %s', (amount, rank) => {
    const rows = ledger(
      ...renownedResults(inHand),
      seasonal(1, inHand),
      points(500, inHand),
      seasonal(3, inHand),
      points(amount - 500, inHand),
    );
    expect(highest(rows, conformation)).toBe(rank);
  });

  it('299 Conformation points give a Conformation rank and no overall rank; one more gives both', () => {
    expect(ranksIn(ledger(points(299, inHand)), conformation)).toEqual(['recognized']);
    expect(ranksIn(ledger(points(299, inHand)), 'overall')).toEqual([]);
    expect(ranksIn(ledger(points(300, inHand)), 'overall')).toEqual(['recognized']);
  });

  it.each([
    [299, []],
    [300, ['recognized']],
  ])('a Parade at %i gives %j', (amount, ranks) => {
    expect(ranksIn(ledger(points(amount, { showType: 'parade' })), 'parade/Parade')).toEqual(ranks);
  });

  it('Parades add up across their disciplines into one Parade rank', () => {
    const parade = (amount, discipline) => points(amount, { showType: 'parade', discipline });
    const start = [parade(150, 'Dressage'), parade(149, 'Reining')];
    expect(replay(ledger(...start))).toEqual([]);
    const found = inScope(replay(ledger(...start, parade(1, 'Racing'))), 'parade/Parade');
    expect(found).toEqual([
      expect.objectContaining({
        rank: 'recognized',
        showType: 'parade',
        discipline: 'Parade',
        prestigeTotal: 300,
      }),
    ]);
  });

  it('Conformation adds up into one rank, also when a show carries a riding discipline', () => {
    const rows = ledger(points(7, inHand), points(8, { showType: 'conformation', discipline: 'Dressage' }));
    expect(ranksIn(rows, conformation)).toEqual(['recognized']);
    expect(ranksIn(rows, dressage)).toEqual([]);
  });

  it('gives the settlement the points of a scope, for finding out when one is crossed', () => {
    const standard = {
      recognized: 300,
      accomplished: 1000,
      distinguished: 2500,
      elite: 5000,
      renowned: 10000,
      legendary: 20000,
    };
    expect(prestigeRankPointsFor('ridden')).toEqual(standard);
    expect(prestigeRankPointsFor('parade')).toEqual(standard);
    expect(prestigeRankPointsFor(null)).toEqual(standard);
    expect(prestigeRankPointsFor('conformation')).toEqual({
      recognized: 15,
      accomplished: 50,
      distinguished: 125,
      elite: 250,
      renowned: 500,
      legendary: 1000,
    });
    expect(() => prestigeRankPointsFor(undefined)).toThrow(/show type/i);
    expect(() => prestigeRankPointsFor('exhibition')).toThrow(/show type/i);
  });
});

describe('2. points alone', () => {
  it.each(['regular', 'seasonalEvent'])('a million points from %s wins stay Recognized', eventClass => {
    const rows = ledger(...times(20, () => result(eventClass, 1, { points: many })));
    expect(highest(rows)).toBe('recognized');
    expect(highest(rows, 'overall')).toBe('recognized');
  });
});

describe('3. the results each rank asks for', () => {
  const rankWith = (...results) => highest(ledger(points(many), ...results));
  // Fills Accomplished and Distinguished with results no higher rank could want.
  const distinguished = () => [qualifier(1), ...times(3, () => championship(3))];

  it.each([
    ['2 Qualifier placings', () => times(2, () => qualifier(3)), 'recognized'],
    ['3 Qualifier thirds', () => times(3, () => qualifier(3)), 'accomplished'],
    ['3 Qualifier seconds', () => times(3, () => qualifier(2)), 'accomplished'],
    ['1 Qualifier win', () => [qualifier(1)], 'accomplished'],
    ['3 Qualifier fourths', () => times(3, () => qualifier(4)), 'recognized'],
    ['1 of each kind of placing', () => [qualifier(2), championship(3), seasonal(2)], 'accomplished'],
    ['1 Championship win', () => [championship(1)], 'accomplished'],
    ['1 Major Win', () => [invitational(1)], 'accomplished'],
  ])('Accomplished: %s gives %s', (_label, results, rank) => {
    expect(rankWith(...results())).toBe(rank);
  });

  it.each([
    ['2 Championship placings', () => times(2, () => championship(2)), 'accomplished'],
    ['3 Championship thirds', () => times(3, () => championship(3)), 'distinguished'],
    ['1 Championship win', () => [championship(1)], 'distinguished'],
    ['3 Championship fourths', () => times(3, () => championship(4)), 'accomplished'],
    ['3 more Qualifier wins', () => times(3, () => qualifier(1)), 'accomplished'],
    ['2 Championship placings and 1 major', () => [championship(3), championship(2), seasonal(3)], 'distinguished'],
    ['3 major placings', () => times(3, () => registry(3)), 'distinguished'],
    ['1 Major Win', () => [invitational(1)], 'distinguished'],
  ])('Distinguished: a Qualifier win with %s gives %s', (_label, results, rank) => {
    expect(rankWith(qualifier(1), ...results())).toBe(rank);
  });

  it.each([
    ['an Invitational win', () => [invitational(1)], 'elite'],
    ['a Registry Championship win', () => [registry(1)], 'elite'],
    ['a Seasonal Championship win', () => [seasonal(1)], 'elite'],
    ['3 major seconds', () => times(3, () => seasonal(2)), 'distinguished'],
    ['1 Championship win', () => [championship(1)], 'distinguished'],
    ['3 Championship seconds more', () => times(3, () => championship(2)), 'distinguished'],
  ])('Elite: Distinguished with %s is %s', (_label, results, rank) => {
    expect(rankWith(...distinguished(), ...results())).toBe(rank);
  });

  it('any three placings do, in every mix of events, and no two', () => {
    const mixes = count => times(count + 1, (_, q) => times(count + 1 - q, (__, c) => [q, c, count - q - c])).flat();
    const placings = ([q, c, m]) => [
      ...times(q, () => qualifier(3)),
      ...times(c, () => championship(3)),
      ...times(m, () => seasonal(3)),
    ];
    expect([mixes(2).length, mixes(3).length]).toEqual([6, 10]);
    for (const [count, accomplished, distinguishedToo] of [
      [2, 'recognized', 'accomplished'],
      [3, 'accomplished', 'distinguished'],
    ]) {
      for (const mix of mixes(count)) {
        expect([mix, rankWith(...placings(mix))]).toEqual([mix, accomplished]);
      }
      for (const mix of mixes(count).filter(([q]) => q === 0)) {
        expect([mix, rankWith(qualifier(1), ...placings(mix))]).toEqual([mix, distinguishedToo]);
      }
    }
  });

  it('a result in a field that was not valid is no credential, whatever it is', () => {
    const invalid = { prestigeValid: false };
    expect(rankWith(qualifier(1, invalid))).toBe('recognized');
    expect(rankWith(qualifier(1), championship(1, invalid))).toBe('accomplished');
    expect(rankWith(...distinguished(), seasonal(1, invalid))).toBe('distinguished');
  });

  it('tells the settlement which results are credentials', () => {
    const classes = Object.keys(horsePrestigeRules.eventClassWeights);
    const credentials = classes.filter(eventClass => isPrestigeCredential(result(eventClass, 1)));
    expect(credentials).toEqual([
      'qualifier',
      'championship',
      'prestigeInvitational',
      'registryChampionship',
      'seasonalChampionship',
    ]);
    expect([1, 2, 3, 4].map(p => isPrestigeCredential(qualifier(p)))).toEqual([true, true, true, false]);
    expect(isPrestigeCredential(qualifier(1, { prestigeValid: false }))).toBe(false);
  });
});

describe('4. one result never fills two ranks in a row', () => {
  const rankWith = (...results) => highest(ledger(points(many), ...results));

  it.each([
    ['1 Championship win is Accomplished, not also Distinguished', () => [championship(1)], 'accomplished'],
    ['2 Championship wins fill both', () => times(2, () => championship(1)), 'distinguished'],
    ['5 Championship thirds cannot be split into two threes', () => times(5, () => championship(3)), 'accomplished'],
    ['6 Championship thirds can', () => times(6, () => championship(3)), 'distinguished'],
    ['2 Major Wins stop at Distinguished', () => times(2, () => seasonal(1)), 'elite'],
    ['3 Major Wins: Renowned may not use the one that made it Elite', () => times(3, () => seasonal(1)), 'elite'],
    ['4 Major Wins: a result may help again two ranks later', () => times(4, () => seasonal(1)), 'renowned'],
  ])('%s', (_label, results, rank) => {
    expect(rankWith(...results())).toBe(rank);
  });

  it('looks for an arrangement that works, whatever order the results came in', () => {
    // The Major Win has to be kept for Elite, so a Championship win fills Distinguished.
    expect(rankWith(seasonal(1), championship(1), qualifier(1))).toBe('elite');
    expect(rankWith(qualifier(1), seasonal(1), championship(1))).toBe('elite');
  });
});

describe('5. two Championship wins standing in for a Major Win', () => {
  const rankWith = (...results) => highest(ledger(points(many), ...results));
  const sameEvent = { prestigeOccurrenceKey: 'championship/one-event' };

  it('counts for Elite when they are from two events and neither made it Distinguished', () => {
    expect(rankWith(qualifier(1), ...times(2, () => championship(1)))).toBe('distinguished');
    expect(rankWith(qualifier(1), ...times(3, () => championship(1)))).toBe('elite');
  });

  it('does not count when both are from one event', () => {
    expect(rankWith(qualifier(1), championship(1), championship(1, sameEvent), championship(1, sameEvent))).toBe(
      'distinguished',
    );
  });

  it('never counts for Renowned (Q-DESK-989)', () => {
    expect(rankWith(qualifier(1), ...times(7, () => championship(1)), invitational(2))).toBe('elite');
    expect(rankWith(qualifier(1), ...times(20, () => championship(1)), invitational(1), seasonal(1))).toBe('elite');
    expect(rankWith(qualifier(1), ...times(20, () => championship(1)), invitational(1), seasonal(2))).toBe('elite');
  });
});

describe('6. Renowned', () => {
  // Fills Accomplished, Distinguished and Elite without one major result.
  const elite = () => [points(many), qualifier(1), ...times(3, () => championship(1))];
  const rankWith = (...majors) => highest(ledger(...elite(), ...majors));
  const sameEvent = { prestigeOccurrenceKey: 'seasonalChampionship/one-event' };

  it.each([
    ['no major result', () => [], 'elite'],
    ['2 Major Wins', () => times(2, () => seasonal(1)), 'elite'],
    ['2 Major Wins and a third', () => [seasonal(1), seasonal(1), invitational(3)], 'renowned'],
    ['3 Major Wins', () => times(3, () => seasonal(1)), 'renowned'],
    ['1 Major Win and 2 placings', () => [seasonal(1), invitational(2), registry(3)], 'elite'],
    ['3 major seconds', () => times(3, () => invitational(2)), 'elite'],
    ['2 Major Wins and a fourth', () => [seasonal(1), seasonal(1), invitational(4)], 'elite'],
  ])('%s after Elite: %s', (_label, majors, rank) => {
    expect(rankWith(...majors())).toBe(rank);
  });

  it('needs three separate events', () => {
    expect(rankWith(seasonal(1, sameEvent), seasonal(1, sameEvent), invitational(2))).toBe('elite');
    expect(rankWith(seasonal(1, sameEvent), seasonal(2, sameEvent), invitational(1))).toBe('elite');
    expect(rankWith(seasonal(2, sameEvent), seasonal(1, sameEvent), invitational(1))).toBe('elite');
    expect(rankWith(seasonal(1, sameEvent), seasonal(1), invitational(2))).toBe('renowned');
  });

  it('counts the best result of an event, also when the better one came later', () => {
    const rows = [seasonal(3, sameEvent), seasonal(1, sameEvent), seasonal(1), invitational(2)];
    expect(rankWith(...rows)).toBe('renowned');
    expect(rankWith(...rows.toReversed())).toBe('renowned');
    // The points last, so the rank is judged once, with every result known.
    const [, ...eliteResults] = elite();
    expect(highest(ledger(...eliteResults, ...rows, points(many)))).toBe('renowned');
    expect(highest(ledger(...eliteResults, ...rows.toReversed(), points(many)))).toBe('renowned');
  });
});

describe('9. disciplines and the overall rank', () => {
  it("another discipline's credential counts overall only", () => {
    const rows = ledger(points(many), points(many, jumping), qualifier(1), championship(1, jumping));
    expect(highest(rows, dressage)).toBe('accomplished');
    expect(highest(rows, 'ridden/Show Jumping')).toBe('accomplished');
    expect(highest(rows, 'overall')).toBe('distinguished');
  });

  it('points of every discipline add up overall and nowhere else', () => {
    const rows = ledger(points(200), points(100, jumping));
    expect(replay(rows)).toEqual([
      {
        scopeKey: 'overall',
        showType: null,
        discipline: null,
        rank: 'recognized',
        prestigeEventId: 2,
        prestigeTotal: 300,
        evidence: { results: [], freshMajor: null },
        legendaryPath: null,
      },
    ]);
  });
});

describe('10. a rank is for good', () => {
  it('a losing run takes nothing away', () => {
    const rows = [points(2500), qualifier(1), championship(1)];
    const losses = times(50, () => qualifier(9));
    expect(replay(ledger(...rows, ...losses))).toEqual(replay(ledger(...rows)));
  });

  it('a held rank is never given again, and the missing ones still are', () => {
    const rows = ledger(points(2500), qualifier(1), championship(1));
    const heldRank = (scopeKey, rank) => ({ scopeKey, rank, prestigeEventId: 1, reachedAt: settled(1) });
    expect(replay(rows, [heldRank(dressage, 'accomplished')]).map(r => `${r.scopeKey} ${r.rank}`)).toEqual([
      `${dressage} recognized`,
      'overall recognized',
      'overall accomplished',
      `${dressage} distinguished`,
      'overall distinguished',
    ]);
    const all = replay(rows).map(r => ({ ...heldRank(r.scopeKey, r.rank) }));
    expect(replay(rows, all)).toEqual([]);
  });

  it('a held rank that the ledger no longer supports is left alone', () => {
    const held = [{ scopeKey: dressage, rank: 'elite', prestigeEventId: null, reachedAt: settled(1) }];
    expect(replay(ledger(points(300)), held).map(r => r.rank)).toEqual(['recognized', 'recognized']);
  });
});

describe('11. thousands of entries', () => {
  it('5,000 regular wins in a row all count: 69,994, and still Recognized', () => {
    let streakBefore = 0;
    const rows = ledger(
      ...times(5000, () => {
        const scored = scoreHorsePrestigeEvent({
          placement: 1,
          fieldSize: 8,
          distinctOwnerCount: 8,
          eventLevel: 1,
          eventClass: 'regular',
          streakBefore,
        });
        streakBefore = scored.streakAfter;
        return points(scored.prestigeAwarded);
      }),
    );
    expect(rows.slice(0, 5).map(row => row.points)).toEqual([11, 12, 13, 14, 14]);
    expect(highest(rows)).toBe('recognized');
    // A result after them carries the whole total into the next rank.
    const [, accomplished] = inScope(replay([...rows, { ...qualifier(1), id: 5001 }]), dressage);
    expect(accomplished).toMatchObject({ rank: 'accomplished', prestigeTotal: 69994 });
  });

  it('a credential early in a career of 9,000 shows still counts at the end', () => {
    const rows = ledger(qualifier(1), ...times(8999, () => points(0)), points(1000));
    expect(ranksIn(rows, dressage)).toEqual(['recognized', 'accomplished']);
  });

  it.each([
    // The busiest career in the design: 500 shows a week for 17 weeks is 8,500 rows.
    ['ordinary shows', () => points(14)],
    ['Qualifier wins', () => qualifier(1, { points: 20 })],
    ['Championship wins', () => championship(1, { points: 20 })],
    ['major seconds', () => seasonal(2, { points: 20 })],
    ['Conformation major seconds', () => seasonal(2, { points: 20, ...inHand })],
  ])('9,000 rows of %s are judged well inside a payout', (_label, make) => {
    const rows = ledger(...times(9000, make));
    const start = performance.now();
    replay(rows);
    // A ridden payout has 5 seconds for everything; this normally takes a few milliseconds.
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('records that cannot be judged stop the work instead of losing a rank', () => {
  it.each([
    ['a credential without an event key', [qualifier(1, { prestigeOccurrenceKey: null })], /occurrence key/i],
    ['a credential with a blank event key', [qualifier(1, { prestigeOccurrenceKey: ' ' })], /occurrence key/i],
    ['an unknown event class', [result('clubShowcase', 1)], /event class/i],
    ['points that were not read', [points(undefined)], /points/i],
    ['points below zero', [points(-1)], /points/i],
    ['a placing that was not read', [qualifier(undefined)], /placement/i],
    ['a validity that was not read', [qualifier(1, { prestigeValid: undefined })], /prestigeValid/i],
    ['an unknown show type', [points(1, { showType: 'exhibition' })], /scope/i],
  ])('%s', (_label, results, message) => {
    expect(() => replay(ledger(...results))).toThrow(message);
  });

  it.each([
    ['out of order', [2, 1]],
    ['twice', [1, 1]],
    ['without an id', [undefined]],
  ])('rows %s', (_label, ids) => {
    expect(() => replay(ids.map(id => ({ ...points(1), id })))).toThrow(/order/i);
  });

  it.each([
    ['a held rank the game does not know', { rank: 'champion' }, /unknown Prestige rank/i],
    ['a held rank whose scope was not read', { scopeKey: undefined }, /scopeKey/i],
    ['a held rank whose row was not read', { prestigeEventId: undefined }, /prestigeEventId/i],
    ['a held rank with neither row nor date', { prestigeEventId: null, reachedAt: null }, /reachedAt/i],
  ])('%s', (_label, change, message) => {
    const heldRank = { scopeKey: dressage, rank: 'renowned', prestigeEventId: 1, reachedAt: settled(1) };
    expect(() => replay(ledger(points(1)), [{ ...heldRank, ...change }])).toThrow(message);
  });

  it('a row without its time, when only times can tell what came after Renowned', () => {
    const held = [{ scopeKey: dressage, rank: 'renowned', prestigeEventId: null, reachedAt: settled(1) }];
    expect(() => replay(ledger(seasonal(1, { settledAt: undefined })), held)).toThrow(/settledAt/i);
  });

  it('a regular result needs no event key, and neither does a fourth place', () => {
    const rows = ledger(points(300), qualifier(4, { prestigeOccurrenceKey: null }));
    expect(ranksIn(rows, dressage)).toEqual(['recognized']);
  });

  it('held ranks must be passed, so none can be given twice by accident', () => {
    expect(() => replayPrestigeRanks(ledger(points(300)))).toThrow();
  });

  it('no rows give no ranks', () => {
    expect(replay([])).toEqual([]);
  });
});
// title probe
