/**
 * The words for a horse's titles (Equoria-jyf8c.9) and ranks (Equoria-jyf8c.6): authored names only, never a stored code.
 */
import { describe, expect, it } from 'vitest';
import { prestigeRankName, prestigeTypeLabel, titleShowWords, titleWords } from '../prestigeWords';

const dressage = { showType: 'ridden', discipline: 'Dressage' };
const conformation = { showType: 'conformation', discipline: 'Conformation' };
const parade = { showType: 'parade', discipline: 'Reining' };

describe('the kind of competition', () => {
  it.each([
    [dressage, 'Dressage'],
    [conformation, 'Conformation'],
    [parade, 'Parade'],
  ])('%o reads %s', (kind, words) => {
    expect(prestigeTypeLabel(kind)).toBe(words);
  });
});

describe('a rank', () => {
  it.each([
    ['recognized', 'Recognized'],
    ['accomplished', 'Accomplished'],
    ['distinguished', 'Distinguished'],
    ['elite', 'Elite'],
    ['renowned', 'Renowned'],
    ['legendary', 'Legendary'],
  ])('%s has its authored name', (rank, name) => {
    expect(prestigeRankName(rank)).toBe(name);
  });

  it.each(['moonlit', 'toString', undefined])('%s has none', (rank) => {
    expect(prestigeRankName(rank)).toBeNull();
  });
});

describe('a title', () => {
  it.each([
    ['championship', dressage, 'Dressage Championship'],
    ['prestigeInvitational', dressage, 'Dressage Prestige Invitational'],
    ['registryChampionship', conformation, 'Conformation Registry Championship'],
    ['seasonalChampionship', parade, 'Parade Seasonal Championship'],
  ])('%s has its authored name', (eventClass, kind, words) => {
    expect(titleWords({ eventClass, ...kind })).toBe(words);
  });

  it.each(['moonlightGala', 'toString'])('of an unknown kind (%s) never shows its code', (code) => {
    expect(titleWords({ eventClass: code, ...dressage })).toBe('Dressage title');
  });
});

describe('the show a title was won at', () => {
  const won = { eventClass: 'championship', ...dressage };

  it.each([
    ['Dressage Championship, week of February 1, 2027', 'week of February 1, 2027'],
    ['Dressage Championship, week of February 1, 2027 (2)', 'week of February 1, 2027 (2)'],
    ['Moonlit Cup', 'Moonlit Cup'],
    ['Reining Championship, week of February 1, 2027', undefined],
  ])('%s', (showName, words) => {
    expect(titleShowWords({ ...won, showName })).toBe(words ?? showName);
  });

  it('keeps the whole name of a Premier Invitational, which wins the Invitational title', () => {
    const showName = 'Dressage Premier Invitational, week of February 1, 2027';
    expect(titleShowWords({ ...won, eventClass: 'prestigeInvitational', showName })).toBe(showName);
  });

  it('is a dash when the show is gone', () => {
    expect(titleShowWords({ ...won, showName: null })).toBe('—');
  });
});
