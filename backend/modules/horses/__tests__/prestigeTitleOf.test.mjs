/**
 * Equoria-jyf8c.8: which result is a title, which title it is and what it pays. A title is a
 * kind of event in a kind of competition (Q-DESK-772, Q-DESK-990); all Conformation Shows are
 * one kind and all Parades another. Pure function, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { horsePrestigeRules, prestigeTitleOf } from '../services/horsePrestige.mjs';

const ruledAmounts = {
  championship: 50,
  prestigeInvitational: 75,
  registryChampionship: 75,
  seasonalChampionship: 100,
};

describe('the title of a result', () => {
  const win = {
    placement: 1,
    prestigeValid: true,
    eventClass: 'championship',
    showType: 'ridden',
    discipline: 'Dressage',
  };

  it('has an amount for the four ruled classes and no other', () => {
    expect(horsePrestigeRules.titlePrestige).toEqual(ruledAmounts);
  });

  it.each(Object.entries(ruledAmounts))('a valid %s win is a title of %i', (eventClass, prestigeAwarded) => {
    expect(prestigeTitleOf({ ...win, eventClass })).toEqual({
      kind: 'title',
      awardKey: `${eventClass}/ridden/Dressage`,
      prestigeAwarded,
    });
  });

  it.each([
    ['conformation', 'Conformation'],
    ['parade', 'Parade'],
  ])('all %s classes are one title, whatever discipline the show names', (showType, scope) => {
    const keys = ['Dressage', 'Racing', scope].map(
      discipline => prestigeTitleOf({ ...win, showType, discipline }).awardKey,
    );
    expect(keys).toEqual(Array(3).fill(`championship/${showType}/${scope}`));
  });

  it.each([
    [{ placement: 2 }],
    [{ placement: 3 }],
    [{ prestigeValid: false }],
    [{ eventClass: 'regular' }],
    [{ eventClass: 'seasonalEvent' }],
    [{ eventClass: 'qualifier' }],
  ])('%j is no title', change => {
    expect(prestigeTitleOf({ ...win, ...change })).toBeNull();
  });

  it.each([
    [{ eventClass: '' }],
    [{ eventClass: ' ' }],
    [{ eventClass: undefined }],
    [{ eventClass: 'toString' }],
    [{ showType: '' }],
    [{ showType: undefined }],
    [{ discipline: '' }],
    [{ discipline: ' ' }],
    [{ discipline: undefined }],
  ])('a win with %j throws instead of making a blank or unknown key', change => {
    expect(() => prestigeTitleOf({ ...win, ...change })).toThrow();
  });
});
// title probe
