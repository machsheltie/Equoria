/**
 * The Head Admin's seasonal scheduling tools: a month's theme and each week's five
 * tasks and reward (Equoria-m1wpx, slice 8). Shapes mirror
 * backend/modules/economy/inventory/services/weeklyTaskPublishing.mjs.
 *
 *   GET  /options                  -> SeasonalOptions
 *   GET  /themes/:monthKey         -> SeasonalTheme (404 when there is none yet)
 *   PUT  /themes/:monthKey         { name, story?, itemIds } -> SeasonalThemeSummary
 *   POST /themes/:monthKey/publish -> SeasonalThemeSummary
 *   GET  /weeks/:weekKey           -> WeekView
 *   PUT  /weeks/:weekKey           { rewardItemId, tasks } -> WeeklySet (writing it publishes the week)
 *   POST /api/v1/admin/shows/event-parade { name, discipline, level?, entryFee } -> { show }
 *        (a Parade of the current month's published theme; Equoria-ni6lx)
 */

import { apiClient } from '../http/apiClient.js';

const BASE = '/api/v1/admin/weekly-tasks';

export interface SeasonalTaskKind {
  kind: string;
  taskClass: 'baseline' | 'extra';
  defaultTarget: number;
  maxTarget: number;
  /** Authored wording for a size of 1..maxTarget (index 0 is size 1). */
  labels: string[];
}

export interface SeasonalPiece {
  itemId: string;
  name: string;
  category: string;
}

export interface SeasonalOptions {
  taskKinds: SeasonalTaskKind[];
  pieces: SeasonalPiece[];
}

export interface WeeklyTaskEntry {
  position: number;
  kind: string;
  target: number;
  taskClass: string;
  label: string;
}

export interface WeeklySet {
  weekKey: string;
  themeMonthKey: string | null;
  unlockCount: number;
  reward: { itemId: string; name: string | null };
  claimClosesAt: string;
  tasks: WeeklyTaskEntry[];
}

export interface SeasonalThemeSummary {
  monthKey: string;
  name: string;
  story: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  items: { itemId: string; name: string | null }[];
}

export interface SeasonalTheme extends SeasonalThemeSummary {
  weeks: { weekKey: string; set: WeeklySet | null }[];
}

export interface WeekView {
  weekKey: string;
  themeMonthKey: string;
  started: boolean;
  set: WeeklySet | null;
  suggestion: { unlockCount: number; tasks: WeeklyTaskEntry[] };
}

export interface ThemeInput {
  name: string;
  story: string | null;
  itemIds: string[];
}

export interface WeekInput {
  rewardItemId: string;
  tasks: { kind: string; target: number }[];
}

/** What the Head Admin sets for one of the month's event Parades (Q-DESK-524: she sets the fee). */
export interface EventParadeInput {
  name: string;
  discipline: string;
  /** One horse level (1-20); leave out for every level. */
  level?: number;
  entryFee: number;
}

export interface EventParade {
  id: number;
  name: string;
  discipline: string;
  entryFee: number;
  runDate: string;
}

export const staffSeasonalApi = {
  options: () => apiClient.get<SeasonalOptions>(`${BASE}/options`),
  theme: (monthKey: string) => apiClient.get<SeasonalTheme>(`${BASE}/themes/${monthKey}`),
  saveTheme: (monthKey: string, input: ThemeInput) =>
    apiClient.put<SeasonalThemeSummary>(`${BASE}/themes/${monthKey}`, input),
  publishTheme: (monthKey: string) =>
    apiClient.post<SeasonalThemeSummary>(`${BASE}/themes/${monthKey}/publish`, {}),
  week: (weekKey: string) => apiClient.get<WeekView>(`${BASE}/weeks/${weekKey}`),
  openEventParade: (input: EventParadeInput) =>
    apiClient.post<{ show: EventParade }>('/api/v1/admin/shows/event-parade', input),
  saveWeek: (weekKey: string, input: WeekInput) =>
    apiClient.put<WeeklySet>(`${BASE}/weeks/${weekKey}`, input),
};
