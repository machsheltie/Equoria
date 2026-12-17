/**
 * glitterSprayWeek.test.mjs (Equoria-uhk47, design B-9)
 *
 * Applying Glitter Spray to a horse's tack document: once, one horse, a week of
 * spray day plus six Eastern dates, no re-spray while it lasts, refused while
 * four other Parade items are worn so the four-place limit always holds
 * (Q-DESK-486, 522, 523; design 3.3 "Applying it").
 */

import { describe, it, expect } from '@jest/globals';
import {
  glitterSprayRefusal,
  paradeItemPlaces,
  paradeItemPlacesUsed,
  withGlitterSpray,
} from '../services/paradeDecorationPlaces.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';

const day = gameDayIndex(new Date('2026-12-10T15:00:00Z'));
const noonOf = index => new Date(startOfGameDayIndex(index).getTime() + 12 * 3600 * 1000);
const four = ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'floral-browband'];

describe('Glitter Spray application (B-9)', () => {
  it('a horse has four Parade item places', () => {
    expect(paradeItemPlaces).toBe(4);
  });

  it('sprays a bare horse: records the spray instant and keeps the rest of the tack', () => {
    const now = noonOf(day);
    const next = withGlitterSpray({ saddle: 'dressage-saddle', decorations: ['show-ribbon'] }, now);
    expect(next).toEqual({
      saddle: 'dressage-saddle',
      decorations: ['show-ribbon'],
      glitterSpray: { sprayedAt: now.toISOString() },
    });
    expect(paradeItemPlacesUsed(next, day)).toBe(2);
  });

  it('is refused for the whole week (spray day plus six) and allowed on the eighth day', () => {
    const tack = withGlitterSpray({}, noonOf(day));
    for (let offset = 0; offset <= 6; offset += 1) {
      expect(glitterSprayRefusal(tack, noonOf(day + offset))).toMatch(/still glitter/i);
      expect(() => withGlitterSpray(tack, noonOf(day + offset))).toThrow(/still glitter/i);
    }
    expect(glitterSprayRefusal(tack, noonOf(day + 7))).toBeNull();
    expect(withGlitterSpray(tack, noonOf(day + 7)).glitterSpray.sprayedAt).toBe(noonOf(day + 7).toISOString());
  });

  it('is refused while four other decorations are worn, allowed with three', () => {
    expect(glitterSprayRefusal({ decorations: four }, noonOf(day))).toMatch(/four/i);
    expect(() => withGlitterSpray({ decorations: four }, noonOf(day))).toThrow(/four/i);
    expect(glitterSprayRefusal({ decorations: four.slice(0, 3) }, noonOf(day))).toBeNull();
  });

  it('a Glitter Spray id left in decorations is not one of the other items', () => {
    expect(paradeItemPlacesUsed({ decorations: ['glitter-spray', 'show-ribbon'] }, day)).toBe(1);
  });
});
