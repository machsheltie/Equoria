/**
 * Equoria-0q8zk: who is a Prestige Breeder or Prestige Stable for one quarter (Q-DESK-775), and
 * which club earns Club Prestige (Q-DESK-777). Pure functions, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { judgeQuarter, quarterlyPrestigeRulesVersion } from '../rules/quarterlyPrestigeRules.mjs';
import { horsePrestigeRules } from '../services/horsePrestige.mjs';
import { championship, invitational, qualifier, registry, result, seasonal } from './prestigeLedgerRows.mjs';

let showCount = 0;
/** One counted-or-not result of one horse, at a show of its own unless `extra` says otherwise. */
const of = (horseId, make, placement, extra = {}) => make(placement, { showId: ++showCount, horseId, ...extra });

const byHorse = rows => judgeQuarter(rows, 'horseId');
const byOwner = rows => judgeQuarter(rows, 'runOwnerId');

/** Three horses placed, the third one winning above Qualifier. */
const threeHorses = () => [of(1, qualifier, 2), of(2, qualifier, 3), of(3, championship, 1)];

describe('judgeQuarter: three different horses and a win above Qualifier', () => {
  it('says the rules version', () => {
    expect(quarterlyPrestigeRulesVersion).toBe('quarter.1');
  });

  it('two horses with ten placings between them are not enough', () => {
    const rows = [
      of(1, championship, 1),
      ...Array.from({ length: 4 }, () => of(1, qualifier, 1)),
      ...Array.from({ length: 5 }, () => of(2, qualifier, 2)),
    ];
    expect(byHorse(rows)).toBeNull();
  });

  it('the winning horse is one of the three, and every counting result is the evidence', () => {
    const rows = threeHorses();
    expect(byHorse(rows)).toEqual(
      rows.map(({ showId, horseId, eventClass, placement }) => ({
        showId,
        horseId,
        eventClass,
        placement,
      })),
    );
  });

  it('three horses without a win above Qualifier are not enough', () => {
    const rows = [of(1, qualifier, 1), of(2, qualifier, 1), of(3, championship, 2)];
    expect(byHorse(rows)).toBeNull();
  });

  it('a Championship second place and a Qualifier win are not a Championship win', () => {
    const rows = [of(1, championship, 2), of(2, qualifier, 1), of(3, qualifier, 3)];
    expect(byHorse(rows)).toBeNull();
  });

  it.each([championship, invitational, registry, seasonal])(
    'a win in any class above Qualifier meets the win rule (%#)',
    make => {
      const rows = [of(1, qualifier, 2), of(2, qualifier, 3), of(3, make, 1)];
      expect(byHorse(rows)).toHaveLength(3);
    },
  );

  it('nobody with no results qualifies', () => {
    expect(byHorse([])).toBeNull();
  });
});

/** Every event class the game stores: does a placing count, and does a win meet the win rule? */
const classes = {
  regular: { counts: false, winRule: false },
  seasonalEvent: { counts: false, winRule: false },
  qualifier: { counts: true, winRule: false },
  championship: { counts: true, winRule: true },
  prestigeInvitational: { counts: true, winRule: true },
  registryChampionship: { counts: true, winRule: true },
  seasonalChampionship: { counts: true, winRule: true },
};

describe('judgeQuarter: what counts', () => {
  it('this table names every event class, so a new one has to be decided', () => {
    expect(Object.keys(classes).sort()).toEqual(Object.keys(horsePrestigeRules.eventClassWeights).sort());
  });

  it.each(Object.entries(classes))('%s as the third horse, and as the win', (name, expected) => {
    const inClass = (placement, extra) => result(name, placement, extra);

    const third = [of(1, qualifier, 2), of(2, championship, 1), of(3, inClass, 3)];
    expect(byHorse(third) !== null).toBe(expected.counts);

    const win = [of(1, qualifier, 2), of(2, qualifier, 3), of(3, inClass, 1)];
    expect(byHorse(win) !== null).toBe(expected.winRule);
  });

  it.each([
    ['a fourth place', { placement: 4 }],
    ['an unplaced horse', { placement: 0 }],
    ['an invalid field', { prestigeValid: false }],
    ['a regular show, the Club Championship included', { eventClass: 'regular' }],
  ])('%s adds nothing, neither as a horse nor as evidence', (_label, change) => {
    const spoiled = { ...of(3, qualifier, 1), ...change };
    expect(byHorse([of(1, qualifier, 2), of(2, championship, 1), spoiled])).toBeNull();

    const rows = [...threeHorses(), spoiled];
    expect(byHorse(rows).map(r => r.showId)).toEqual(rows.slice(0, 3).map(r => r.showId));
  });

  it('a Championship win in an invalid field is not the win', () => {
    const rows = [
      of(1, qualifier, 2),
      of(2, qualifier, 3),
      of(3, qualifier, 1),
      of(3, championship, 1, { prestigeValid: false }),
    ];
    expect(byHorse(rows)).toBeNull();
  });

  it('the evidence is in show then horse order, whatever order the rows were read in', () => {
    const rows = [
      of(3, championship, 1, { showId: 20 }),
      of(2, qualifier, 3, { showId: 100 }),
      of(9, qualifier, 2, { showId: 3 }),
      of(1, qualifier, 2, { showId: 20 }),
    ];
    const evidence = byHorse(rows);
    expect(evidence.map(r => [r.showId, r.horseId])).toEqual([
      [3, 9],
      [20, 1],
      [20, 3],
      [100, 2],
    ]);
    expect(byHorse(rows.toReversed())).toEqual(evidence);
  });
});

describe('judgeQuarter counted by owner, for clubs', () => {
  const member = runOwnerId => ({ runOwnerId });

  it('three different members qualify, and the evidence names them', () => {
    const rows = [
      of(1, qualifier, 2, member('ann')),
      of(2, qualifier, 3, member('bea')),
      of(3, championship, 1, member('cat')),
    ];
    expect(byOwner(rows)).toEqual(
      rows.map(({ showId, horseId, eventClass, placement, runOwnerId }) => ({
        showId,
        horseId,
        eventClass,
        placement,
        runOwnerId,
      })),
    );
  });

  it('three horses of one owner are three horses and one owner', () => {
    const rows = threeHorses().map(row => ({ ...row, runOwnerId: 'ann' }));
    expect(byOwner(rows)).toBeNull();
    expect(byHorse(rows)).toHaveLength(3);
  });

  it('a horse nobody owned is not a third member', () => {
    const rows = [
      of(1, qualifier, 2, member('ann')),
      of(2, championship, 1, member('bea')),
      of(3, qualifier, 3, member(null)),
    ];
    expect(byOwner(rows)).toBeNull();
  });

  it('the win of a horse nobody owned names no club', () => {
    const rows = [
      of(1, qualifier, 2, member('ann')),
      of(2, qualifier, 3, member('bea')),
      of(3, qualifier, 2, member('cat')),
      of(4, championship, 1, member(null)),
    ];
    expect(byOwner(rows)).toBeNull();
  });

  it('a result of a horse nobody owned is left out of the evidence', () => {
    const rows = [
      of(1, qualifier, 2, member('ann')),
      of(2, qualifier, 3, member('bea')),
      of(3, championship, 1, member('cat')),
      of(4, championship, 1, member(null)),
    ];
    expect(byOwner(rows).map(r => r.horseId)).toEqual([1, 2, 3]);
  });

  it('a row read without its owner is an error, not a quiet no', () => {
    // The shared database client hides runOwnerId from a read that does not name it.
    const rows = threeHorses();
    expect(() => byOwner(rows)).toThrow(/runOwnerId/);
  });

  it('also when that row would not have counted', () => {
    const rows = [of(1, qualifier, 4)];
    expect(() => byOwner(rows)).toThrow(/runOwnerId/);
  });
});

describe('judgeQuarter refuses what it cannot judge', () => {
  it.each(['horseid', 'ownerId', 'userId', undefined])('countBy %s', countBy => {
    expect(() => judgeQuarter(threeHorses(), countBy)).toThrow(/countBy/);
  });

  it.each(['showId', 'horseId', 'placement', 'prestigeValid', 'eventClass'])('a row read without %s', field => {
    const rows = threeHorses();
    delete rows[0][field];
    expect(() => byHorse(rows)).toThrow();
  });
});
// title probe
