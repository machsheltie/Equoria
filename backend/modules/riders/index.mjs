/**
 * riders module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { settleEndedRiderPayWeek } from './services/riderPlayerPayService.mjs';
// Equoria-brh8c: the owner's payroll re-run, reached by the staff routes through a port.
export { replayRiderPayrollTx } from './services/riderPayrollReplay.mjs';
// Equoria-cs5sh.5: run by server.mjs when it starts.
export { fillRiderPool } from './services/riderPoolNewcomers.mjs';
// Equoria-cs5sh.11: run by the nightly riderPoolFill job.
export { rotateRiderPool } from './services/riderPoolNewcomers.mjs';
export { repairRiderHireDates } from './services/riderHireDateRepair.mjs';
export { processRiderRetirement } from './services/riderRetirementService.mjs';
// Equoria-75ypl.1: run by the nightly riderHallOfFame job.
export { chooseRidersOfTheMonth } from './services/riderHallOfFameService.mjs';
export { backfillRiderRetirementSchedules } from './services/riderRetirementBackfillService.mjs';
export { applyRiderModifiers, computeRiderModifiers } from './services/riderBonus.mjs';
