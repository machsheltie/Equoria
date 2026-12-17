/**
 * paradeDecorationRarityGlitter.test.mjs (Equoria-uhk47, design B-9)
 *
 * Decoration rarity tiers, Glitter Spray's seven-day week and place, and the
 * four-place limit, as pure arithmetic over a horse's tack document.
 * Owner rulings: Q-DESK-485, 486, 519 (tier points), 520 (one rarity per design),
 * 521 (no repeats), 522 (Glitter takes a place), 523 (spray day plus six, Eastern).
 */

import { describe, it, expect } from '@jest/globals';
import { paradeDecorationPoints, paradeDecorationRarityPoints } from '../rules/paradeShowRules.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const sprayDay = gameDayIndex(new Date('2026-12-10T15:00:00Z'));
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 3600 * 1000);
const sprayed = day => ({ sprayedAt: noonOf(day).toISOString() });
const open = { gateOpen: true };

describe('rarity tiers (Q-DESK-519, P-14c)', () => {
  it('pays Common 2.5, Uncommon 3, Rare 3.5, Ultra Rare 4, Legendary 5', () => {
    expect(paradeDecorationRarityPoints).toEqual({
      common: 2.5,
      uncommon: 3,
      rare: 3.5,
      ultraRare: 4,
      legendary: 5,
    });
  });

  const catalog = [
    { id: 'plainRibbon', category: 'decorative' },
    { id: 'uncommonWrap', category: 'decorative', rarity: 'uncommon' },
    { id: 'rareBlanket', category: 'decorative', rarity: 'rare' },
    { id: 'ultraRareTack', category: 'decorative', rarity: 'ultraRare' },
    { id: 'legendaryCrown', category: 'decorative', rarity: 'legendary' },
    { id: 'wrongTier', category: 'decorative', rarity: 'mythic' },
  ];

  it('a design with no rarity is store-bought: 2.5; each tier scores its own points (worked example 3.7 horse B: 15.5)', () => {
    const tack = { decorations: ['legendaryCrown', 'ultraRareTack', 'rareBlanket', 'uncommonWrap'] };
    expect(paradeDecorationPoints(tack, { ...open, catalog }).points).toBe(15.5);
    expect(paradeDecorationPoints({ decorations: ['plainRibbon'] }, { ...open, catalog }).points).toBe(2.5);
  });

  it('four Legendary add 20 and four store-bought add 10', () => {
    const four = ['a', 'b', 'c', 'd'];
    const legendary = four.map(id => ({ id, category: 'decorative', rarity: 'legendary' }));
    const plain = four.map(id => ({ id, category: 'decorative' }));
    expect(paradeDecorationPoints({ decorations: four }, { ...open, catalog: legendary }).points).toBe(20);
    expect(paradeDecorationPoints({ decorations: four }, { ...open, catalog: plain }).points).toBe(10);
  });

  it('a rarity word outside the five tiers scores nothing and takes no place (no invented value)', () => {
    const tack = { decorations: ['wrongTier', 'plainRibbon'] };
    expect(paradeDecorationPoints(tack, { ...open, catalog })).toMatchObject({
      worn: ['plainRibbon'],
      points: 2.5,
    });
  });

  it('scores nothing behind the launch gate, whatever the tier', () => {
    const tack = { decorations: ['legendaryCrown'] };
    expect(paradeDecorationPoints(tack, { gateOpen: false, catalog })).toMatchObject({
      worn: ['legendaryCrown'],
      points: 0,
    });
  });
});

describe('Glitter Spray week and place (Q-DESK-486, 522, 523, P-12a, P-12b)', () => {
  it('counts 2.5 on the spray day and each of the next six days, not the day before or the eighth', () => {
    const tack = { glitterSpray: sprayed(sprayDay) };
    const pointsOn = day => paradeDecorationPoints(tack, { ...open, runDayIndex: day }).points;
    expect(pointsOn(sprayDay - 1)).toBe(0);
    for (let offset = 0; offset <= 6; offset += 1) {
      expect(pointsOn(sprayDay + offset)).toBe(2.5);
    }
    expect(pointsOn(sprayDay + 7)).toBe(0);
  });

  it('the week runs on Eastern dates: a spray at 23:30 Eastern is that Eastern day, not the UTC day', () => {
    const lateEvening = new Date(startOfGameDayIndex(sprayDay + 1).getTime() - 30 * 60 * 1000);
    const tack = { glitterSpray: { sprayedAt: lateEvening.toISOString() } };
    expect(gameDayIndex(lateEvening)).toBe(sprayDay);
    expect(paradeDecorationPoints(tack, { ...open, runDayIndex: sprayDay + 6 }).points).toBe(2.5);
    expect(paradeDecorationPoints(tack, { ...open, runDayIndex: sprayDay + 7 }).points).toBe(0);
  });

  it('is an ordinary decoration no longer: Glitter Spray listed in decorations scores nothing without a week', () => {
    const tack = { decorations: ['glitter-spray', 'show-ribbon'] };
    expect(paradeDecorationPoints(tack, { ...open, runDayIndex: sprayDay })).toMatchObject({
      worn: ['show-ribbon'],
      points: 2.5,
    });
  });

  it('takes one of the four places: with Glitter running only three other decorations count', () => {
    const tack = {
      decorations: ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'floral-browband'],
      glitterSpray: sprayed(sprayDay),
    };
    const running = paradeDecorationPoints(tack, { ...open, runDayIndex: sprayDay + 2 });
    expect(running.worn).toEqual(['show-ribbon', 'braided-mane-wrap', 'parade-blanket']);
    expect(running.points).toBe(10);
    expect(running.glitterSpray).toMatchObject({ active: true, sprayedDayIndex: sprayDay });
    const ended = paradeDecorationPoints(tack, { ...open, runDayIndex: sprayDay + 7 });
    expect(ended.worn).toHaveLength(4);
    expect(ended.points).toBe(10);
    expect(ended.glitterSpray.active).toBe(false);
  });

  it('records the week status behind the closed gate and scores 0', () => {
    const result = paradeDecorationPoints(
      { glitterSpray: sprayed(sprayDay) },
      { gateOpen: false, runDayIndex: sprayDay },
    );
    expect(result.points).toBe(0);
    expect(result.glitterSpray.active).toBe(true);
  });

  it('a malformed spray record or no run day never counts', () => {
    expect(
      paradeDecorationPoints({ glitterSpray: { sprayedAt: 'nope' } }, { ...open, runDayIndex: sprayDay }).points,
    ).toBe(0);
    expect(paradeDecorationPoints({ glitterSpray: sprayed(sprayDay) }, open).points).toBe(0);
  });
});
