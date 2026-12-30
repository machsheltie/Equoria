/**
 * Weekly task publishing (Equoria-m1wpx, slice 5): the Head Admin's tools for a month's
 * theme and each week's task list and reward. Owner rulings 2026-12-11: the game suggests
 * a week's five tasks from the allowed actions and Stacey approves or changes them
 * (Q-DESK-572); any four earn the reward (Q-DESK-573); the reward is one piece of the
 * month's theme tack that she chooses for the week (Q-DESK-579); the claim stays open
 * until the end of the following week (Q-DESK-580); a week belongs to the theme of the
 * month its Monday falls in (Q-DESK-574). Only the Head Admin schedules seasonal content
 * (design E-07), so the routes are owner-only and every write is a staff log entry.
 *
 * What the schema allows (no migration in this slice): a theme row is draft or published;
 * a week's set row exists once it is published, so creating a set under a published theme
 * IS publishing that week, and there is no unpublish.
 *
 * Rules, each refused with an authored message and a code (nothing is written):
 *  - weekKey must be a Monday ('YYYY-MM-DD'); monthKey 'YYYY-MM'.
 *  - A theme is published only with a name, at least one item, and every item a tack
 *    piece that scores (the release gate below), before its month has ended.
 *  - A set can only be written for a week that has not started (00:00 Eastern Monday),
 *    under a PUBLISHED theme, with exactly five distinct allowed tasks at ruled sizes that
 *    the baseline stable can finish four of (validateWeeklyTaskList), and a reward that is
 *    one of that theme's items.
 *  - A set is frozen once its week has started (design E-09) or once any player progress,
 *    completion, claim or owed reward exists for it. A theme's name and story can always
 *    be fixed; its items, draft or published, change only before its month starts (and no
 *    theme is created once its month has started), and never drop a piece a week uses.
 *
 * The theme's own save and publish are in themePublishing.mjs; the theme also carries the
 * month's event Parades (themeParadePlan.mjs, Equoria-ni6lx).
 *
 * Release gate (design T-12, Equoria-s6ctz): the reward and every theme item pass the shared
 * theme-item release gate (tackShop/services/themeItemReleaseGate.mjs), because a piece
 * scores exactly like its ordinary twin (Q-DESK-579). Parade decorations wait for the
 * parade scorer (design T-07). Attire is not tack and is refused.
 *
 * Every write is one Prisma transaction that locks the theme row first (serialising theme
 * edits and set writes), and records the staff log entry in the same transaction.
 */
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  currentWeeklyTaskWeek,
  isWeeklyTaskWeekKey,
  suggestWeeklyTasks,
  validateWeeklyTaskList,
  weeklyBaselineRule,
  weeklyTaskCatalog,
  weeklyTaskLabel,
  weeklyTaskPoolVersion,
  weeklyTaskThemeMonthKey,
  weeklyTaskWeekBounds,
  weeklyTaskWeekKeysForMonth,
  weeklyUnlockCount,
} from '../../../events/index.mjs';
import {
  audit,
  isThemeMonthKey,
  itemName,
  lockTheme,
  mapUnique,
  mapWrite,
  publishThemeTx,
  refuse,
  requireReleasable,
  themeInclude,
} from './themePublishing.mjs';

// The theme's own writes live in themePublishing.mjs; their readers keep these names.
export {
  describeTheme,
  isThemeMonthKey,
  publishTheme,
  refuse,
  releaseGateProblem,
  requireReleasable,
  saveTheme,
  themeInclude,
  WeeklyTaskPublishingError,
  weeklyTaskScheduleCapability,
} from './themePublishing.mjs';

export function describeSet(set) {
  return {
    weekKey: set.weekKey,
    themeMonthKey: set.theme?.monthKey ?? null,
    unlockCount: set.unlockCount,
    reward: { itemId: set.rewardItemId, name: itemName(set.rewardItemId) },
    claimClosesAt: set.claimClosesAt,
    tasks: [...set.tasks]
      .sort((a, b) => a.position - b.position)
      .map(task => ({
        position: task.position,
        kind: task.kind,
        target: task.target,
        taskClass: task.taskClass,
        label: weeklyTaskLabel(task.kind, task.target),
      })),
  };
}

export const setInclude = { tasks: true, theme: { select: { monthKey: true } } };

/** Validate one week's tasks and reward before any transaction; returns what the write needs. */
function prepareWeekSet({ weekKey, rewardItemId, tasks }) {
  const bounds = weeklyTaskWeekBounds(weekKey);
  if (tasks !== undefined && tasks !== null && !Array.isArray(tasks)) {
    throw refuse(400, 'tasks', 'A week’s tasks are a list of five tasks.');
  }
  const list = (tasks ?? suggestWeeklyTasks(weekKey).tasks).map(task => ({
    kind: task?.kind,
    target: task?.target,
  }));
  const verdict = validateWeeklyTaskList({ tasks: list, unlockCount: weeklyUnlockCount });
  if (!verdict.ok) {
    throw refuse(
      422,
      'taskList',
      `This week's tasks are not allowed: ${verdict.problems.join('; ')}.`,
    );
  }
  if (typeof rewardItemId !== 'string' || rewardItemId === '') {
    throw refuse(400, 'rewardItem', 'Choose the theme piece that is this week’s reward.');
  }
  requireReleasable(rewardItemId, 'rewardRefused');
  const { weekKey: followingWeekKey } = currentWeeklyTaskWeek(
    new Date(bounds.endsAt.getTime() + 12 * 3_600_000),
  );
  // The claim stays open until the end of the following week (Q-DESK-580).
  const claimClosesAt = weeklyTaskWeekBounds(followingWeekKey).endsAt;
  return { list, claimClosesAt };
}

/** Write one week's set inside a transaction that holds the theme lock; the theme is published. */
async function writeWeekSetTx(tx, { actor, weekKey, theme, rewardItemId, list, claimClosesAt }) {
  if (!theme.items.some(item => item.itemId === rewardItemId)) {
    throw refuse(422, 'rewardNotInTheme', 'The reward must be one of the theme’s pieces.');
  }

  const existing = await tx.weeklyTaskSet.findUnique({
    where: { weekKey },
    include: setInclude,
  });
  let before = null;
  let setId;
  if (existing) {
    await tx.$queryRaw`SELECT "id" FROM "WeeklyTaskSet" WHERE "id" = ${existing.id} FOR UPDATE`;
    const [progress, completions, claims, owed] = await Promise.all([
      tx.weeklyTaskProgress.count({ where: { task: { setId: existing.id } } }),
      tx.weeklyTaskCompletion.count({ where: { setId: existing.id } }),
      tx.weeklyRewardClaim.count({ where: { setId: existing.id } }),
      tx.weeklyRewardOwed.count({ where: { setId: existing.id } }),
    ]);
    if (progress + completions + claims + owed > 0) {
      throw refuse(
        409,
        'weekInUse',
        'Players already have progress or rewards for this week, so it is fixed.',
      );
    }
    before = describeSet(existing);
    await tx.weeklyTask.deleteMany({ where: { setId: existing.id } });
    await tx.weeklyTaskSet.update({
      where: { id: existing.id },
      data: {
        themeId: theme.id,
        unlockCount: weeklyUnlockCount,
        baselineRule: weeklyBaselineRule,
        rewardItemId,
        claimClosesAt,
        poolVersion: weeklyTaskPoolVersion,
      },
    });
    setId = existing.id;
  } else {
    setId = (
      await tx.weeklyTaskSet.create({
        data: {
          weekKey,
          themeId: theme.id,
          unlockCount: weeklyUnlockCount,
          baselineRule: weeklyBaselineRule,
          rewardItemId,
          claimClosesAt,
          poolVersion: weeklyTaskPoolVersion,
        },
        select: { id: true },
      })
    ).id;
  }
  await tx.weeklyTask.createMany({
    data: list.map((task, index) => ({
      setId,
      position: index + 1,
      kind: task.kind,
      target: task.target,
      taskClass: weeklyTaskCatalog[task.kind].taskClass,
    })),
  });
  const saved = await tx.weeklyTaskSet.findUnique({
    where: { id: setId },
    include: setInclude,
  });
  const after = describeSet(saved);
  await audit(tx, actor, { targetType: 'weeklyTaskSet', targetId: weekKey, before, after });
  return after;
}

/**
 * Create or replace one week's task set. Omitted `tasks` take the game's suggestion for
 * the week. Creating the set under a published theme publishes the week to players.
 * @param {{ actor: {id: string, role: string}, weekKey: string, rewardItemId: string, tasks?: Array<{kind: string, target: number}>, now?: Date }} input
 */
export async function saveWeekSet({ actor, weekKey, rewardItemId, tasks, now }) {
  if (!isWeeklyTaskWeekKey(weekKey)) {
    throw refuse(400, 'weekKey', 'A week is named by its Monday, written YYYY-MM-DD.');
  }
  const bounds = weeklyTaskWeekBounds(weekKey);
  const weekStarted = () => (now ?? new Date()).getTime() >= bounds.startsAt.getTime();
  const refuseStarted = () =>
    refuse(409, 'weekStarted', 'That week has started, so its tasks and reward are fixed.');
  if (weekStarted()) {
    throw refuseStarted();
  }
  const { list, claimClosesAt } = prepareWeekSet({ weekKey, rewardItemId, tasks });
  const monthKey = weeklyTaskThemeMonthKey(weekKey);

  try {
    return await mapWrite(
      prisma.$transaction(async tx => {
        await lockTheme(tx, monthKey);
        // Judged again under the lock: a replace queued across Monday 00:00 Eastern must
        // refuse here, before it deletes tasks the recorder may already be writing to.
        if (weekStarted()) {
          throw refuseStarted();
        }
        const theme = await tx.seasonalTheme.findUnique({
          where: { monthKey },
          include: themeInclude,
        });
        if (!theme) {
          throw refuse(404, 'noTheme', `There is no theme for ${monthKey}; publish it first.`);
        }
        if (theme.status !== 'published') {
          throw refuse(409, 'themeNotPublished', `The ${monthKey} theme is not published yet.`);
        }
        return writeWeekSetTx(tx, { actor, weekKey, theme, rewardItemId, list, claimClosesAt });
      }),
    );
  } catch (error) {
    throw mapUnique(error, 'weekExists', 'That week was just saved by another request.');
  }
}

/**
 * Publish a draft theme and create every week's set in ONE transaction (design K-08, E-14):
 * the theme and all its weeks are judged together under the theme lock, so a refusal on any
 * piece, reward or week leaves the theme a draft and writes no set. A week that has already
 * started is never created (design I3): it is left out and named in `omittedWeeks`. Every
 * other week of the month must be given, with its reward and (optionally) its tasks.
 * @param {{ actor: {id: string, role: string}, monthKey: string, weeks: Array<{weekKey: string, rewardItemId: string, tasks?: Array<{kind: string, target: number}>}>, now?: Date }} input
 */
export async function publishThemeWithWeeks({ actor, monthKey, weeks, now: givenNow }) {
  if (!isThemeMonthKey(monthKey)) {
    throw refuse(400, 'monthKey', 'A theme month is written YYYY-MM.');
  }
  const monthWeekKeys = weeklyTaskWeekKeysForMonth(monthKey);
  if (
    !Array.isArray(weeks) ||
    weeks.some(week => !week || typeof week !== 'object' || !isWeeklyTaskWeekKey(week.weekKey)) ||
    new Set(weeks.map(week => week.weekKey)).size !== weeks.length ||
    weeks.some(week => !monthWeekKeys.includes(week.weekKey))
  ) {
    throw refuse(
      400,
      'weeks',
      `Weeks are a list of distinct Mondays that start in ${monthKey}, each with its reward.`,
    );
  }
  // Everything that needs no database is judged before the transaction opens.
  const prepared = new Map(weeks.map(week => [week.weekKey, { week, ...prepareWeekSet(week) }]));

  try {
    return await mapWrite(
      prisma.$transaction(async tx => {
        await lockTheme(tx, monthKey);
        const now = givenNow ?? new Date();
        const { updated, after: themeAfter } = await publishThemeTx(tx, { actor, monthKey, now });
        const omittedWeeks = [];
        const written = [];
        for (const weekKey of monthWeekKeys) {
          if (now.getTime() >= weeklyTaskWeekBounds(weekKey).startsAt.getTime()) {
            omittedWeeks.push(weekKey);
            continue;
          }
          const entry = prepared.get(weekKey);
          if (!entry) {
            throw refuse(
              422,
              'weekMissing',
              `The week of ${weekKey} has no reward yet; give every week before publishing.`,
            );
          }
          written.push(
            await writeWeekSetTx(tx, {
              actor,
              weekKey,
              theme: updated,
              rewardItemId: entry.week.rewardItemId,
              list: entry.list,
              claimClosesAt: entry.claimClosesAt,
            }),
          );
        }
        return { ...themeAfter, weeks: written, omittedWeeks };
      }),
    );
  } catch (error) {
    throw mapUnique(error, 'weekExists', 'A week was just saved by another request.');
  }
}
