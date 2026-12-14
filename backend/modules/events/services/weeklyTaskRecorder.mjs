/**
 * Weekly task recorder and reader (Equoria-m1wpx, slice 2).
 *
 * The real player actions (groom, train, enter a show, shoe, breed a mare, host a
 * show, a color genetics test, a top-three finish) call recordWeeklyTaskProgressTx
 * inside their own Prisma transaction, so a count exists exactly when the action
 * committed. The recorder only observes: it never acts for the player (grooms ruling
 * 2026-10-20, payday ruling 2026-10-28) and never changes what an action awards.
 *
 * What it writes, per event:
 *  - one WeeklyTaskProgress row, deduped by the unique (taskId, userId, subjectKey), so
 *    repeating the same thing counts once;
 *  - when that row completes the week's unlock count for the player, one
 *    WeeklyTaskCompletion row (unique per set and player).
 * It writes nothing when the week has no published set (a month Stacey has not
 * published starts no task week, Q-DESK-588), when the set has no task of that kind,
 * or when the event is malformed or not a top-three placing: the evaluator throws on
 * a malformed row, so only valid rows are ever stored.
 *
 * The completion row is a cache of what the progress rows already say (readWeeklyTaskProgress
 * reports `unlocked` from the rows, never from the completion row), and the claim service
 * writes a missing one when it evaluates. The recorder takes the player's User row lock
 * (lockWeeklyTaskPlayerTx) before it writes, so two of one player's actions that commit
 * together run one after the other: the second counts after the first is visible and exactly
 * one of them meets the unlock count and sends the completion notice. That lock is the first
 * thing a game action takes (lock order User -> Horse -> staff rows -> show escrow, the same
 * FOR NO KEY UPDATE the debits, the show settlements and the entry take), so a caller that
 * records takes it before any horse, groom or show row, or already holds it; the recorder
 * takes no lock of its own that could be reached in another order.
 */
import logger from '../../../utils/logger.mjs';
import { createNotificationTx } from '../../../utils/notificationService.mjs';
import { isWeeklyTaskKind } from '../rules/weeklyTaskCatalog.mjs';
import { weeklyTaskWeekKey } from '../rules/weeklyTaskWeek.mjs';
import { evaluateWeeklyProgress, weeklyTaskSubjectKey } from '../rules/weeklyTaskProgress.mjs';

const topThreePlacings = Object.freeze([1, 2, 3]);

function validInstant(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Validate an event and build the row the recorder would write.
 * @returns {{ ok: true, kind: string, userId: string, subjectKey: string, occurredAt: Date }
 *   | { ok: false, reason: string }}
 */
function describeEvent(event) {
  const { userId, kind } = event ?? {};
  if (typeof userId !== 'string' || userId === '') {
    return { ok: false, reason: 'invalidUser' };
  }
  if (!isWeeklyTaskKind(kind)) {
    return { ok: false, reason: 'invalidKind' };
  }
  let occurredAt;
  if (kind === 'topThreeFinish') {
    if (!topThreePlacings.includes(event.placing)) {
      return { ok: false, reason: 'notTopThree' };
    }
    occurredAt = validInstant(event.resultsAt);
  } else {
    occurredAt = validInstant(event.at);
  }
  if (!occurredAt) {
    return { ok: false, reason: 'invalidInstant' };
  }
  let subjectKey;
  try {
    subjectKey = weeklyTaskSubjectKey(kind, { ...event, at: occurredAt });
  } catch {
    return { ok: false, reason: 'invalidSubject' };
  }
  return { ok: true, kind, userId, subjectKey, occurredAt };
}

const showSubjectKinds = Object.freeze(['enterShows', 'hostShow', 'topThreeFinish']);

/**
 * Owner rulings Q-DESK-656 and Q-DESK-658 (2026-12-14): a show counts toward the weekly tasks
 * (entering it, hosting it, placing in it) only when at least one OTHER player's horse is
 * entered in it, and a top-three finish counts once per show however many of the player's
 * horses placed in it. A show the player entered or hosted alone, or with only their own
 * horses, counts for none of them. The answer is read from the show's entries at evaluation
 * time, so a show counts from the moment another player enters it, for its host and every
 * entrant. A subject whose show row is gone (a deleted show) is left as it was recorded.
 *
 * @param {object} db - A Prisma client or transaction client.
 * @param {string} userId
 * @param {Array<{ kind: string, subjectKey: string }>} rows
 * @returns {Promise<Array<{ kind: string, subjectKey: string }>>} the rows that count, with a
 *   top-three row from before the per-show key re-keyed to its show.
 */
async function applyOtherPlayerRule(db, userId, rows) {
  const resultIds = rows
    .filter(row => row.kind === 'topThreeFinish' && row.subjectKey.startsWith('result:'))
    .map(row => Number(row.subjectKey.slice('result:'.length)))
    .filter(Number.isInteger);
  const resultShow = new Map();
  if (resultIds.length > 0) {
    const results = await db.competitionResult.findMany({
      where: { id: { in: resultIds } },
      select: { id: true, showId: true },
    });
    for (const result of results) {
      resultShow.set(`result:${result.id}`, result.showId);
    }
  }
  const keyed = rows.map(row => {
    const showId = resultShow.get(row.subjectKey);
    return showId === undefined || showId === null ? row : { ...row, subjectKey: `show:${showId}` };
  });
  const showIdOf = row => {
    const match = /^show:(\d+)/.exec(row.subjectKey);
    return showSubjectKinds.includes(row.kind) && match ? Number(match[1]) : null;
  };
  const showIds = [...new Set(keyed.map(showIdOf).filter(id => id !== null))];
  if (showIds.length === 0) {
    return keyed;
  }
  const [shows, entries] = await Promise.all([
    db.show.findMany({ where: { id: { in: showIds } }, select: { id: true } }),
    db.showEntry.findMany({
      where: { showId: { in: showIds }, userId: { not: userId } },
      select: { showId: true },
      distinct: ['showId'],
    }),
  ]);
  const existing = new Set(shows.map(show => show.id));
  const shared = new Set(entries.map(entry => entry.showId));
  return keyed.filter(row => {
    const showId = showIdOf(row);
    return showId === null || !existing.has(showId) || shared.has(showId);
  });
}

/** The stored rows of one player and one set, in the shape the evaluator reads. */
async function loadPlayerEvents(tx, { setId, userId }) {
  const stored = await tx.weeklyTaskProgress.findMany({
    where: { userId, task: { setId } },
    select: { subjectKey: true, occurredAt: true, task: { select: { kind: true } } },
  });
  const rows = await applyOtherPlayerRule(
    tx,
    userId,
    stored.map(row => ({
      kind: row.task.kind,
      subjectKey: row.subjectKey,
      occurredAt: row.occurredAt,
    })),
  );
  // A stored top-three row was written only for a placing of 1 to 3.
  return rows.map(row => ({
    userId,
    kind: row.kind,
    subjectKey: row.subjectKey,
    at: row.occurredAt,
    resultsAt: row.occurredAt,
    placing: 1,
  }));
}

function evaluateSet(set, userId, events) {
  return evaluateWeeklyProgress({
    weekKey: set.weekKey,
    tasks: set.tasks,
    unlockCount: set.unlockCount,
    userId,
    events,
  });
}

/** The notification type of the once-a-week "tasks are done" notice. */
export const weeklyTasksDoneNoticeType = 'weeklyTasksDone';

/**
 * Lock the player's User row for the rest of the transaction (FOR NO KEY UPDATE, the mode
 * every User write takes; it does not hold up rows that only reference the player). The
 * recorder calls it before it writes, so a caller that holds the lock already loses nothing.
 * A caller whose first write is not a User write (a free action that locks a horse) calls it
 * itself, before that horse, to keep the order User -> Horse.
 *
 * @param {object} tx - The action's Prisma transaction client.
 * @param {string|null|undefined} userId
 */
export async function lockWeeklyTaskPlayerTx(tx, userId) {
  if (userId) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  }
}

/**
 * Whether the week `at` falls in has a task list with a task of this kind, so a recorder call
 * for it would write (and lock the player). A caller that locks many players before its other
 * rows asks first, so a week with no such task adds no waiting between players to its run.
 *
 * @param {object} tx - The action's Prisma transaction client.
 * @param {string} kind - A weekly task kind.
 * @param {Date} at - The time the recorder call would carry.
 * @returns {Promise<boolean>}
 */
export async function weeklyTaskCountsTx(tx, kind, at) {
  const set = await tx.weeklyTaskSet.findUnique({
    where: { weekKey: weeklyTaskWeekKey(at) },
    select: { tasks: { where: { kind }, select: { id: true } } },
  });
  return Boolean(set && set.tasks.length > 0);
}

const setWithTasks = { tasks: { orderBy: { position: 'asc' } } };

/**
 * Record one thing a player did toward the week's tasks, inside the caller's
 * transaction.
 *
 * @param {object} tx - The action's Prisma transaction client.
 * @param {object} event
 * @param {string} event.userId - The acting owner (grooming and training by the owner;
 *   a top-three finish by the entrant; a breeding by the mare's owner).
 * @param {string} event.kind - A weekly task kind.
 * @param {Date} [event.at] - When the action happened (every kind but topThreeFinish).
 * @param {number|string} [event.horseId]
 * @param {number|string} [event.showId]
 * @param {number|string} [event.damId]
 * @param {number} [event.placing] - topThreeFinish: only 1, 2 or 3 is recorded.
 * @param {Date} [event.resultsAt] - topThreeFinish: when the results came in.
 * @returns {Promise<{ recorded: boolean, reason?: string, weekKey?: string,
 *   unlocked?: boolean }>}
 */
export async function recordWeeklyTaskProgressTx(tx, event) {
  const described = describeEvent(event);
  if (!described.ok) {
    // A top-three check on every placing is normal; anything else is a caller bug.
    if (described.reason !== 'notTopThree') {
      logger.warn(
        `[weeklyTasks] event not recorded (${described.reason}): kind=${String(event?.kind)}`,
      );
    }
    return { recorded: false, reason: described.reason };
  }

  const weekKey = weeklyTaskWeekKey(described.occurredAt);
  const set = await tx.weeklyTaskSet.findUnique({
    where: { weekKey },
    include: { ...setWithTasks, theme: { select: { name: true, status: true } } },
  });
  if (!set) {
    return { recorded: false, reason: 'noWeek', weekKey };
  }
  const task = set.tasks.find(candidate => candidate.kind === described.kind);
  if (!task) {
    return { recorded: false, reason: 'noTask', weekKey };
  }

  // Serialise this player's writes, so of two actions committing together the second counts
  // after the first is visible and exactly one of them meets the unlock count (the completion
  // notice below is sent by that one). The User row, in the order every action takes it.
  await lockWeeklyTaskPlayerTx(tx, described.userId);

  const { count } = await tx.weeklyTaskProgress.createMany({
    data: [
      {
        taskId: task.id,
        userId: described.userId,
        subjectKey: described.subjectKey,
        occurredAt: described.occurredAt,
      },
    ],
    skipDuplicates: true,
  });
  if (count === 0) {
    return { recorded: false, reason: 'alreadyCounted', weekKey };
  }

  const events = await loadPlayerEvents(tx, { setId: set.id, userId: described.userId });
  const progress = evaluateSet(set, described.userId, events);
  if (progress.unlocked) {
    const { count: completed } = await tx.weeklyTaskCompletion.createMany({
      data: [{ setId: set.id, userId: described.userId, completedAt: progress.unlockedAt }],
      skipDuplicates: true,
    });
    // Only the insert that wrote the completion row tells the player, so a retry, a fifth
    // task, or a claim that wrote the row first never sends a second notice. A week whose
    // theme is not published has nothing to claim yet and says nothing.
    if (completed === 1 && set.theme.status === 'published') {
      await createNotificationTx(tx, described.userId, weeklyTasksDoneNoticeType, {
        themeName: set.theme.name,
        message: `This week’s tasks are done: your ${set.theme.name} reward is waiting.`,
      });
    }
  }
  return { recorded: true, weekKey, unlocked: progress.unlocked };
}

/**
 * Read one player's progress on a week's list.
 * @param {object} db - A Prisma client or transaction client.
 * @param {{ userId: string, weekKey: string }} input
 * @returns {Promise<null | { setId: number, weekKey: string, themeName: string,
 *   rewardItemId: string, claimClosesAt: Date, progress: object, completedAt: Date|null }>} null when the week
 *   has no published set.
 */
export async function readWeeklyTaskProgress(db, { userId, weekKey }) {
  const set = await db.weeklyTaskSet.findUnique({
    where: { weekKey },
    include: { ...setWithTasks, theme: { select: { name: true, status: true } } },
  });
  if (!set) {
    return null;
  }
  const [events, completion] = await Promise.all([
    loadPlayerEvents(db, { setId: set.id, userId }),
    db.weeklyTaskCompletion.findFirst({
      where: { setId: set.id, userId },
      select: { completedAt: true },
    }),
  ]);
  return {
    setId: set.id,
    weekKey: set.weekKey,
    themeName: set.theme.name,
    themePublished: set.theme.status === 'published',
    rewardItemId: set.rewardItemId,
    claimClosesAt: set.claimClosesAt,
    progress: evaluateSet(set, userId, events),
    completedAt: completion?.completedAt ?? null,
  };
}
