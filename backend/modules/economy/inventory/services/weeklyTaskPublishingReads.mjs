/**
 * Read side of weekly task publishing for the Head Admin (Equoria-m1wpx): one theme with its
 * weeks, one week with the game's suggestion, and the options the admin screen may offer.
 * Split from weeklyTaskPublishing.mjs (file-size threshold); the writes live there.
 */
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  isWeeklyTaskWeekKey,
  suggestWeeklyTasks,
  weeklyTaskCatalog,
  weeklyTaskKinds,
  weeklyTaskLabel,
  weeklyTaskWeekBounds,
  weeklyTaskWeekKeysForMonth,
} from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import { isThemeItemReleasable } from '../../tackShop/services/themeItemReleaseGate.mjs';
import {
  describeSet,
  describeTheme,
  isThemeMonthKey,
  refuse,
  setInclude,
  themeInclude,
} from './weeklyTaskPublishing.mjs';
import { announcedCraftIds } from './themeCraftPlan.mjs';

/** One theme with the state of each week that starts in its month. */
export async function readTheme(monthKey) {
  if (!isThemeMonthKey(monthKey)) {
    throw refuse(400, 'monthKey', 'A theme month is written YYYY-MM.');
  }
  const theme = await prisma.seasonalTheme.findUnique({
    where: { monthKey },
    include: themeInclude,
  });
  if (!theme) {
    throw refuse(404, 'noTheme', 'There is no theme for that month.');
  }
  const sets = await prisma.weeklyTaskSet.findMany({
    where: { themeId: theme.id },
    include: setInclude,
  });
  const byWeek = new Map(sets.map(set => [set.weekKey, set]));
  const described = describeTheme(theme);
  // Read for the screen only: the staff log stores the theme as described, without this mark.
  const announced = await announcedCraftIds(prisma, theme.crafts);
  return {
    ...described,
    crafts: described.crafts.map(craft => ({ ...craft, announced: announced.has(craft.id) })),
    weeks: weeklyTaskWeekKeysForMonth(monthKey).map(weekKey => ({
      weekKey,
      set: byWeek.has(weekKey) ? describeSet(byWeek.get(weekKey)) : null,
    })),
  };
}

/** One week: its stored set (if any) and the game's suggested list. */
export async function readWeek(weekKey, now = new Date()) {
  if (!isWeeklyTaskWeekKey(weekKey)) {
    throw refuse(400, 'weekKey', 'A week is named by its Monday, written YYYY-MM-DD.');
  }
  const set = await prisma.weeklyTaskSet.findUnique({ where: { weekKey }, include: setInclude });
  const suggestion = suggestWeeklyTasks(weekKey);
  return {
    weekKey,
    themeMonthKey: suggestion.themeMonthKey,
    started: now.getTime() >= weeklyTaskWeekBounds(weekKey).startsAt.getTime(),
    set: set ? describeSet(set) : null,
    suggestion: {
      unlockCount: suggestion.unlockCount,
      tasks: suggestion.tasks.map(({ position, kind, target, taskClass, label }) => ({
        position,
        kind,
        target,
        taskClass,
        label,
      })),
    },
  };
}

/**
 * What the admin screen may choose from: every allowed task kind with its authored wording
 * for each size, and every tack piece that passes the release gate (so the screen never
 * offers a piece the server would refuse).
 */
export function readOptions() {
  return {
    taskKinds: weeklyTaskKinds.map(kind => {
      const entry = weeklyTaskCatalog[kind];
      return {
        kind,
        taskClass: entry.taskClass,
        defaultTarget: entry.defaultTarget,
        maxTarget: entry.maxTarget,
        labels: Array.from({ length: entry.maxTarget }, (_, index) =>
          weeklyTaskLabel(kind, index + 1),
        ),
      };
    }),
    pieces: allTackItems()
      .filter(item => isThemeItemReleasable(item.id))
      .map(item => ({ itemId: item.id, name: item.name, category: item.category })),
  };
}
