/**
 * disciplineRules.test.mjs (Equoria-576c0 B3)
 *
 * Owner ruling R8 (2026-10-15): the competition stat map is the bible's
 * 24-discipline 50/30/20 table (docs/features/13_Competitions_shows_Event_Scoring_DEEP.md,
 * "Discipline stat model"), with Racing's tertiary stat = Focus (ruling C6,
 * 2026-10-16). One module owns it; the post-show stat gain and the competition
 * level/config read from it, and an unknown discipline is an error rather than a
 * silent Racing fallback.
 *
 * Pure tests: no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  disciplineStats,
  competitionDisciplines,
  isKnownDiscipline,
  getDisciplineStats,
} from '../rules/disciplineRules.mjs';
import { calculateStatGains } from '../rules/competitionRewards.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';

// The owner-approved ten-stat table (Equoria-10u77.3, ruling CHAT-1208-TEN-STAT, 2026-12-08),
// transcribed from the bead: [50% primary, 30% secondary, 20% tertiary].
// Old contract (Equoria-576c0 R8, C6): the twelve-stat bible table with Boldness in seven rows.
// New ruling: the 24-discipline ten-stat table; 23 rows changed, Gaited did not.
const BIBLE = {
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

// The ten approved performance stats; Boldness and Endurance are retired as stats.
const tenStats = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];

/** The stat calculateStatGains picks for a 1st place with a forced gain and a given pick. */
function pickedStat(discipline, pick) {
  let call = 0;
  return calculateStatGains('1st', discipline, () => (call++ === 0 ? 0 : pick))?.stat;
}

describe('disciplineStats — the bible table (R8, C6)', () => {
  it('holds exactly the 24 bible disciplines with their primary, secondary and tertiary stats', () => {
    expect(disciplineStats).toEqual(BIBLE);
    expect([...competitionDisciplines].sort()).toEqual(Object.keys(BIBLE).sort());
  });

  it('gives Racing Speed / Stamina / Strength (Equoria-10u77.3; old contract, ruling C6: Focus tertiary)', () => {
    expect(getDisciplineStats('Racing')).toEqual(['speed', 'stamina', 'strength']);
  });

  it('uses only the ten approved stats, three distinct per discipline (no Boldness, no Endurance stat)', () => {
    for (const [discipline, stats] of Object.entries(disciplineStats)) {
      expect(stats).toHaveLength(3);
      expect(new Set(stats).size).toBe(3);
      for (const stat of stats) {
        expect([discipline, tenStats.includes(stat)]).toEqual([discipline, true]);
      }
    }
  });

  it('changes 23 rows and leaves Gaited as it was (Flexibility / Balance / Obedience)', () => {
    expect(getDisciplineStats('Gaited')).toEqual(['flexibility', 'balance', 'obedience']);
    expect(Object.keys(BIBLE)).toHaveLength(24);
  });

  it('uses only stats the Horse model has', () => {
    for (const stats of Object.values(disciplineStats)) {
      for (const stat of stats) {
        expect(horseStatValues).toContain(stat);
      }
    }
  });

  it('treats a name outside the table as unknown and throws instead of falling back to Racing', () => {
    for (const name of ['Obedience Training', 'Trail', 'English Pleasure', 'Driving', 'racing', '']) {
      expect(isKnownDiscipline(name)).toBe(false);
      expect(() => getDisciplineStats(name)).toThrow(/Unknown competition discipline/);
    }
  });
});

describe('the post-show stat gain reads the bible table', () => {
  it('picks only from each discipline’s three bible stats, with equal odds across them', () => {
    for (const [discipline, stats] of Object.entries(BIBLE)) {
      expect([pickedStat(discipline, 0), pickedStat(discipline, 0.34), pickedStat(discipline, 0.67)]).toEqual(stats);
    }
  });

  it('throws for an unknown discipline instead of using the Racing stats', () => {
    expect(() => calculateStatGains('1st', 'Trail', () => 0)).toThrow(/Unknown competition discipline/);
  });
});

describe('the competition discipline config reads the bible table', () => {
  it('reports the bible stats for every competition discipline', () => {
    for (const [discipline, stats] of Object.entries(BIBLE)) {
      expect(getDisciplineConfig(discipline).stats).toEqual(stats);
    }
  });

  it('throws for a name it does not know instead of answering with Racing', () => {
    expect(() => getDisciplineConfig('Unknown-X')).toThrow(/Unknown/);
  });
});
