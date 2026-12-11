/**
 * Care-day readers for the trait reveal engine (traitRevealEngine.mjs): what a horse's grooms
 * (Equoria-r9t0h and the groom-care rules) and trainers (Equoria-kst75, Q-DESK-594) did on each
 * Eastern game day of its window. Each reads one horse's rows only; no writes.
 */

import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

/**
 * Default grooming reader: the Eastern game-day indexes in [fromDay, toDay] on
 * which the horse has a GroomInteraction row, each with the activity ids the
 * groom did that day and the personalities of the grooms who did it. "Groom
 * horse" stores the chosen foal care activity in taskType and the horse's
 * active assigned groom in groomId, in the same transaction as the rest of the
 * groom, so a refused or rolled-back press leaves neither a groomed day nor an
 * activity.
 * @returns {Promise<Map<number, {activities: string[], groomPersonalities: string[]}>>}
 */
export async function readGroomedGameDays(client, horseId, fromDay, toDay) {
  const rows = await client.groomInteraction.findMany({
    where: {
      foalId: horseId,
      timestamp: { gte: startOfGameDayIndex(fromDay), lt: startOfGameDayIndex(toDay + 1) },
    },
    select: { timestamp: true, taskType: true, groom: { select: { personality: true } } },
  });
  const days = new Map();
  for (const row of rows) {
    const dayIndex = gameDayIndex(row.timestamp);
    const day = days.get(dayIndex) ?? { activities: [], groomPersonalities: [] };
    if (typeof row.taskType === 'string' && !day.activities.includes(row.taskType)) {
      day.activities.push(row.taskType);
    }
    const personality = row.groom?.personality;
    if (typeof personality === 'string' && !day.groomPersonalities.includes(personality)) {
      day.groomPersonalities.push(personality);
    }
    days.set(dayIndex, day);
  }
  return days;
}

/**
 * Default trainer-days reader (Q-DESK-594): the Eastern game-day indexes in [fromDay, toDay] on
 * which the horse had a trainer assigned, each with the personalities of the trainers assigned
 * that day. An assignment covers every day from the day it started through the day it ended
 * (an ended assignment's last update is its end), or through toDay while still active. The game
 * keeps no per-day trainer record, so the assignment rows are the record.
 * @returns {Promise<Map<number, string[]>>}
 */
export async function readTrainerGameDays(client, horseId, fromDay, toDay) {
  const rows = await client.trainerAssignment.findMany({
    where: {
      horseId,
      startDate: { lt: startOfGameDayIndex(toDay + 1) },
      OR: [{ isActive: true }, { updatedAt: { gte: startOfGameDayIndex(fromDay) } }],
    },
    select: {
      isActive: true,
      startDate: true,
      updatedAt: true,
      trainer: { select: { personality: true } },
    },
  });
  const days = new Map();
  for (const row of rows) {
    const personality = row.trainer?.personality;
    if (typeof personality !== 'string') {
      continue;
    }
    const first = Math.max(fromDay, gameDayIndex(row.startDate));
    const last = Math.min(toDay, row.isActive ? toDay : gameDayIndex(row.updatedAt));
    for (let dayIndex = first; dayIndex <= last; dayIndex++) {
      const day = days.get(dayIndex) ?? [];
      if (!day.includes(personality)) {
        day.push(personality);
      }
      days.set(dayIndex, day);
    }
  }
  return days;
}

/**
 * What a reader recorded for a game day: its activity ids and its grooms'
 * personalities. A reader may return a plain Set of groomed days, or a Map of
 * activity-id arrays; it then knows no groom, so no groom-care rule counts it.
 */
export function careOn(groomedDays, dayIndex) {
  const value = groomedDays instanceof Map ? groomedDays.get(dayIndex) : undefined;
  if (Array.isArray(value)) {
    return { activities: value, groomPersonalities: [] };
  }
  if (value !== null && typeof value === 'object') {
    return {
      activities: Array.isArray(value.activities) ? value.activities : [],
      groomPersonalities: Array.isArray(value.groomPersonalities) ? value.groomPersonalities : [],
    };
  }
  return { activities: [], groomPersonalities: [] };
}
