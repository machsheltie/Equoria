/**
 * competition module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

// A horse's discipline score before show-day percentages, from the nightly
// scorer's own flat-score function: the horse page's Discipline Scores read it
// (app layer, Equoria-a0fim).
export { disciplineStandingScore } from './services/competitionScoring.mjs';
// Equoria-km1aw: the profile answer says whether a first-Championship-win scene is waiting.
export { isChampionshipSceneWaiting } from './services/championshipScene.mjs';
export { levelForScore } from './rules/competitionLevels.mjs';
// Equoria-eb13w: the level a show judges a horse on. The app layer hands these to
// the users module's Home suggestions, which cannot import competition.
export { horseLevelForShow, horseLevelSelect } from './rules/competitionLevels.mjs';
// Equoria-ldebz: and which horses that level cannot be read for.
export { overallConformationOrNull } from './rules/conformationShowRules.mjs';
// Equoria-dcpyc.10: the training sheet's run day and tack.
export { scheduledRunDayIndex } from './rules/conformationShowRules.mjs';
export { wearsRiddenTack } from './rules/tackScoring.mjs';
// Equoria-3siaj.3: the Prestige rank a show asks for, handed to the same suggestions.
export { rankRuleOf, showEntryRuleSelect } from './rules/majorEventRules.mjs';
// Equoria-z3xhx: and the window a show takes entries in.
export { entryWindowWhere } from './rules/showEntryWindow.mjs';
// Equoria-3siaj.7: the week's Qualifiers and Championships, for the nightly job, and the first
// Mondays it opens them from; no player route reaches the opener.
export { majorEventFirstMondays } from './rules/majorEventRules.mjs';
export { openMajorEvents } from './shows/majorEventService.mjs';
// The competition discipline stat map (Equoria-576c0 B3): the bible's 24-discipline table.
export {
  disciplineStats,
  competitionDisciplines,
  isKnownDiscipline,
  getDisciplineStats,
  TEMPERAMENTS,
  temperamentMatrix,
  temperamentPercent,
} from './rules/disciplineRules.mjs';
// A horse's show ledger, paged: the visitor horse page reads it through
// app/queries/horseVisitRoutes.mjs (q205: visitors see everything, read-only).
export { getHorseShowResults } from './services/competitionResultRecord.mjs';
// Equoria-e31ko.2: the crest badges beside show results are scoped by the results screen's
// own read (app/queries/crestResultBadgesQuery.mjs), so that read, its row cut and the
// settled-show check are named here; the competition module never sees a crest.
export { getShowResultsView, showResultsLimit } from './services/competitionResultRecord.mjs';
export { getSettledShowIds, settledShowIdsLimit } from './shows/showSettlementRecovery.mjs';
export { checkEntryEligibility } from './services/entryEligibility.mjs';
export {
  fragileDisciplineKeys,
  fragilePercent,
  hasActiveFragile,
} from './rules/fragilePenalty.mjs';
export { backfillQueuedConformationShowHandling } from './services/conformationShowHandlingBackfill.mjs';
// executeClosedShows is the overnight show executor: a service with an optional
// Express (req, res) signature, called by the nightly jobs
// (services/jobs/impl/retentionMaintenance.mjs, showExecutionReaper.mjs) with no
// req/res or a synthetic `{ body: { showIds } }`. (POST /shows/execute, its admin HTTP
// route, was retired: q158, Equoria-s6cd0.) Moved out of the controller file in WS4 S4
// (review M2).
export { executeClosedShows } from './shows/showExecutionService.mjs';
export { repairVanishedShareOwnerXp } from './shows/vanishedShare.mjs';
// Equoria-ehlbj: the owner's quarantined-show tools (diagnose, preview, run). The app
// layer hands them to the staff routes' port (staff cannot import this module).
export { testRunQuarantinedShow, runQuarantinedShow } from './shows/showQuarantineResolution.mjs';
export { diagnoseQuarantinedShow } from './shows/showQuarantineDiagnosis.mjs';
// Equoria-yqi49: every failed try of a show is kept for the owner's Diagnose.
export { recordShowFailure } from './shows/showFailureLog.mjs';
// Equoria-mm47a (Q-DESK-801): the owner's one cancel of a show that has not run, behind the
// owner-only admin route.
export { cancelShowByOwner, ShowCancelRefusal } from './shows/showCancelService.mjs';
// Equoria-ni6lx (Q-DESK-968): the event Parades the game opens for the month's published
// theme, for the hourly job and (through a port the app layer fills) the theme's publication;
// no player route reaches it.
export { openThemeParades } from './shows/themeParadeService.mjs';
// Equoria-f9wan (Q-DESK-976): the two Conformation Shows the game opens each week, for the
// weekly job; no player route reaches it.
export { openWeeklyConformationShows } from './shows/weeklyConformationShowService.mjs';
// Equoria-4m2ca.1: the News entries due for those Parades, for the same hourly job.
export { collectSeasonalShowNews } from './services/seasonalShowNews.mjs';
// Equoria-4m2ca.7: the piece planned for each settled theme show, for that job too.
export { giveThemeShowPrizes } from './shows/themeShowPrize.mjs';
