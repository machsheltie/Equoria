/**
 * The weekly task suggestion and list validation (Equoria-m1wpx).
 *
 * Owner rulings 2026-12-11: every player gets the same five tasks (Q-DESK-571);
 * the game suggests each week's list from the allowed actions and Stacey approves
 * or changes it (Q-DESK-572); any four of the five earn the reward (Q-DESK-573);
 * a baseline stable (one horse aged 3 to 20 with a groom, a rider and a trainer,
 * and enough coins) can always do four of the five (Q-DESK-578).
 *
 * The suggestion is a pure function of the week: four baseline tasks, one per
 * ruled area (care, training, competition, upkeep) at their small ruled sizes,
 * plus one extra task chosen by rotating through the extra kinds week by week, so
 * the same week always suggests the same list and neighbouring weeks differ.
 * Whatever Stacey approves is stored with the week; nothing here changes a stored
 * week. `validateWeeklyTaskList` is the guard both the suggestion and her edits
 * must pass.
 */
import {
  baselineWeeklyTaskKinds,
  extraWeeklyTaskKinds,
  isBaselineControllable,
  isWeeklyTaskKind,
  weeklyBaselineRule,
  weeklyTaskCatalog,
  weeklyTaskCount,
  weeklyTaskLabel,
  weeklyUnlockCount,
} from './weeklyTaskCatalog.mjs';
import { weeklyTaskThemeMonthKey, weeklyTaskWeekOrdinal } from './weeklyTaskWeek.mjs';

function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

/**
 * Check a week's list against the rulings.
 * @param {{tasks: Array<{kind: string, target: number}>, unlockCount: number}} list
 * @returns {{ok: boolean, problems: string[], baselineControllableCount: number}}
 */
export function validateWeeklyTaskList({ tasks, unlockCount }) {
  const problems = [];
  if (!Array.isArray(tasks)) {
    return { ok: false, problems: ['tasks must be a list'], baselineControllableCount: 0 };
  }
  if (tasks.length !== weeklyTaskCount) {
    problems.push(`a week has exactly ${weeklyTaskCount} tasks`);
  }
  if (unlockCount !== weeklyUnlockCount) {
    problems.push(`any ${weeklyUnlockCount} tasks earn the reward`);
  }
  const seenKinds = new Set();
  let baselineControllableCount = 0;
  for (const task of tasks) {
    if (!task || !isWeeklyTaskKind(task.kind)) {
      problems.push(`unknown task kind: ${String(task?.kind)}`);
      continue;
    }
    if (seenKinds.has(task.kind)) {
      problems.push(`task kind used twice: ${task.kind}`);
    }
    seenKinds.add(task.kind);
    const { maxTarget } = weeklyTaskCatalog[task.kind];
    if (!Number.isInteger(task.target) || task.target < 1 || task.target > maxTarget) {
      problems.push(`${task.kind} target must be a whole number from 1 to ${maxTarget}`);
      continue;
    }
    if (isBaselineControllable(task.kind, task.target)) {
      baselineControllableCount += 1;
    }
  }
  if (Number.isInteger(unlockCount) && baselineControllableCount < unlockCount) {
    problems.push(
      `the baseline stable can finish only ${baselineControllableCount} of these tasks, fewer than the ${unlockCount} that earn the reward`,
    );
  }
  return { ok: problems.length === 0, problems, baselineControllableCount };
}

/**
 * The game's suggested list for a week. Deterministic from the week key.
 * @param {string} weekKey - the Eastern date of the week's Monday
 * @returns {{
 *   weekKey: string,
 *   themeMonthKey: string,
 *   unlockCount: number,
 *   baselineRule: string,
 *   tasks: Array<{position: number, kind: string, target: number, taskClass: string, label: string}>
 * }}
 */
export function suggestWeeklyTasks(weekKey) {
  const themeMonthKey = weeklyTaskThemeMonthKey(weekKey); // also rejects a bad week key
  const extraKind =
    extraWeeklyTaskKinds[modulo(weeklyTaskWeekOrdinal(weekKey), extraWeeklyTaskKinds.length)];
  const kinds = [...baselineWeeklyTaskKinds, extraKind];
  const tasks = kinds.map((kind, index) => {
    const { defaultTarget, taskClass } = weeklyTaskCatalog[kind];
    return {
      position: index + 1,
      kind,
      target: defaultTarget,
      taskClass,
      label: weeklyTaskLabel(kind, defaultTarget),
    };
  });
  return {
    weekKey,
    themeMonthKey,
    unlockCount: weeklyUnlockCount,
    baselineRule: weeklyBaselineRule,
    tasks,
  };
}
