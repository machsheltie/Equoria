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
 * The theme also carries the month's event Parades (themeParadePlan.mjs, Equoria-ni6lx).
 *
 * Release gate (design T-12, Equoria-s6ctz): the reward and every theme item pass the shared
 * theme-item release gate (tackShop/services/themeItemReleaseGate.mjs), because a piece
 * scores exactly like its ordinary twin (Q-DESK-579). Parade decorations wait for the
 * parade scorer (design T-07). Attire is not tack and is refused.
 *
 * Every write is one Prisma transaction that locks the theme row first (serialising theme
 * edits and set writes), and records the staff log entry in the same transaction.
 */
import prisma, { Prisma } from '../../../../../packages/database/prismaClient.mjs';
import { isSavableText } from '../../../../constants/savableText.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { themeNameMaxLength, themeStoryMaxLength } from '../../../../constants/staffTextLimits.mjs';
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
import { recordStaffActionTx } from '../../../staff/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import {
  assertThemeItemReleasable,
  ThemeItemNotReleasableError,
  themeItemReleaseProblem,
} from '../../tackShop/services/themeItemReleaseGate.mjs';
import { describeParades, paradePlanProblem, paradePlanUpdate } from './themeParadePlan.mjs';

export const weeklyTaskScheduleCapability = 'seasonal.schedule';

const monthKeyPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;
const msPerDay = 86_400_000;
const maxThemeItems = 50;

/** A refused write. `status` is the HTTP status, `code` a stable machine code. */
export class WeeklyTaskPublishingError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'WeeklyTaskPublishingError';
    this.status = status;
    this.code = code;
  }
}

export const refuse = (status, code, message) =>
  new WeeklyTaskPublishingError(status, code, message);

export const isThemeMonthKey = value => typeof value === 'string' && monthKeyPattern.test(value);

/** 00:00 Eastern on the 1st of a theme month, and of the month after it. */
function monthBounds(monthKey) {
  const [, year, month] = monthKeyPattern.exec(monthKey);
  const first = Date.UTC(Number(year), Number(month) - 1, 1) / msPerDay;
  const next = Date.UTC(Number(year), Number(month), 1) / msPerDay;
  return { startsAt: startOfGameDayIndex(first), endsAt: startOfGameDayIndex(next) };
}

/** The shared release gate's verdict (Equoria-s6ctz) as a message, or null; kept for readers of the contract. */
export const releaseGateProblem = themeItemReleaseProblem;

/** Run the shared release gate; a refusal becomes a 422 under `code` that names the piece. */
export function requireReleasable(itemId, code) {
  try {
    assertThemeItemReleasable(itemId);
  } catch (error) {
    if (error instanceof ThemeItemNotReleasableError) {
      throw refuse(422, code, error.message);
    }
    throw error;
  }
}

const itemName = itemId => allTackItems().find(item => item.id === itemId)?.name ?? null;

const lockTheme = (tx, monthKey) =>
  tx.$queryRaw`SELECT "id" FROM "SeasonalTheme" WHERE "monthKey" = ${monthKey} FOR UPDATE`;

export function describeTheme(theme) {
  return {
    monthKey: theme.monthKey,
    name: theme.name,
    story: theme.story,
    status: theme.status,
    publishedAt: theme.publishedAt,
    parades: describeParades(theme),
    items: theme.items
      .map(item => ({ itemId: item.itemId, name: itemName(item.itemId) }))
      .sort((a, b) => a.itemId.localeCompare(b.itemId)),
  };
}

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

export const themeInclude = { items: true };
export const setInclude = { tasks: true, theme: { select: { monthKey: true } } };

function validateThemeText({ name, story }) {
  if (typeof name !== 'string' || name.trim() === '' || name.trim().length > themeNameMaxLength) {
    throw refuse(
      400,
      'themeName',
      `A theme needs a name of up to ${themeNameMaxLength} characters.`,
    );
  }
  if (
    story !== undefined &&
    story !== null &&
    (typeof story !== 'string' || story.length > themeStoryMaxLength)
  ) {
    throw refuse(400, 'themeStory', `A theme story is up to ${themeStoryMaxLength} characters.`);
  }
}

function validateThemeItems(itemIds) {
  if (
    !Array.isArray(itemIds) ||
    itemIds.length > maxThemeItems ||
    itemIds.some(id => typeof id !== 'string' || id === '') ||
    new Set(itemIds).size !== itemIds.length
  ) {
    throw refuse(400, 'themeItems', 'Theme pieces are a list of distinct tack piece ids.');
  }
  for (const id of itemIds) {
    requireReleasable(id, 'themeItemRefused');
  }
}

async function audit(tx, actor, { targetType, targetId, before, after }) {
  await recordStaffActionTx(tx, {
    actorId: actor.id,
    actorRole: actor.role,
    capability: weeklyTaskScheduleCapability,
    targetType,
    targetId,
    before,
    after,
  });
}

const mapWrite = promise =>
  withRetryableTxMapping(promise, { message: 'Scheduling is busy right now, please retry.' });

function mapUnique(error, code, message) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return refuse(409, code, message);
  }
  return error;
}

/**
 * Create a month's theme as a draft, or change an existing one.
 * @param {{ actor: {id: string, role: string}, monthKey: string, name: string, story?: string|null, itemIds: string[], parades?: {disciplines: string[], entryFee: number|null}, now?: Date }} input
 */
export async function saveTheme({ actor, monthKey, name, story, itemIds, parades, now }) {
  if (!isThemeMonthKey(monthKey)) {
    throw refuse(400, 'monthKey', 'A theme month is written YYYY-MM.');
  }
  // Text that cannot be stored is judged as no text.
  validateThemeText({
    name: isSavableText(name) ? name : null,
    story: story === undefined || story === null || isSavableText(story) ? story : false,
  });
  validateThemeItems(itemIds);
  const paradeProblem = paradePlanProblem(parades);
  if (paradeProblem) {
    throw refuse(400, 'themeParades', paradeProblem);
  }
  const { startsAt, endsAt } = monthBounds(monthKey);
  // The clock is read again inside the transaction, once the theme lock is held: a save
  // queued behind another across the first of the month is judged on the month it runs in.
  const clock = () => now ?? new Date();
  if (clock().getTime() >= endsAt.getTime()) {
    throw refuse(409, 'monthOver', 'That month is over.');
  }
  const frozenMessage =
    'This month has started, so its pieces can no longer be set or changed. The name and story still can.';

  try {
    return await mapWrite(
      prisma.$transaction(async tx => {
        await lockTheme(tx, monthKey);
        // Pieces are fixed once the month starts, whatever the theme's status: a draft's pieces
        // are what a later publish makes the month's, so they are no more open than a published
        // theme's (design E-09).
        const monthStarted = clock().getTime() >= startsAt.getTime();
        const existing = await tx.seasonalTheme.findUnique({
          where: { monthKey },
          include: themeInclude,
        });
        const before = existing ? describeTheme(existing) : null;
        // Judged under the theme lock, which the opening of the Parades also takes.
        const paradeData = paradePlanUpdate(existing, parades);
        if (!paradeData) {
          throw refuse(
            409,
            'paradesOpened',
            'This month’s Parades have opened, so they can no longer be changed.',
          );
        }
        let themeId;
        if (!existing) {
          if (monthStarted) {
            throw refuse(409, 'themeItemsFrozen', frozenMessage);
          }
          themeId = (
            await tx.seasonalTheme.create({
              data: { monthKey, name: name.trim(), story: story ?? null, ...paradeData },
              select: { id: true },
            })
          ).id;
        } else {
          themeId = existing.id;
          const wanted = new Set(itemIds);
          const current = new Set(existing.items.map(item => item.itemId));
          const itemsChange =
            wanted.size !== current.size || [...wanted].some(id => !current.has(id));
          if (itemsChange && monthStarted) {
            throw refuse(409, 'themeItemsFrozen', frozenMessage);
          }
          if (existing.status === 'published' && itemsChange) {
            const used = await tx.weeklyTaskSet.findMany({
              where: { themeId, rewardItemId: { notIn: [...wanted] } },
              select: { weekKey: true },
            });
            if (used.length > 0) {
              throw refuse(
                409,
                'themeItemInUse',
                `A week (${used[0].weekKey}) rewards a piece that this list drops.`,
              );
            }
          }
          await tx.seasonalTheme.update({
            where: { id: themeId },
            // An omitted story stays as it is; an explicit null clears it.
            data: { name: name.trim(), ...(story === undefined ? {} : { story }), ...paradeData },
          });
          await tx.seasonalThemeItem.deleteMany({ where: { themeId } });
        }
        await tx.seasonalThemeItem.createMany({
          data: itemIds.map(itemId => ({ themeId, itemId })),
        });
        const saved = await tx.seasonalTheme.findUnique({
          where: { id: themeId },
          include: themeInclude,
        });
        const after = describeTheme(saved);
        await audit(tx, actor, { targetType: 'seasonalTheme', targetId: monthKey, before, after });
        return after;
      }),
    );
  } catch (error) {
    throw mapUnique(error, 'themeExists', 'That theme was just saved by another request.');
  }
}

/**
 * Validate and publish a draft theme inside a transaction that already holds the theme
 * lock. Returns the updated theme row (with its pieces) and its described form.
 */
async function publishThemeTx(tx, { actor, monthKey, now }) {
  const theme = await tx.seasonalTheme.findUnique({
    where: { monthKey },
    include: themeInclude,
  });
  if (!theme) {
    throw refuse(404, 'noTheme', 'There is no theme for that month.');
  }
  if (theme.status === 'published') {
    throw refuse(409, 'alreadyPublished', 'That theme is already published.');
  }
  if (now.getTime() >= monthBounds(monthKey).endsAt.getTime()) {
    throw refuse(409, 'monthOver', 'That month is over.');
  }
  if (theme.items.length === 0) {
    throw refuse(
      422,
      'themeNoItems',
      'A theme needs at least one tack piece before it is published.',
    );
  }
  for (const item of theme.items) {
    requireReleasable(item.itemId, 'themeItemRefused');
  }
  const before = describeTheme(theme);
  const updated = await tx.seasonalTheme.update({
    where: { id: theme.id },
    data: { status: 'published', publishedAt: now, publishedById: actor.id },
    include: themeInclude,
  });
  const after = describeTheme(updated);
  await audit(tx, actor, { targetType: 'seasonalTheme', targetId: monthKey, before, after });
  return { updated, after };
}

/** Publish a draft theme: its weeks may then be scheduled. */
export async function publishTheme({ actor, monthKey, now: givenNow }) {
  if (!isThemeMonthKey(monthKey)) {
    throw refuse(400, 'monthKey', 'A theme month is written YYYY-MM.');
  }
  return mapWrite(
    prisma.$transaction(async tx => {
      await lockTheme(tx, monthKey);
      // The clock is read once the theme lock is held, as saveWeekSet does.
      const now = givenNow ?? new Date();
      return (await publishThemeTx(tx, { actor, monthKey, now })).after;
    }),
  );
}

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
