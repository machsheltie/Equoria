/**
 * traits module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { logTraitAssignment } from './services/traitHistoryService.mjs';
export { runNightlyTraitReveal } from './services/traitRevealEngine.mjs';
export {
  revealNewsLine,
  traitRevealedType,
  traitWindowEndedType,
} from './services/traitRevealNews.mjs';
export { readTrainerGameDays } from './services/careDayReaders.mjs';
export { getTraitRevelationAnalytics } from './services/traitRevelationAnalyticsService.mjs';
export { appendEpigeneticTraits } from './services/epigeneticModifiersWrites.mjs';
export { generateStoreHorseTraitRoster } from './services/storeHorseTraitRoster.mjs';

// Equoria-z4v77.5: the roster, labels and public (hidden-trait-safe) views moved here from
// backend/utils; other modules, the app queries, the response guard and staff growth read them here.
export {
  getTraitDefinition,
  getTraitMetadata,
  getTraitsByType,
  isRosterTrait,
  playerTraitDefinition,
  playerTraitLabel,
  playerTraitLabels,
  traitRosterIds,
} from './rules/epigeneticTraits.mjs';
export {
  dormantTraitKeys,
  hiddenTraitSet,
  publicTraitModifiers,
  visibleTraitKeys,
  withPublicTraitModifiers,
} from './services/publicTraitView.mjs';
// Equoria-suky9: the one active-trait gate every trait effect consumer asks. What each trait
// does, and where, is rules/traitEffectMatrix.mjs (held to the code by a doctrine check).
export { activeTraitKeys, isTraitActive } from './rules/activeTraitState.mjs';
// Equoria-suky9: the effect matrix itself, read by competition's show-trait test to hold the
// discipline lists to every trait the matrix says changes a ridden show score.
export { traitEffectMatrix } from './rules/traitEffectMatrix.mjs';
// Equoria-z4v77.5: foaling (horses) calls the traits service at birth.
export { applyEpigeneticTraitsAtBirth } from './services/applyEpigeneticTraitsAtBirth.mjs';
