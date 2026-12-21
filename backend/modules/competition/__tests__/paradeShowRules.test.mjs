/**
 * paradeShowRules.test.mjs (Equoria-bb4i2)
 *
 * The Parade arithmetic of the approved Presentation scoring design, section 3,
 * checked against its worked examples (3.6, 3.7) and rows P-3, P-14..P-14e,
 * P-14a, P-27a, P-27b. Pure functions: no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  paradeBaseScore,
  paradeDecorationPoints,
  paradeDecorationsScoringOpen,
  paradeGroomingPoints,
  paradeRiderPoints,
  paradeTemperamentPoints,
} from '../rules/paradeShowRules.mjs';
import { applyPercentTerms } from '../services/competitionScoring.mjs';
import { tackCatalogItems } from '../../economy/index.mjs';

describe('Parade temperament row (Q-DESK-463, P-3)', () => {
  it.each([
    ['Calm', 20],
    ['Steady', 20],
    ['Bold', 20],
    ['Spirited', 20],
    ['Willing', 20],
    ['Driven', 20],
    ['Independent', 10],
    ['Lazy', 10],
    ['Nervous', 0],
    ['Reactive', 0],
    ['Stubborn', 0],
    ['Aggressive', 0],
  ])('%s scores %i', (temperament, points) => {
    expect(paradeTemperamentPoints(temperament)).toBe(points);
  });

  it('a value outside the 12 is null, never an invented score', () => {
    expect(paradeTemperamentPoints('Playful')).toBeNull();
    expect(paradeTemperamentPoints(null)).toBeNull();
  });
});

describe('Presentation halves (Q-DESK-549, P-27a, P-27b)', () => {
  it('grooming is 50/7 a groomed date, 0 to 50', () => {
    expect(paradeGroomingPoints(0)).toBe(0);
    expect(paradeGroomingPoints(6)).toBeCloseTo(42.857143, 6);
    expect(paradeGroomingPoints(7)).toBe(50);
    expect(paradeGroomingPoints(9)).toBe(50);
  });

  it('the rider is 10 a star; no rider is 0 (P-27e)', () => {
    expect(paradeRiderPoints(0)).toBe(0);
    expect(paradeRiderPoints(1)).toBe(10);
    expect(paradeRiderPoints(3)).toBe(30);
    expect(paradeRiderPoints(5)).toBe(50);
  });
});

describe('decorations (P-14..P-14e, P-14a launch gate)', () => {
  // Old contract (Equoria-dqnz1): every decoration comingSoon, so the real
  // catalogue kept the gate shut. New (Equoria-6y89o, Q-DESK-486/519): the five
  // store decorations are on sale, so the real catalogue opens it.
  it('the gate is open with the real catalogue: the five store decorations are on sale', () => {
    expect(paradeDecorationsScoringOpen()).toBe(true);
  });

  it('the gate is shut while fewer than four ordinary decorations are on sale', () => {
    const allComingSoon = tackCatalogItems('decorative').map(item => ({ ...item, comingSoon: true }));
    expect(paradeDecorationsScoringOpen(allComingSoon)).toBe(false);
  });

  it('opens with four ordinary decorations on sale; a monthly-theme item does not count', () => {
    const onSale = tackCatalogItems('decorative').map(item => ({ ...item, comingSoon: false }));
    expect(paradeDecorationsScoringOpen(onSale)).toBe(true);
    const threeAndTheme = onSale.filter(
      item => item.monthlyThemeItem || ['show-ribbon', 'braided-mane-wrap', 'parade-blanket'].includes(item.id),
    );
    expect(paradeDecorationsScoringOpen(threeAndTheme)).toBe(false);
  });

  it('scores nothing behind the gate but records what is worn', () => {
    expect(paradeDecorationPoints({ decorations: ['show-ribbon'] }, { gateOpen: false })).toEqual({
      gateOpen: false,
      worn: ['show-ribbon'],
      points: 0,
    });
  });

  it('with the gate open: 2.5 each, first four different catalogue decorations only', () => {
    const tack = {
      decorations: [
        'show-ribbon',
        'show-ribbon',
        'notADecoration',
        'floral-browband',
        'parade-blanket',
        'braided-mane-wrap',
        'glitter-spray',
      ],
    };
    expect(paradeDecorationPoints(tack, { gateOpen: true })).toEqual({
      gateOpen: true,
      worn: ['show-ribbon', 'floral-browband', 'parade-blanket', 'braided-mane-wrap'],
      points: 10,
    });
    expect(paradeDecorationPoints(null, { gateOpen: true }).points).toBe(0);
    expect(paradeDecorationPoints({ saddle: 'dressage-saddle' }, { gateOpen: true }).points).toBe(0);
  });
});

describe('the Parade base and final score (section 3.1)', () => {
  it('worked example 3.6: base 88.1929, x1.09, final 96', () => {
    const base = paradeBaseScore({
      presentation: paradeGroomingPoints(6) + paradeRiderPoints(3),
      movement: 69.5,
      temperamentPoints: paradeTemperamentPoints('Calm'),
      conformation: 72,
      decorationPoints: 2.5 + 2.5 + 3.5 + 2.5,
    });
    expect(base).toBeCloseTo(88.192857, 5);
    expect(applyPercentTerms(base, [3, 6])).toBe(96);
  });

  it('worked example 3.7: A 93, B 94, C 100', () => {
    const score = ({ days, stars, movement, conformation, decorations, percents }) =>
      applyPercentTerms(
        paradeBaseScore({
          presentation: paradeGroomingPoints(days) + paradeRiderPoints(stars),
          movement,
          temperamentPoints: 20,
          conformation,
          decorationPoints: decorations,
        }),
        percents,
      );
    expect(score({ days: 7, stars: 2, movement: 72, conformation: 70, decorations: 10, percents: [0, 7] })).toBe(93);
    expect(score({ days: 4, stars: 3, movement: 75, conformation: 74, decorations: 15.5, percents: [3, 3] })).toBe(94);
    expect(score({ days: 7, stars: 5, movement: 80, conformation: 80, decorations: 0, percents: [5, 4] })).toBe(100);
  });
});
