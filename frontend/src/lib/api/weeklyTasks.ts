/**
 * Weekly tasks API (Equoria-m1wpx, slice 7).
 *
 *   GET  /api/v1/weekly-tasks[?weekKey=YYYY-MM-DD]  this week's tasks, progress and reward,
 *                                                    plus the weeks an outage owes the player
 *   POST /api/v1/weekly-tasks/claim { weekKey }       claim that week's reward
 *
 * The backend answers in authored words only (no task kinds, item ids or claim ids), so
 * nothing here carries a code name to the screen. A refusal's `code` is read for wording
 * only and is never rendered.
 */

import { apiClient } from '../http/apiClient.js';

/** The one piece of that month's theme tack a week pays. */
export interface WeeklyReward {
  name: string;
  description: string | null;
}

export interface WeeklyTask {
  position: number;
  /** Authored sentence, for example "Enter 3 shows". */
  label: string;
  count: number;
  target: number;
  done: boolean;
}

export interface WeeklyTaskWeek {
  /** The Monday the week started, YYYY-MM-DD, Eastern. The claim route needs it. */
  weekKey: string;
  themeName: string;
  tasks: WeeklyTask[];
  doneCount: number;
  /** How many finished tasks earn the reward. */
  unlockCount: number;
  unlocked: boolean;
  reward: WeeklyReward | null;
  claimed: boolean;
  /** ISO time the reward stops being claimable (an owed reward never closes). */
  claimClosesAt: string;
  owed: boolean;
  claimOpen: boolean;
}

/** A week an outage took whole: owed once, claimable until it is claimed. */
export interface OwedWeeklyReward {
  weekKey: string;
  themeName: string;
  reward: WeeklyReward;
  claimable: boolean;
}

export interface WeeklyTasksResponse {
  /** False when no tasks are published for the week asked about. */
  available: boolean;
  weekKey: string;
  /** The Monday key of the week before, whose reward may still be open. */
  previousWeekKey: string;
  week: WeeklyTaskWeek | null;
  owedWeeks: OwedWeeklyReward[];
}

export interface WeeklyClaimResponse {
  alreadyClaimed: boolean;
  week: WeeklyTaskWeek;
}

export const weeklyTasksApi = {
  get: (weekKey?: string) =>
    apiClient.get<WeeklyTasksResponse>(
      weekKey
        ? `/api/v1/weekly-tasks?weekKey=${encodeURIComponent(weekKey)}`
        : '/api/v1/weekly-tasks'
    ),
  claim: (weekKey: string) =>
    apiClient.post<WeeklyClaimResponse>('/api/v1/weekly-tasks/claim', { weekKey }),
};
