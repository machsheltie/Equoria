/**
 * The month's theme: saving a draft, changing it and publishing it (Equoria-m1wpx, slice 5).
 * Moved unchanged out of weeklyTaskPublishing.mjs (Equoria-4m2ca.4, file-size threshold), which
 * still writes the weeks, re-exports these names and states the scheduling rules both follow.
 */
import prisma, { Prisma } from '../../../../../packages/database/prismaClient.mjs';
import { isSavableText } from '../../../../constants/savableText.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { themeNameMaxLength, themeStoryMaxLength } from '../../../../constants/staffTextLimits.mjs';
import { recordStaffActionTx } from '../../../staff/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import {
  assertThemeItemReleasable,
  ThemeItemNotReleasableError,
  themeItemReleaseProblem,
} from '../../tackShop/services/themeItemReleaseGate.mjs';
import { describeParades, paradePlanProblem, paradePlanUpdate } from './themeParadePlan.mjs';
import {
  announcedCraftIds,
  craftChanges,
  craftListProblem,
  describeCrafts,
  writeCraftChangesTx,
} from './themeCraftPlan.mjs';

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

export const itemName = itemId => allTackItems().find(item => item.id === itemId)?.name ?? null;

export const lockTheme = (tx, monthKey) =>
  tx.$queryRaw`SELECT "id" FROM "SeasonalTheme" WHERE "monthKey" = ${monthKey} FOR UPDATE`;

export function describeTheme(theme) {
  return {
    monthKey: theme.monthKey,
    name: theme.name,
    story: theme.story,
    status: theme.status,
    publishedAt: theme.publishedAt,
    parades: describeParades(theme),
    crafts: describeCrafts(theme),
    items: theme.items
      .map(item => ({ itemId: item.itemId, name: itemName(item.itemId) }))
      .sort((a, b) => a.itemId.localeCompare(b.itemId)),
  };
}

export const themeInclude = { items: true, crafts: true };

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

export async function audit(tx, actor, { targetType, targetId, before, after }) {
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

export const mapWrite = promise =>
  withRetryableTxMapping(promise, { message: 'Scheduling is busy right now, please retry.' });

export function mapUnique(error, code, message) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return refuse(409, code, message);
  }
  return error;
}

/**
 * Create a month's theme as a draft, or change an existing one.
 * @param {{ actor: {id: string, role: string}, monthKey: string, name: string, story?: string|null, itemIds: string[], parades?: {disciplines: string[], entryFee: number|null}, crafts?: Array<{id?: number, name: string, details: string, startsOn: string, endsOn: string}>, now?: Date }} input
 */
export async function saveTheme({ actor, monthKey, name, story, itemIds, parades, crafts, now }) {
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
  const craftProblem = craftListProblem(crafts);
  if (craftProblem) {
    throw refuse(craftProblem.status, craftProblem.code, craftProblem.message);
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
        // Judged under the theme lock. News may post between this read and the write; the day
        // in each News key then lets a corrected post go out.
        const storedCrafts = existing?.crafts ?? [];
        const craftPlan = craftChanges({
          stored: storedCrafts,
          wanted: crafts,
          announced: await announcedCraftIds(tx, storedCrafts),
          monthKey,
          today: gameDayIndex(clock()),
        });
        if (craftPlan.problem) {
          const { status, code, message } = craftPlan.problem;
          throw refuse(status, code, message);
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
        await writeCraftChangesTx(tx, themeId, craftPlan);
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
export async function publishThemeTx(tx, { actor, monthKey, now }) {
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
