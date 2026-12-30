/**
 * training module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export {
  activeTrainingCooldownEnd,
  getAnyRecentTraining,
  getTrainableHorses,
} from './services/trainingModelService.mjs';
export { getTrainingVerdict } from './services/trainingVerdict.mjs';
export {
  horseIdsWithTrainer,
  trainerRequiredReason,
  trainerStarShareFor,
  trainingRefusalReason,
} from './services/trainingEligibility.mjs';
// Equoria-dcpyc.10: the training sheet's before and after figures.
export { focusedStatGainOutcomes } from './services/focusedTraining.mjs';
export { nextSessionGain } from './services/nextSessionGain.mjs';
