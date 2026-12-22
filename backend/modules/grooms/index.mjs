/**
 * grooms module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { processWeeklyCareerProgression } from './services/groomCareerProgressionService.mjs';
export { processWeeklySalaries } from './services/groomSalaryService.mjs';
export { settleEndedGroomPayWeek } from './services/groomPlayerPayService.mjs';
// Equoria-brh8c: the owner's payroll re-run, reached by the staff routes through a port.
export { replayGroomPayrollTx } from './services/groomPayrollReplay.mjs';
export { canGroomToday } from './services/groomVerdict.mjs';
// Equoria-car5d.5: may this groom work now? Conformation entry (competition) and the
// shared entry rules apply the same rule the care paths do.
export { checkGroomMayWork } from './rules/groomWorkRules.mjs';
// Equoria-u5q75: which horses have a groom ready for a conformation entry (next-action suggestions).
// Equoria-6y89o: holdReadyGroomTx keeps that groom in place while a Parade entry commits.
export {
  loadHorsesWithConformationGroom,
  holdReadyGroomTx,
} from './services/groomConformationReadiness.mjs';
// Equoria-z4v77.5: the foal-activity backfill script derives and reconciles task counts from FoalActivity rows.
export {
  deriveTaskCountsFromActivities,
  reconcileTaskLogFromActivities,
} from './services/foalActivityStore.mjs';
// Equoria-40uae.4: the foal care schedule, handed to the horses module's familiarity
// accrual through its port by backend/app/routers.mjs (horses cannot import grooms).
export { foalCareToday } from './services/foalCareSchedule.mjs';
