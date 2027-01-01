/**
 * Equoria-jyf8c.3: the Prestige event class is the one stored on the show, and nothing is
 * ever read as a regular show by mistake. A ledger row is never rewritten, so a show whose
 * class cannot be trusted must stop its settlement. Pure function, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { horsePrestigeRules, prestigeEventOf } from '../services/horsePrestige.mjs';

const gameShow = (extra = {}) => ({
  id: 7,
  prestigeEventClass: 'regular',
  prestigeOccurrenceKey: null,
  hostUserId: null,
  createdByUserId: null,
  createdByClubId: null,
  ...extra,
});
const championship = (extra = {}) =>
  gameShow({ prestigeEventClass: 'championship', prestigeOccurrenceKey: 'championship/test', ...extra });

describe('prestigeEventOf', () => {
  it.each(Object.keys(horsePrestigeRules.eventClassWeights))('reads %s and its key as stored', eventClass => {
    expect(prestigeEventOf(gameShow({ prestigeEventClass: eventClass, prestigeOccurrenceKey: 'some/key' }))).toEqual({
      eventClass,
      occurrenceKey: 'some/key',
    });
  });

  it('a regular show needs no key, whoever made it', () => {
    const regular = { eventClass: 'regular', occurrenceKey: null };
    for (const maker of [{}, { hostUserId: 'u' }, { createdByUserId: 'u' }, { createdByClubId: 3 }]) {
      expect(prestigeEventOf(gameShow(maker))).toEqual(regular);
    }
  });

  it.each([
    ['missing show', undefined, /no show/i],
    [
      'unknown class',
      championship({ prestigeEventClass: 'clubShowcase' }),
      /unknown Prestige event class: clubShowcase/i,
    ],
    [
      'class named like an object method',
      championship({ prestigeEventClass: 'toString' }),
      /unknown Prestige event class/i,
    ],
    ['class that was not read', championship({ prestigeEventClass: undefined }), /unknown Prestige event class/i],
    ['class without a key', championship({ prestigeOccurrenceKey: null }), /no occurrence key/i],
    ['class with a blank key', championship({ prestigeOccurrenceKey: ' \t\n' }), /no occurrence key/i],
    ['class on a hosted show', championship({ hostUserId: 'u' }), /player or a club/i],
    ['class on a player show', championship({ createdByUserId: 'u' }), /player or a club/i],
    ['class on a club show', championship({ createdByClubId: 3 }), /player or a club/i],
  ])('throws on a %s', (_label, row, message) => {
    expect(() => prestigeEventOf(row)).toThrow(message);
  });
});
// title probe
