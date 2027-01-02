/**
 * The rules of a Registry Championship, without a database (Equoria-2xni0.6): when they open, the
 * key and name, and that no show of this class is ever judged without its breed.
 *
 * Rulings: once a month on its first Monday (Q-DESK-1082, 1245), 250 EQ (Q-DESK-1083), for one
 * breed, Accomplished in Conformation (Q-DESK-1181). The dates are typed in from a calendar.
 */

import { describe, it, expect } from '@jest/globals';
import { entryRefusals, evaluateEntryRules, registryBreedRefusal } from '../../../utils/competitionEntryRules.mjs';
import {
  rankRuleOf,
  registryChampionshipKey,
  registryChampionshipOf,
  registryChampionshipsOpenIn,
  showEntryRuleSelect,
} from '../rules/majorEventRules.mjs';

const monday = new Date('2027-02-01T05:00:00.000Z');
const key = 'registryChampionship/2027-02-01/conformation/17';
const stored = {
  showType: 'conformation',
  discipline: 'Conformation',
  levelMin: 1,
  levelMax: 999,
  prestigeEventClass: 'registryChampionship',
  prestigeOccurrenceKey: key,
  registryBreedId: 17,
  registryBreed: { name: 'Arabian' },
};

describe('the event', () => {
  it('is one Conformation Show for one breed, at 250 EQ and every level', () => {
    expect(registryChampionshipOf({ weekStart: monday, breed: { id: 17, name: 'Arabian' } })).toEqual({
      eventClass: 'registryChampionship',
      showType: 'conformation',
      discipline: 'Conformation',
      registryBreedId: 17,
      occurrenceKey: key,
      name: 'Arabian Registry Championship, week of February 1, 2027',
      entryFee: 250,
      levelMin: 1,
      levelMax: 999,
    });
  });

  it.each([
    ['a Tuesday', { weekStart: new Date('2027-02-02T05:00:00.000Z'), breedId: 17 }],
    ['midnight UTC', { weekStart: new Date('2027-02-01T00:00:00.000Z'), breedId: 17 }],
    ['no breed', { weekStart: monday, breedId: undefined }],
    ['breed 0', { weekStart: monday, breedId: 0 }],
  ])('has no key for %s', (_name, event) => {
    expect(() => registryChampionshipKey(event)).toThrow();
  });
});

describe('the weeks they open in', () => {
  it.each([
    ['2027-02-01T05:00:00.000Z', true], // the 1st
    ['2027-02-08T05:00:00.000Z', false],
    ['2027-02-22T05:00:00.000Z', false],
    ['2027-05-31T04:00:00.000Z', false], // June begins the day after
    ['2027-06-07T04:00:00.000Z', true], // the 7th, the latest a first Monday can be
    ['2027-06-14T04:00:00.000Z', false],
    ['2027-11-01T04:00:00.000Z', true], // the clocks go back six days later
    ['2027-11-08T05:00:00.000Z', false],
  ])('the week of %s: %s', (weekStart, opens) => {
    expect(registryChampionshipsOpenIn(new Date(weekStart), monday)).toBe(opens);
  });

  it('are none before the first Monday that counts, and none while it is not set', () => {
    expect(registryChampionshipsOpenIn(new Date('2027-01-04T05:00:00.000Z'), monday)).toBe(false);
    expect(registryChampionshipsOpenIn(monday, null)).toBe(false);
  });

  it.each([undefined, new Date('2027-02-02T05:00:00.000Z')])('stops on the first Monday %s', first => {
    expect(() => registryChampionshipsOpenIn(monday, first)).toThrow(/first registry Monday/);
  });
});

describe('what a stored one asks of a horse', () => {
  it('names its breed and its rank', () => {
    expect(rankRuleOf(stored)).toEqual({
      rankNeeded: 'accomplished',
      rankScope: 'conformation/Conformation',
      rankRequirement: 'For horses with the Prestige rank Accomplished in Conformation.',
      breedNeeded: 17,
      breedRequirement: 'This show is for the Arabian breed only.',
    });
    expect(Object.keys(showEntryRuleSelect)).toEqual(expect.arrayContaining(['registryBreedId', 'registryBreed']));
  });

  it.each([undefined, null])('stops when its breed reads %s', registryBreedId => {
    expect(() => rankRuleOf({ ...stored, registryBreedId })).toThrow(/registryBreedId/);
  });

  it.each([
    ['no key', { prestigeOccurrenceKey: null }],
    ['the key of another breed', { registryBreedId: 18 }],
    ['the key of another class', { prestigeOccurrenceKey: 'championship/2027-02-01/conformation/17' }],
    ['a key of a Tuesday', { prestigeOccurrenceKey: 'registryChampionship/2027-02-02/conformation/17' }],
    ['a key without a day', { prestigeOccurrenceKey: 'registryChampionship/2027-02/conformation/17' }],
    ['a key with more behind it', { prestigeOccurrenceKey: `${key}/premier` }],
    ['a ridden show', { showType: 'ridden', discipline: 'Dressage' }],
  ])('stops for %s', (_name, change) => {
    expect(() => rankRuleOf({ ...stored, ...change })).toThrow(/unusable occurrence key/);
  });
});

describe('the breed rule', () => {
  it.each([
    [17, null],
    [18, 'registryBreedRequired'],
    [null, 'registryBreedRequired'],
  ])('a horse in the registry %s answers %s', (breedHeld, expected) => {
    expect(registryBreedRefusal(17, breedHeld)).toBe(expected);
  });

  it('asks nothing of a show that names no breed', () => {
    expect(registryBreedRefusal(undefined, undefined)).toBeNull();
  });

  it('stops when the registry of the horse, or the breed of the show, was not read', () => {
    expect(() => registryBreedRefusal(17, undefined)).toThrow(/not read/);
    expect(() => registryBreedRefusal(null, 17)).toThrow(/not read/);
  });

  it('speaks before the rank, and answers 400', () => {
    const asked = { show: stored, rankNeeded: 'accomplished', ranksHeld: [], breedNeeded: 17 };
    expect(evaluateEntryRules({ ...asked, breedHeld: 18 })).toBe('registryBreedRequired');
    expect(evaluateEntryRules({ ...asked, breedHeld: 17 })).toBe('prestigeRankRequired');
    expect(evaluateEntryRules({ ...asked, breedHeld: 17, ranksHeld: ['accomplished'] })).toBeNull();
    expect(entryRefusals.registryBreedRequired.status).toBe(400);
  });

  it('stops when a caller judges such a show and passes no breed', () => {
    const asked = { show: stored, rankNeeded: 'accomplished', ranksHeld: ['accomplished'] };
    expect(() => evaluateEntryRules(asked)).toThrow(/breed/);
  });
});
