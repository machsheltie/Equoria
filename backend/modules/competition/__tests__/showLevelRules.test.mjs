/**
 * The pure half of the show level check (Equoria-eb13w): which shows are
 * limited, and that a level is never guessed. A show read without its levels, a
 * stat that was not read or missing conformation scores are errors, not Level 1.
 */

import { describe, it, expect } from '@jest/globals';
import {
  evaluateEntryRules,
  isLevelLimited,
  levelRefusal,
  maxConformationHorseLevel,
  maxRiddenHorseLevel,
} from '../../../utils/competitionEntryRules.mjs';
import { horseLevelForShow, levelForScore, maxHorseLevel } from '../rules/competitionLevels.mjs';

const ridden = (levelMin, levelMax) => ({
  showType: 'ridden',
  discipline: 'Dressage',
  levelMin,
  levelMax,
});

/** A horse row with every field the level reads; Dressage score 150 (Level 4). */
const horseRow = {
  speed: 0,
  stamina: 0,
  agility: 0,
  balance: 0,
  precision: 150,
  intelligence: 0,
  strength: 0,
  flexibility: 150,
  obedience: 150,
  focus: 0,
  disciplineScores: null,
  tack: {},
};

describe('which shows are limited', () => {
  it('knows the highest level of each kind of show', () => {
    expect(maxRiddenHorseLevel).toBe(maxHorseLevel);
    expect(maxConformationHorseLevel).toBe(levelForScore(100));
  });

  it.each([
    [1, 999, false],
    [0, 20, false],
    [1, 19, true],
    [2, 999, true],
    [4, 4, true],
  ])('ridden %i to %i limited: %s', (min, max, limited) => {
    expect(isLevelLimited(ridden(min, max))).toBe(limited);
  });

  it.each([
    [1, 10, false],
    [1, 3, false],
    [1, 2, true],
    [2, 999, true],
  ])('Conformation %i to %i limited: %s', (min, max, limited) => {
    expect(isLevelLimited({ showType: 'conformation', levelMin: min, levelMax: max })).toBe(limited);
  });

  it('never limits a Parade', () => {
    expect(isLevelLimited({ showType: 'parade', levelMin: 4, levelMax: 4 })).toBe(false);
    expect(isLevelLimited({ showType: 'parade' })).toBe(false);
  });

  it.each([[{}], [{ levelMin: 1 }], [{ levelMax: 5 }], [{ levelMin: null, levelMax: null }]])(
    'refuses to treat a show read without its levels as open (%j)',
    levels => {
      const show = { showType: 'ridden', discipline: 'Dressage', ...levels };
      expect(() => isLevelLimited(show)).toThrow(/levelMin and levelMax/);
      expect(() => horseLevelForShow(show, horseRow)).toThrow(/levelMin and levelMax/);
    },
  );
});

describe('the level a show judges', () => {
  it('is not calculated for an open show', () => {
    expect(horseLevelForShow(ridden(1, 999), {})).toBeNull();
    expect(horseLevelForShow({ showType: 'parade', levelMin: 3, levelMax: 3 }, {})).toBeNull();
  });

  it('is the show discipline score level for a limited ridden show', () => {
    expect(horseLevelForShow(ridden(3, 6), horseRow)).toBe(4);
  });

  it.each(['precision', 'flexibility', 'obedience', 'disciplineScores', 'tack'])(
    'throws when %s was not read, instead of counting it as nothing',
    field => {
      const { [field]: _left, ...horse } = horseRow;
      expect(() => horseLevelForShow(ridden(3, 6), horse)).toThrow(field);
    },
  );

  it('throws for a discipline that is not one of the game disciplines', () => {
    expect(() => horseLevelForShow({ ...ridden(3, 6), discipline: 'Underwater Polo' }, horseRow)).toThrow();
  });

  it('throws when a limited Conformation show has no scores to judge', () => {
    const show = { showType: 'conformation', levelMin: 1, levelMax: 1 };
    expect(() => horseLevelForShow(show, { conformationScores: {} })).toThrow(/conformation/i);
    expect(() => horseLevelForShow(show, {})).toThrow(/conformation/i);
  });

  it('throws when a limited show is judged with no level passed', () => {
    expect(() => levelRefusal(ridden(3, 6), undefined)).toThrow(/level/);
    expect(() => levelRefusal(ridden(3, 6), null)).toThrow(/level/);
    expect(levelRefusal(ridden(3, 6), 3)).toBeNull();
    expect(levelRefusal(ridden(3, 6), 7)).toBe('showLevelRequired');
    expect(levelRefusal(ridden(1, 999), null)).toBeNull();
  });

  it('is skipped only when there is no show at all', () => {
    const input = {
      show: { discipline: 'Dressage' },
      horse: { dateOfBirth: null },
      assignment: null,
      userId: 'nobody',
    };
    expect(() => evaluateEntryRules({ ...input, judgeLevel: false })).not.toThrow();
  });
});
