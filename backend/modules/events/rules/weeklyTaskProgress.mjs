/**
 * Weekly task progress rules (Equoria-m1wpx).
 *
 * Pure functions from recorded game events to task completion. They observe what
 * a player already did; they never act for the player (grooms ruling 2026-10-20,
 * payday ruling 2026-10-28).
 *
 * Event shape (what the recorder will write, one row per distinct subject):
 *   { userId, kind, subjectKey, at, placing?, resultsAt? }
 * `at` is the instant the action happened. A top-three finish counts in the week
 * its results come in (Q-DESK-577), so for that kind the week is read from
 * `resultsAt` and `at` (the entry) is ignored. A finish counts only when
 * `placing` is 1, 2 or 3.
 */
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { isWeeklyTaskKind } from './weeklyTaskCatalog.mjs';
import { weeklyTaskWeekBounds } from './weeklyTaskWeek.mjs';

const subjectBuilders = {
  groomDays: ({ at }) => gameDateKey(requireInstant(at, 'at')),
  trainHorse: ({ horseId }) => `horse:${requireId(horseId, 'horseId')}`,
  // One show counts once however many of the player's horses are entered in it.
  enterShows: ({ showId }) => `show:${requireId(showId, 'showId')}`,
  shoeHorse: ({ horseId }) => `horse:${requireId(horseId, 'horseId')}`,
  breedMare: ({ damId }) => `dam:${requireId(damId, 'damId')}`,
  hostShow: ({ showId }) => `show:${requireId(showId, 'showId')}`,
  colorGeneticsTest: ({ horseId }) => `horse:${requireId(horseId, 'horseId')}`,
  // One show counts once however many of the player's horses placed in it (Q-DESK-658).
  topThreeFinish: ({ showId }) => `show:${requireId(showId, 'showId')}`,
};

function requireId(value, name) {
  if (value === undefined || value === null || value === '') {
    throw new TypeError(`${name} is required to build a weekly task subject`);
  }
  return String(value);
}

function requireInstant(value, name) {
  const date = new Date(value);
  if (value === undefined || value === null || Number.isNaN(date.getTime())) {
    throw new TypeError(`${name} must be a valid instant`);
  }
  return date;
}

/**
 * The key that makes repeating the same thing count once: the Eastern game day
 * for grooming, the horse for training, shoeing and tests, the show for an
 * entry (any number of horses in one show is one show), and so on.
 * @param {string} kind
 * @param {object} details - { at } for grooming; { horseId } / { showId } / { damId } / { showId } otherwise
 * @returns {string}
 */
export function weeklyTaskSubjectKey(kind, details = {}) {
  if (!isWeeklyTaskKind(kind)) {
    throw new RangeError(`Unknown weekly task kind: ${String(kind)}`);
  }
  return subjectBuilders[kind](details);
}

/**
 * Entry rows recorded before the key lost its horse look like `show:<id>:horse:<id>`.
 * Read them as the show alone so a week that holds old rows still counts shows, not
 * entries.
 */
function countedSubjectKey(event) {
  return event.kind === 'enterShows'
    ? event.subjectKey.replace(/:horse:[^:]*$/, '')
    : event.subjectKey;
}

/** The instant that decides which week an event counts in. */
function countedInstant(event) {
  return event.kind === 'topThreeFinish' ? event.resultsAt : event.at;
}

function eventCounts(event) {
  return event.kind !== 'topThreeFinish' || [1, 2, 3].includes(event.placing);
}

/**
 * Evaluate one player's progress on one week's list.
 * @param {{
 *   weekKey: string,
 *   tasks: Array<{position?: number, kind: string, target: number}>,
 *   unlockCount: number,
 *   userId: string|number,
 *   events: Array<object>
 * }} input
 * @returns {{
 *   weekKey: string,
 *   tasks: Array<{position: number, kind: string, target: number, count: number, done: boolean}>,
 *   doneCount: number,
 *   unlockCount: number,
 *   unlocked: boolean,
 *   unlockedAt: Date|null
 * }}
 */
export function evaluateWeeklyProgress({ weekKey, tasks, unlockCount, userId, events }) {
  const { startsAt, endsAt } = weeklyTaskWeekBounds(weekKey);
  const startMs = startsAt.getTime();
  const endMs = endsAt.getTime();

  // For each task kind: the first instant at which each distinct subject was recorded.
  const firstSeen = new Map();
  for (const event of events) {
    if (
      String(event.userId) !== String(userId) ||
      !isWeeklyTaskKind(event.kind) ||
      !eventCounts(event)
    ) {
      continue;
    }
    if (typeof event.subjectKey !== 'string' || event.subjectKey === '') {
      throw new TypeError('A weekly task event needs a subjectKey');
    }
    const instantMs = requireInstant(
      countedInstant(event),
      event.kind === 'topThreeFinish' ? 'resultsAt' : 'at',
    ).getTime();
    if (instantMs < startMs || instantMs >= endMs) {
      continue;
    }
    const subjects = firstSeen.get(event.kind) ?? new Map();
    const subjectKey = countedSubjectKey(event);
    const earlier = subjects.get(subjectKey);
    if (earlier === undefined || instantMs < earlier) {
      subjects.set(subjectKey, instantMs);
    }
    firstSeen.set(event.kind, subjects);
  }

  const doneInstants = [];
  const taskResults = tasks.map((task, index) => {
    const subjects = firstSeen.get(task.kind);
    const instants = subjects ? [...subjects.values()].sort((a, b) => a - b) : [];
    const done = instants.length >= task.target;
    if (done) {
      doneInstants.push(instants[task.target - 1]);
    }
    return {
      position: task.position ?? index + 1,
      kind: task.kind,
      target: task.target,
      count: Math.min(instants.length, task.target),
      done,
    };
  });

  doneInstants.sort((a, b) => a - b);
  const unlocked = unlockCount >= 1 && doneInstants.length >= unlockCount;

  return {
    weekKey,
    tasks: taskResults,
    doneCount: doneInstants.length,
    unlockCount,
    unlocked,
    unlockedAt: unlocked ? new Date(doneInstants[unlockCount - 1]) : null,
  };
}
