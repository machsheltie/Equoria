import { describe, it, expect } from '@jest/globals';
import {
  baselineWeeklyTaskKinds,
  extraWeeklyTaskKinds,
  weeklyBaselineRule,
  weeklyTaskCatalog,
  weeklyTaskKinds,
  weeklyTaskLabel,
} from '../rules/weeklyTaskCatalog.mjs';
import { suggestWeeklyTasks, validateWeeklyTaskList } from '../rules/weeklyTaskSuggestion.mjs';
import { weeklyTaskWeekKeysForMonth } from '../rules/weeklyTaskWeek.mjs';

function everyWeekKey(fromYear, toYear) {
  const keys = [];
  for (let year = fromYear; year <= toYear; year += 1) {
    for (let month = 1; month <= 12; month += 1) {
      keys.push(...weeklyTaskWeekKeysForMonth(`${year}-${String(month).padStart(2, '0')}`));
    }
  }
  return keys;
}

const weeks = everyWeekKey(2026, 2035);

describe('weekly task catalog (owner rulings 2026-12-11, Q-DESK-575 and 576)', () => {
  it('allows exactly the eight ruled actions', () => {
    expect([...weeklyTaskKinds].sort()).toEqual(
      [
        'breedMare',
        'colorGeneticsTest',
        'enterShows',
        'groomDays',
        'hostShow',
        'shoeHorse',
        'topThreeFinish',
        'trainHorse',
      ].sort(),
    );
  });

  it('uses the ruled small sizes', () => {
    expect(weeklyTaskCatalog.groomDays.defaultTarget).toBe(5);
    expect(weeklyTaskCatalog.trainHorse.defaultTarget).toBe(1);
    expect(weeklyTaskCatalog.enterShows.defaultTarget).toBe(3);
    expect(weeklyTaskCatalog.shoeHorse.defaultTarget).toBe(1);
  });

  it('words the ruled tasks the way the owner did', () => {
    expect(weeklyTaskLabel('groomDays', 5)).toBe('Groom your horses on 5 different days');
    expect(weeklyTaskLabel('trainHorse', 1)).toBe('Train a horse this week');
    expect(weeklyTaskLabel('enterShows', 3)).toBe('Enter 3 shows');
    expect(weeklyTaskLabel('shoeHorse', 1)).toBe('Have a horse shod');
    expect(weeklyTaskLabel('topThreeFinish', 1)).toBe('Finish in the top three at a show');
  });

  it('never shows a stored kind name to a player, at any size', () => {
    for (const kind of weeklyTaskKinds) {
      for (let target = 1; target <= weeklyTaskCatalog[kind].maxTarget; target += 1) {
        const label = weeklyTaskLabel(kind, target);
        expect(label).not.toContain(kind);
        expect(label).toMatch(/^[A-Z]/);
        expect(label).not.toMatch(/\b1 \w+s\b/); // never "1 horses"
      }
    }
  });

  it('refuses an unknown kind or a bad size', () => {
    expect(() => weeklyTaskLabel('buyHorse', 1)).toThrow(RangeError);
    expect(() => weeklyTaskLabel('groomDays', 0)).toThrow(RangeError);
  });
});

describe('suggestWeeklyTasks', () => {
  it('suggests five tasks and unlocks the reward at four', () => {
    const suggestion = suggestWeeklyTasks('2026-12-07');
    expect(suggestion.tasks).toHaveLength(5);
    expect(suggestion.unlockCount).toBe(4);
    expect(suggestion.baselineRule).toBe(weeklyBaselineRule);
    expect(suggestion.themeMonthKey).toBe('2026-12');
    expect(suggestion.tasks.map(task => task.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it('is the same list every time for the same week (every player gets the same tasks)', () => {
    for (const weekKey of weeks.slice(0, 60)) {
      expect(suggestWeeklyTasks(weekKey)).toEqual(suggestWeeklyTasks(weekKey));
    }
  });

  it('always carries the four baseline tasks at their small sizes plus one extra', () => {
    for (const weekKey of weeks) {
      const { tasks } = suggestWeeklyTasks(weekKey);
      expect(tasks.slice(0, 4).map(task => task.kind)).toEqual(baselineWeeklyTaskKinds);
      expect(tasks.slice(0, 4).map(task => task.target)).toEqual([5, 1, 3, 1]);
      expect(extraWeeklyTaskKinds).toContain(tasks[4].kind);
      expect(tasks[4].taskClass).toBe('extra');
    }
  });

  it('passes its own validation for ten years of weeks (a baseline stable can always do 4 of the 5)', () => {
    for (const weekKey of weeks) {
      const suggestion = suggestWeeklyTasks(weekKey);
      const result = validateWeeklyTaskList(suggestion);
      expect({ weekKey, problems: result.problems }).toEqual({ weekKey, problems: [] });
      expect(result.baselineControllableCount).toBeGreaterThanOrEqual(4);
    }
  });

  it('changes the extra task from one week to the next and visits every extra in turn', () => {
    const extras = weeks.map(weekKey => suggestWeeklyTasks(weekKey).tasks[4].kind);
    for (let index = 1; index < extras.length; index += 1) {
      expect(extras[index]).not.toBe(extras[index - 1]);
    }
    for (let index = 0; index + extraWeeklyTaskKinds.length <= 40; index += 1) {
      expect(new Set(extras.slice(index, index + extraWeeklyTaskKinds.length)).size).toBe(extraWeeklyTaskKinds.length);
    }
  });

  it('writes authored labels with no stored names and no leftover numbers', () => {
    for (const weekKey of weeks.slice(0, 80)) {
      for (const task of suggestWeeklyTasks(weekKey).tasks) {
        expect(task.label).toBe(weeklyTaskLabel(task.kind, task.target));
        expect(task.label).not.toContain(task.kind);
      }
    }
  });

  it('keeps the theme of the month the week started in', () => {
    expect(suggestWeeklyTasks('2026-12-28').themeMonthKey).toBe('2026-12');
    expect(suggestWeeklyTasks('2027-01-04').themeMonthKey).toBe('2027-01');
  });

  it('refuses a week key that is not a Monday', () => {
    expect(() => suggestWeeklyTasks('2026-12-08')).toThrow(RangeError);
    expect(() => suggestWeeklyTasks('soon')).toThrow(RangeError);
  });
});

describe('validateWeeklyTaskList (what Stacey may change)', () => {
  const valid = () => suggestWeeklyTasks('2026-12-07');

  it('accepts her swapping the extra task for another extra', () => {
    const list = valid();
    list.tasks[4] = { kind: 'hostShow', target: 1 };
    expect(validateWeeklyTaskList(list).ok).toBe(true);
  });

  it('accepts a smaller or larger size inside the catalog bounds', () => {
    const list = valid();
    list.tasks[0] = { kind: 'groomDays', target: 4 };
    expect(validateWeeklyTaskList(list).ok).toBe(true);
  });

  it('refuses a week where the baseline stable could not finish four tasks', () => {
    const list = valid();
    list.tasks[3] = { kind: 'breedMare', target: 1 }; // three baseline tasks and two extras
    const result = validateWeeklyTaskList(list);
    expect(result.ok).toBe(false);
    expect(result.baselineControllableCount).toBe(3);
    expect(result.problems.join(' ')).toMatch(/baseline stable can finish only 3/);
  });

  it('refuses a baseline task made too big for the baseline stable', () => {
    const list = valid();
    list.tasks[0] = { kind: 'groomDays', target: 7 }; // groomed every day: not a small task
    expect(validateWeeklyTaskList(list).ok).toBe(false);
    const training = valid();
    training.tasks[1] = { kind: 'trainHorse', target: 2 }; // a baseline stable has one horse
    expect(validateWeeklyTaskList(training).ok).toBe(false);
  });

  it('refuses the wrong number of tasks or the wrong unlock count', () => {
    const six = valid();
    six.tasks.push({ kind: 'hostShow', target: 1 });
    expect(validateWeeklyTaskList(six).ok).toBe(false);
    const four = valid();
    four.tasks.pop();
    expect(validateWeeklyTaskList(four).ok).toBe(false);
    expect(validateWeeklyTaskList({ ...valid(), unlockCount: 3 }).ok).toBe(false);
    expect(validateWeeklyTaskList({ ...valid(), unlockCount: 5 }).ok).toBe(false);
  });

  it('refuses a repeated kind, an unknown kind, and a size outside its bounds', () => {
    const repeated = valid();
    repeated.tasks[4] = { kind: 'groomDays', target: 2 };
    expect(validateWeeklyTaskList(repeated).problems.join(' ')).toMatch(/used twice/);
    const unknown = valid();
    unknown.tasks[4] = { kind: 'buyHorse', target: 1 };
    expect(validateWeeklyTaskList(unknown).problems.join(' ')).toMatch(/unknown task kind/);
    for (const target of [0, -1, 1.5, 99, '2']) {
      const bad = valid();
      bad.tasks[4] = { kind: 'hostShow', target };
      expect(validateWeeklyTaskList(bad).ok).toBe(false);
    }
  });

  it('refuses a list that is not a list', () => {
    expect(validateWeeklyTaskList({ tasks: null, unlockCount: 4 }).ok).toBe(false);
  });
});
