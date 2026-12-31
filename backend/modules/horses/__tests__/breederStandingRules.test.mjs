/**
 * What a breeder needs in one breed for each standing (Equoria-2xni0.4; Q-DESK-765 A, 1081 A, 890 A).
 * Pure: plain rows, no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  breederStandings,
  breederStandingRulesVersion,
  judgeBreederStandings,
} from '../rules/breederStandingRules.mjs';
import { inHand, registry, result, settled } from './prestigeLedgerRows.mjs';

/** One Conformation result of horse `horseId`, settled on `day`. The id grows with every row made. */
let lastId = 0;
const shown = (horseId, eventClass, placement, day = 1, extra = {}) => ({
  id: ++lastId,
  horseId,
  ...result(eventClass, placement, { ...inHand, settledAt: settled(day), ...extra }),
});

const reachedBy = rows => judgeBreederStandings(rows).map(({ standing }) => standing);
const evidenceFor = (rows, standing) =>
  judgeBreederStandings(rows)
    .find(found => found.standing === standing)
    .evidence.results.map(({ horseId, prestigeEventId }) => [horseId, prestigeEventId]);

const [established, respected, celebrated] = [
  ['established'],
  ['established', 'respected'],
  ['established', 'respected', 'celebrated'],
];

describe('the three standings', () => {
  it('are the ones the owner named, lowest first', () => {
    expect(breederStandings).toEqual(celebrated);
    expect(breederStandingRulesVersion).toBe('standing.1');
  });

  // Each result: which horse, in what class, placed where.
  it.each([
    ['no result', [], []],
    [
      'three horses with a podium',
      established,
      [
        [1, 'regular', 1],
        [2, 'regular', 3],
        [3, 'seasonalEvent', 2],
      ],
    ],
    [
      'two horses with a podium',
      [],
      [
        [1, 'regular', 1],
        [2, 'regular', 1],
      ],
    ],
    [
      'one horse with three podiums',
      [],
      [
        [1, 'regular', 1],
        [1, 'regular', 1],
        [1, 'championship', 1],
      ],
    ],
    [
      'a third horse placed fourth',
      [],
      [
        [1, 'regular', 1],
        [2, 'regular', 1],
        [3, 'regular', 4],
      ],
    ],
    [
      'three podiums at a Qualifier or higher, one a Registry Champion',
      respected,
      [
        [1, 'qualifier', 3],
        [2, 'championship', 2],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'the same with one podium at a regular show',
      established,
      [
        [1, 'qualifier', 3],
        [2, 'regular', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'the same with second place in the Registry Championship',
      established,
      [
        [1, 'qualifier', 3],
        [2, 'championship', 1],
        [3, 'registryChampionship', 2],
      ],
    ],
    [
      'three winners at a Championship or higher, two of them Registry Champions',
      celebrated,
      [
        [1, 'championship', 1],
        [2, 'registryChampionship', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'three Registry Champions',
      celebrated,
      [
        [1, 'registryChampionship', 1],
        [2, 'registryChampionship', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'two Registry Champions and the winner of a Qualifier',
      respected,
      [
        [1, 'qualifier', 1],
        [2, 'registryChampionship', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'two Registry Champions and second place at a Championship',
      respected,
      [
        [1, 'championship', 2],
        [2, 'registryChampionship', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'three winners, one of them a Registry Champion',
      respected,
      [
        [1, 'seasonalChampionship', 1],
        [2, 'prestigeInvitational', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
    [
      'three winners, one of them Registry Champion twice',
      respected,
      [
        [1, 'championship', 1],
        [2, 'championship', 1],
        [3, 'registryChampionship', 1],
        [3, 'registryChampionship', 1],
      ],
    ],
  ])('%s gives %j', (_label, expected, results) => {
    expect(reachedBy(results.map(row => shown(...row)))).toEqual(expected);
  });

  it('counts nothing from a class without five horses of five owners', () => {
    const invalid = { prestigeValid: false };
    const two = [shown(1, 'regular', 1), shown(2, 'regular', 1)];
    expect(reachedBy([...two, shown(3, 'regular', 1, 1, invalid)])).toEqual([]);
    const three = [1, 2, 3].map(horseId => shown(horseId, 'qualifier', 1));
    expect(reachedBy([...three, shown(3, 'registryChampionship', 1, 1, invalid)])).toEqual(established);
  });

  it.each(['ridden', 'parade'])('counts nothing from a %s show', showType => {
    const two = [shown(1, 'regular', 1), shown(2, 'regular', 1)];
    expect(reachedBy([...two, shown(3, 'championship', 1, 1, { showType })])).toEqual([]);
  });
});

describe('the evidence', () => {
  it('is the earliest result of the first three horses, by when it was settled and then by id', () => {
    const late = shown(4, 'regular', 1, 9);
    const [sameTime, sameTimeLater] = [shown(3, 'regular', 1, 5), shown(2, 'regular', 1, 5)];
    const [first, firstAgain] = [shown(1, 'regular', 2, 3), shown(1, 'regular', 1, 4)];
    const rows = [late, sameTimeLater, sameTime, firstAgain, first];
    const expected = [first, sameTime, sameTimeLater].map(({ horseId, id }) => [horseId, id]);
    expect(evidenceFor(rows, 'established')).toEqual(expected);
    expect(evidenceFor(rows.toReversed(), 'established')).toEqual(expected);
    expect(judgeBreederStandings(rows)[0].reachedAt).toEqual(settled(5));
  });

  it('holds the Registry Champions a standing needs, however late they won', () => {
    const early = [1, 2, 3, 4].map(horseId => shown(horseId, 'championship', 1, horseId));
    const wins = [shown(2, 'registryChampionship', 1, 20), shown(9, 'registryChampionship', 1, 21)];
    const rows = [...early, ...wins];
    expect(evidenceFor(rows, 'respected')).toEqual([
      [1, early[0].id],
      [3, early[2].id],
      [2, wins[0].id],
    ]);
    expect(evidenceFor(rows, 'celebrated')).toEqual([
      [1, early[0].id],
      [2, wins[0].id],
      [9, wins[1].id],
    ]);
    expect(judgeBreederStandings(rows).map(({ reachedAt }) => reachedAt)).toEqual([3, 20, 21].map(settled));
  });
});

describe('a result that was not read whole', () => {
  const whole = { id: 1, horseId: 1, ...registry(1, inHand) };
  it.each(['id', 'horseId', 'showType', 'eventClass', 'placement', 'prestigeValid', 'settledAt'])(
    'is refused without %s',
    column => {
      const { [column]: _unread, ...rest } = whole;
      expect(() => judgeBreederStandings([rest])).toThrow(`without ${column}`);
    },
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
