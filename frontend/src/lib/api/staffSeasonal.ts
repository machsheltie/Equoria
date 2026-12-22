/**
 * The Head Admin's seasonal scheduling tools: a month's theme and each week's five
 * tasks and reward (Equoria-m1wpx, slice 8). Shapes mirror
 * backend/modules/economy/inventory/services/weeklyTaskPublishing.mjs.
 *
 *   GET  /options                  -> SeasonalOptions
 *   GET  /themes/:monthKey         -> SeasonalTheme (404 when there is none yet)
 *   PUT  /themes/:monthKey         { name, story?, itemIds, parades? } -> SeasonalThemeSummary
 *   POST /themes/:monthKey/publish -> SeasonalThemeSummary
 *   GET  /weeks/:weekKey           -> WeekView
 *   PUT  /weeks/:weekKey           { rewardItemId, tasks } -> WeeklySet (writing it publishes the week)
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

/**
 * The event Parades the game opens for the month (Q-DESK-968): one discipline for each
 * Parade, and the one entry fee they all charge.
 */
export interface ThemeParadesInput {
  disciplines: string[];
  entryFee: number | null;
}

export interface ThemeParades extends ThemeParadesInput {
  /** When the game opened them; the set can no longer change after that. */
  openedAt: string | null;
}

export interface SeasonalThemeSummary {
  monthKey: string;
  name: string;
  story: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  items: { itemId: string; name: string | null }[];
  parades: ThemeParades;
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
  /** Left out when the Parades did not change; the server then keeps what it has. */
  parades?: ThemeParadesInput;
}

export interface WeekInput {
  rewardItemId: string;
  tasks: { kind: string; target: number }[];
}

export const staffSeasonalApi = {
  options: () => apiClient.get<SeasonalOptions>(`${BASE}/options`),
  theme: (monthKey: string) => apiClient.get<SeasonalTheme>(`${BASE}/themes/${monthKey}`),
  saveTheme: (monthKey: string, input: ThemeInput) =>
    apiClient.put<SeasonalThemeSummary>(`${BASE}/themes/${monthKey}`, input),
  publishTheme: (monthKey: string) =>
    apiClient.post<SeasonalThemeSummary>(`${BASE}/themes/${monthKey}/publish`, {}),
  week: (weekKey: string) => apiClient.get<WeekView>(`${BASE}/weeks/${weekKey}`),
  saveWeek: (weekKey: string, input: WeekInput) =>
    apiClient.put<WeeklySet>(`${BASE}/weeks/${weekKey}`, input),
};
