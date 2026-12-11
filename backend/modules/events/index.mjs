/**
 * events module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

// Weekly tasks (Equoria-m1wpx): pure rules for the weekly task catalog, the Eastern
// Monday week and its theme month, the suggested list, and progress evaluation. The
// recorder, the stored tables and the claim flow are separate beads and import these.
export {
  weeklyTaskCount,
  weeklyUnlockCount,
  weeklyBaselineRule,
  weeklyTaskPoolVersion,
  weeklyTaskCatalog,
  weeklyTaskKinds,
  isWeeklyTaskKind,
  isBaselineControllable,
  weeklyTaskLabel,
} from './rules/weeklyTaskCatalog.mjs';
export {
  weeklyTaskWeekStartDay,
  weeklyTaskWeekKey,
  isWeeklyTaskWeekKey,
  weeklyTaskWeekBounds,
  currentWeeklyTaskWeek,
  weeklyTaskThemeMonthKey,
  weeklyTaskWeekKeysForMonth,
} from './rules/weeklyTaskWeek.mjs';
export { suggestWeeklyTasks, validateWeeklyTaskList } from './rules/weeklyTaskSuggestion.mjs';
export { weeklyTaskSubjectKey, evaluateWeeklyProgress } from './rules/weeklyTaskProgress.mjs';

// Weekly task recorder and reader (Equoria-m1wpx slice 2): the player actions call the
// recorder inside their own transaction; the reader serves the claim flow and screens.
export {
  recordWeeklyTaskProgressTx,
  lockWeeklyTaskPlayerTx,
  weeklyTaskCountsTx,
  readWeeklyTaskProgress,
} from './services/weeklyTaskRecorder.mjs';

// Fixture-purge removal seam (Equoria-zdd61): the leaked-fixture purge script and the test
// user-delete helpers clear a fixture user's weekly task rows (Restrict FKs to User).
export { purgeFixtureWeeklyTasksTx } from './services/weeklyTaskPurge.mjs';
