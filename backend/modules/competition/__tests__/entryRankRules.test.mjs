/**
 * The Prestige rank rule of a show entry, without a database (Equoria-3siaj.3).
 *
 * Q-DESK-770, 771 and Bible volume 13: a Qualifier, Championship or Invitational asks for a rank
 * in its own kind of competition, once, at entry. The ranks themselves are tested in
 * majorEventRules.test.mjs; here: where the rule sits among the others, that nothing left unread
 * passes for "no rank needed", and the words of the refusal.
 */

import { describe, it, expect } from '@jest/globals';
import {
  entryRefusalMessage,
  entryRefusals,
  evaluateEntryRules,
  prestigeRankRefusal,
} from '../../../utils/competitionEntryRules.mjs';
import { rankRuleOf, showEventSelect } from '../rules/majorEventRules.mjs';

const stored = {
  showType: 'ridden',
  discipline: 'Dressage',
  prestigeEventClass: 'championship',
  prestigeOccurrenceKey: 'championship/2027-02-01/ridden/Dressage',
};

describe('what a stored show asks', () => {
  it('names the rank, where it must be held and the sentence players read', () => {
    expect(rankRuleOf(stored)).toEqual({
      rankNeeded: 'accomplished',
      rankScope: 'ridden/Dressage',
      rankRequirement: 'For horses with the Prestige rank Accomplished in Dressage.',
    });
  });

  it.each(['regular', 'seasonalEvent'])('asks for nothing at a %s show', prestigeEventClass => {
    expect(rankRuleOf({ ...stored, prestigeEventClass, prestigeOccurrenceKey: null })).toEqual({
      rankNeeded: null,
      rankScope: null,
      rankRequirement: null,
    });
  });

  it.each(Object.keys(showEventSelect))('stops when %s was not read', column => {
    const { [column]: _left, ...unread } = stored;
    expect(() => rankRuleOf(unread)).toThrow();
  });

  it('stops for a class that has no rule yet', () => {
    expect(() => rankRuleOf({ ...stored, prestigeEventClass: 'seasonalChampionship' })).toThrow(/seasonalChampionship/);
  });
});

describe('the rank rule', () => {
  it.each([
    [[], 'prestigeRankRequired'],
    [['recognized'], 'prestigeRankRequired'],
    [['recognized', 'accomplished'], null],
    [['legendary'], null],
  ])('with the ranks %j answers %s at a Championship', (ranksHeld, expected) => {
    expect(prestigeRankRefusal('accomplished', ranksHeld)).toBe(expected);
  });

  it('asks nothing when the show needs no rank', () => {
    expect(prestigeRankRefusal(null, [])).toBeNull();
  });

  it.each([undefined, null])('stops when the ranks held are %s: they were not read', ranksHeld => {
    expect(() => prestigeRankRefusal('accomplished', ranksHeld)).toThrow(/ranks/);
  });
});

describe('the rank among the other entry rules', () => {
  const rankless = { rankNeeded: 'accomplished', ranksHeld: [] };

  it('is judged for a Conformation Show too', () => {
    const show = { showType: 'conformation', levelMin: 1, levelMax: 999 };
    expect(evaluateEntryRules({ show, ...rankless })).toBe('prestigeRankRequired');
    expect(evaluateEntryRules({ show, ...rankless, ranksHeld: ['accomplished'] })).toBeNull();
  });

  it('comes after a double entry and before what the player can still put right', () => {
    const show = { showType: 'ridden', discipline: 'Dressage', levelMin: 1, levelMax: 999 };
    const input = { show, horse: { dateOfBirth: null }, assignment: null, userId: 'me', ...rankless };
    expect(evaluateEntryRules({ ...input, alreadyEntered: true })).toBe('alreadyEntered');
    expect(evaluateEntryRules(input)).toBe('prestigeRankRequired');
    expect(evaluateEntryRules({ ...input, ranksHeld: ['elite'] })).not.toBe('prestigeRankRequired');
  });

  it('stops when a caller read the event class but passed no rank', () => {
    const show = { showType: 'conformation', levelMin: 1, levelMax: 999, prestigeEventClass: 'regular' };
    expect(() => evaluateEntryRules({ show })).toThrow(/rank/);
    expect(evaluateEntryRules({ show, rankNeeded: null })).toBeNull();
  });
});

describe('the words of the refusal', () => {
  it('says what the show asks and that this horse is not there yet', () => {
    const { rankRequirement } = rankRuleOf(stored);
    expect(entryRefusalMessage('prestigeRankRequired', { rankRequirement })).toBe(
      'For horses with the Prestige rank Accomplished in Dressage. This horse has not reached that rank yet.',
    );
  });

  it('has a plain sentence without the show, and answers 400', () => {
    expect(entryRefusals.prestigeRankRequired).toEqual({
      status: 400,
      message: 'This horse does not have the Prestige rank this show asks for',
    });
  });
});
// title probe
