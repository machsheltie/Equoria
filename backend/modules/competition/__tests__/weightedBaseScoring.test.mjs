/**
 * weightedBaseScoring.test.mjs (Equoria-576c0 B4a)
 *
 * Owner ruling R8 + BIBLE 13:45-73: a ridden show's base is the discipline's
 * stats weighted 50% primary / 30% secondary / 20% tertiary (the table in
 * rules/disciplineRules.mjs). Before B4a the nightly scorer used a flat
 * average of speed, stamina, agility, precision and boldness for every
 * discipline.
 *
 * Owner rulings C1/C2 (2026-10-16, Equoria-576c0 B5): luck is never zero, so scores go through
 * scoreShowEntries with the lowest roll, rng() = 0 => luck +1%, and equal
 * round(base x 1.01). The exact-tenths base itself is checked through
 * weightedDisciplineBase. (Old contract: rng() = 0.5 gave luck 0, so the
 * score was the rounded base.) No rider is
 * assigned. The score is rounded once, at the end: x.4 or less down, x.5 or
 * more up (owner).
 *
 * Pure function over real horse-shaped rows; no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries, weightedDisciplineBase } from '../services/competitionScoring.mjs';
import { disciplineStats } from '../rules/disciplineRules.mjs';
import { neutralTemperament } from '../../../__tests__/helpers/neutralTemperament.mjs';

const luck1 = () => 0;
const STATS = [
  'speed',
  'stamina',
  'agility',
  'balance',
  'precision',
  'intelligence',
  'strength',
  'flexibility',
  'obedience',
  'focus',
];
// Owner ruling 2026-10-23 (decision C, Equoria-k1p62): health is a percent term in
// every score. Good health (fed today, Good vet finding) is 0%, so this test still
// isolates its own factor. Old fixture: no health fields (then: no health term).
const horse = (overrides = {}) => ({
  name: 'TestFixture-b4a',
  ...careForHealth('Good'),
  lastFedDate: new Date(),
  ...Object.fromEntries(STATS.map(s => [s, 50])),
  ...overrides,
});

function scoreOf(discipline, h) {
  const [{ score }] = scoreShowEntries({
    show: { discipline },
    // Every horse has a temperament (Equoria-576c0.5); a 0% one isolates the term under test.
    entries: [{ horseId: 1, horse: { temperament: neutralTemperament(discipline), ...h } }],
    assignmentByHorseId: new Map(),
    rng: luck1,
  });
  return score;
}

describe('nightly scorer base: 50/30/20 of the discipline stats (B4a)', () => {
  it('Dressage weighs precision 50%, flexibility 30%, obedience 20% (Equoria-10u77.3; old contract: focus 30%)', () => {
    // 0.5*90 + 0.3*80 + 0.2*70 = 45 + 24 + 14 = 83; x 1.01 = 83.83
    const h = horse({
      precision: 90,
      flexibility: 80,
      obedience: 70,
      speed: 20,
      stamina: 20,
      agility: 20,
      strength: 20,
    });
    expect(scoreOf('Dressage', h)).toBe(84);
  });

  it('Racing weighs speed, stamina and strength (Equoria-10u77.3; old contract, C6: focus)', () => {
    // 0.5*95 + 0.3*85 + 0.2*40 = 47.5 + 25.5 + 8 = 81; x 1.01 = 81.81
    const h = horse({ speed: 95, stamina: 85, strength: 40, agility: 60, precision: 30, focus: 60 });
    expect(scoreOf('Racing', h)).toBe(82);
  });

  it('the same horse scores differently by discipline', () => {
    const h = horse({
      focus: 88,
      obedience: 77,
      intelligence: 66,
      speed: 10,
      stamina: 10,
      agility: 10,
      precision: 10,
      strength: 10,
    });
    // Western Pleasure (focus, obedience, precision; old contract: focus, obedience, intelligence):
    // 0.5*88 + 0.3*77 + 0.2*10 = 44 + 23.1 + 2 = 69.1; x 1.01 = 69.79 -> 70
    expect(scoreOf('Western Pleasure', h)).toBe(70);
    // Show Jumping (strength, balance, intelligence; old contract: balance, agility, boldness):
    // 0.5*10 + 0.3*50 + 0.2*66 = 5 + 15 + 13.2 = 33.2; x 1.01 = 33.53 -> 34
    expect(scoreOf('Show Jumping', h)).toBe(34);
  });

  // Old contract: these two asserted the rounded score at luck 0. The base is
  // not rounded; the final score's rounding is pinned in summedPercentCombiner.
  it('the base is exact tenths: 72.5 stays 72.5 (no floating-point x.4999)', () => {
    // 0.5*75 + 0.3*70 + 0.2*70 = 72.5
    expect(weightedDisciplineBase(horse({ precision: 75, flexibility: 70, obedience: 70 }), 'Dressage')).toBe(72.5);
  });

  it('the base is exact tenths: 72.4 stays 72.4', () => {
    // 0.5*74 + 0.3*72 + 0.2*69 = 37 + 21.6 + 13.8 = 72.4
    expect(weightedDisciplineBase(horse({ precision: 74, flexibility: 72, obedience: 69 }), 'Dressage')).toBe(72.4);
  });

  it('every one of the 24 disciplines scores its own weighted triple', () => {
    for (const [discipline, [p, s, t]] of Object.entries(disciplineStats)) {
      const h = horse({ [p]: 100, [s]: 60, [t]: 20 });
      // 50 + 18 + 4 = 72 whatever the other stats are (they are all 50); x 1.01 = 72.72.
      expect([discipline, scoreOf(discipline, h)]).toEqual([discipline, 73]);
    }
  });

  // Old contract (Equoria-576c0 B4a): a discipline outside the 24 kept a flat five-stat average
  // (speed, stamina, agility, precision, boldness) so the show still settled. New ruling
  // (Equoria-10u77.3, CHAT-1208-TEN-STAT): the five-stat fallback is gone; the scorer rejects it.
  it('a discipline outside the 24 is rejected, never scored on a five-stat average', () => {
    for (const name of ['Obedience Training', 'Trail', 'racing', '', null, undefined]) {
      expect(() => scoreOf(name, horse())).toThrow(/unknown competition discipline/);
    }
  });

  it('rejects an unknown discipline even when no horse is entered', () => {
    expect(() =>
      scoreShowEntries({ show: { discipline: 'Obedience Training' }, entries: [], assignmentByHorseId: new Map() }),
    ).toThrow(/unknown competition discipline/);
  });

  it('every one of the 24 disciplines scores its approved 50/30/20 row from a horse with all ten stats distinct', () => {
    const distinct = Object.fromEntries(STATS.map((stat, i) => [stat, 10 + i * 7]));
    // The approved table typed out here, not read from the module under test (Equoria-10u77.3).
    const approved = {
      'Barrel Racing': ['speed', 'agility', 'flexibility'],
      'Combined Driving': ['obedience', 'strength', 'stamina'],
      'Cross Country': ['stamina', 'strength', 'intelligence'],
      Cutting: ['intelligence', 'focus', 'agility'],
      Dressage: ['precision', 'flexibility', 'obedience'],
      Endurance: ['stamina', 'intelligence', 'focus'],
      Eventing: ['focus', 'stamina', 'intelligence'],
      'Fine Harness': ['flexibility', 'precision', 'obedience'],
      Gaited: ['flexibility', 'balance', 'obedience'],
      Gymkhana: ['agility', 'speed', 'focus'],
      'Harness Racing': ['speed', 'stamina', 'precision'],
      Hunter: ['balance', 'precision', 'focus'],
      'Pleasure Driving': ['obedience', 'focus', 'balance'],
      Polo: ['agility', 'intelligence', 'speed'],
      Racing: ['speed', 'stamina', 'strength'],
      Reining: ['agility', 'flexibility', 'precision'],
      Rodeo: ['strength', 'agility', 'stamina'],
      Roping: ['precision', 'focus', 'strength'],
      Saddleseat: ['flexibility', 'balance', 'strength'],
      'Show Jumping': ['strength', 'balance', 'intelligence'],
      Steeplechase: ['stamina', 'speed', 'balance'],
      'Team Penning': ['intelligence', 'agility', 'speed'],
      Vaulting: ['balance', 'obedience', 'flexibility'],
      'Western Pleasure': ['focus', 'obedience', 'precision'],
    };
    expect(Object.keys(approved)).toHaveLength(24);
    for (const [discipline, [p, s, t]] of Object.entries(approved)) {
      const expected = (5 * distinct[p] + 3 * distinct[s] + 2 * distinct[t]) / 10;
      expect([discipline, weightedDisciplineBase(horse(distinct), discipline)]).toEqual([discipline, expected]);
    }
  });

  it('Rodeo reads Strength: 50 vs 60 Strength gives base 43 vs 48', () => {
    // Release check (handoff 2026-12-08): Rodeo, Strength 50 vs 60, Agility 40, Stamina 30 -> base 43 vs 48.
    const rodeo = strength => horse({ strength, agility: 40, stamina: 30 });
    expect(weightedDisciplineBase(rodeo(50), 'Rodeo')).toBe(43);
    expect(weightedDisciplineBase(rodeo(60), 'Rodeo')).toBe(48);
  });
});
