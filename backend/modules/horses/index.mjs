/**
 * horses module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { preloadBreedProfiles, assertBreedProfilesLoaded } from './data/breedProfileLoader.mjs';
export { getFoalDevelopment } from './models/foalModel.mjs';
// Equoria-9rhf6: grooms' "groom horse" records a foal's bond milestones inside its own transaction.
export { detectAndRecordFoalMilestonesCore } from './services/foalMilestoneService.mjs';
// Production since WS4 S6 (Equoria-q4uem.4): competition's conformationShowScoring.mjs reads the
// overall conformation score through this barrel.
export { calculateOverallConformation } from './services/conformationService.mjs';
// Equoria-k1p62.9: the Conformation Show judges the 8 regions and the basic gaits, and holds a
// class whose horse is missing any of them (owner ruling Q-DESK-482).
export { conformationRegions } from './services/conformationService.mjs';
export { standardGaits } from './services/gaitService.mjs';
// Equoria-q4uem.9: breeding's stud-booking controller applies the same breeding rules and
// pregnancy claim as the own-pair route (one set of rules, one set of messages).
// Equoria-kha18: users' next-actions asks the same mare-only cooldown rule.
export {
  validateBreedingPair,
  heldPairRefusal,
  holdBreedingPairTx,
  breedingAgeState,
  pregnancyClaimData,
  breedingDayFeedingsTx,
  pendingRequestMessage,
  damBreedingCooldownEndsAt,
  mareBreedingRefusal,
  isMaleHorse,
  minBreedingAgeYears,
  maxBreedingAgeYears,
} from './services/breedingPairRules.mjs';
// Equoria-omqzc.9: the Breeding Specialist's report asks which pairs may be compared, and names the
// horses foaling's own count finds more than once.
export { pairingReportRefusal } from './rules/pairingReportRules.mjs';
export {
  pedigreeAppearancesWithPath,
  penaltyWindowGenerations,
} from './services/foalInbreeding.mjs';
export { fetchPedigreeGraph } from './services/pedigreeWalker.mjs';
// Equoria-vdsgk.2: the visitor page reads a parent's foals 24 at a time, in its own snapshot.
export { getHorseFoalsPage, foalsPerPage } from './services/horseRouteQueries.mjs';
// Equoria-m2jpv.1: what a horse is offered for, asked by the Marketplace search and a Horse Sales thread.
export { marketTermsOf } from './services/horseListingState.mjs';
// Equoria-q4uem.9: a sale ends the stallion's pending stud requests and the mare's (marketplace).
export {
  declinePendingRequestsForSire,
  cancelPendingRequestForMare,
  // Equoria-t0962: the sale locks the players it will tell with the traders, before the horse.
  lockAccountsForHorseSaleTx,
  // Equoria-uk236: the Owner's set-age does the same. Both start over on a player not locked.
  lockAccountsForStudEndTx,
  runWithAccountsFirst,
  StudRequestOwnersChangedError,
} from './services/studRequestCleanup.mjs';
export { runFoalingJob, createFoalFromPregnancy } from './services/foalingService.mjs';
export { showsWhite, storedMarkingsOf, visibleWhitePattern } from './services/storedMarkings.mjs';
// Equoria-6p398.14: the nightly aging pass writes a birthday and, at 21, releases the horse's staff.
// Equoria-6p398.14 follow-up: the groom, rider and trainer assign paths refuse a retired horse.
export {
  writeBirthdayTx,
  assertHorseTakesNewStaffTx,
  releaseStaffIfRetiredTx,
} from './services/horseRetirementStaff.mjs';
// Equoria-n7kna: a time-back has the feeds of the mares it moved counted again, by the staff port.
export { pregnancyFeedCountsAfter } from './services/pregnancyFeedDays.mjs';
// Equoria-wa1ze: the same pass stores the sex word that goes with each horse's age.
export { writeGrownHorseSexes } from './services/grownHorseSexes.mjs';
// Equoria-wa1ze: and it ends the stud listing of a horse under 3.
export { endYoungStudListings } from './services/youngStudListings.mjs';
export { genericDefaults, generateGenotype } from './services/genotypeGenerationService.mjs';
export { isDefaultSignature } from './services/defaultGenotypeSignature.mjs';
export { withoutHiddenGenotype } from './services/publicGenotypeView.mjs';
// Equoria-yew2m: a seed that inserts its horses itself gives them the coat createHorse would.
export { createHorse, founderAppearanceFields } from './services/horseCreation.mjs';
export { claimHorseOwnershipTx, pinHorseOwnerTx } from './services/horseOwnershipService.mjs';
// Genetics slice 2 (Equoria-8xxnf): every write of colorGenotype outside this module spreads these fields.
export {
  appearanceGenomeWriteFields,
  buildAppearanceGenomeRecord,
  readAppearanceGenomeRecord,
} from './services/appearanceGenomeRecord.mjs';
// Genetics slice 4: auth's onboarding starter paths seed a foundation horse's hidden tendencies;
// the tendency backfill and audit scripts seed and read existing horses' records, and the
// backfill finishes foals born before their parents had records.
export {
  awaitsParentTendencies,
  buildBreedSeedTendencyRecord,
  buildLateInheritedTendencyRecord,
  buildLegacySeedTendencyRecord,
  canDrawWildBay,
  legacySeedEvidence,
  readAppearanceTendencyRecord,
  readBreedTendencyMeans,
} from './services/appearanceTendencyRecord.mjs';
export { appearanceTendencyTraits } from './services/appearanceTendencyModel.mjs';
// Owner request 2026-10-28 (Equoria-vqz4b, Equoria-17zgu): marketplace's Horse Trader and auth's
// onboarding roll conformation and gaits from the breed's ranges.
export {
  generateBreedPhysique,
  generateBreedPhysiqueOrRefuse,
  breedScoresMissingCode,
} from './services/breedPhysique.mjs';
// Equoria-576c0.5: seeds roll a seeded horse's gaits from its breed's ranges.
export { generateGaitScores } from './services/gaitService.mjs';
// Equoria-tl5l8: the birth discipline (+5 trained value) store and starter horses are born with.
export { breedBirthDisciplineScores } from './services/birthDiscipline.mjs';
// Equoria-7ho8q.3: Stable Home's breedable mares are the ones no pending stud request holds.
export { getHorseById, getPendingStudRequestsForDams } from './services/horseRouteQueries.mjs';
// The horse-name rule (Equoria-zalyb): auth's onboarding writes a player-typed horse name and
// meets the same rule; WS4 S4 took the routes out of this barrel, so the former module-root
// publishing file is gone and the rule is reached here like every other capability.
export {
  firstHorseNameRejectionMessage,
  horseNameRejectionReason,
  horseNameMaxLength,
} from './services/horseNamePolicy.mjs';
export { generateStoreStats, statKeys as starterStatKeys } from './services/horseStarterStats.mjs';
export { analyzeHorseTemperament } from './services/horseTemperamentAnalysis.mjs';
export {
  addXpToHorseCore,
  creditIncrementedHorsePointsCore,
  invalidateHorseXpCaches,
} from './services/horseXpModelService.mjs';
// Equoria-jyf8c: the Prestige Event Ledger, written by the show settlements.
export {
  computeHorsePrestige,
  horsePrestigeRules,
  listHorsePrestigeLedger,
  recordClassPrestigeTx,
  recordHorsePrestigeTx,
} from './services/horsePrestige.mjs';
// Equoria-1zgbx.1: the results a quarter's Prestige honors are judged on, and the rule, for naming
// Prestige Clubs in community.
export { latePrestigeResults, quarterPrestigeResults } from './services/quarterPrestigeResults.mjs';
export { judgeQuarter, quarterlyPrestigeRulesVersion } from './rules/quarterlyPrestigeRules.mjs';
// Equoria-jyf8c.5: ranks a horse had earned and was not given, for the nightly job.
// loadPrestigeRanks: the ranks horses hold, for the shows that ask for one (Equoria-3siaj.3).
export { catchUpHorsePrestigeRanks, loadPrestigeRanks } from './services/horsePrestigeRanks.mjs';
// Equoria-2xni0.4: names the breeders of standing in each breed, for the nightly job.
export { nameBreederStandings } from './services/breederStandingService.mjs';
// Equoria-2xni0.6: a Registry Championship takes, and is opened for, the horses in its breed's registry.
export { isInBreedRegistry, loadRegistryBreeds } from './services/breedRegistryService.mjs';
export { generateMarkings } from './services/markingGenerationService.mjs';
export {
  calculateBreedPhenotype,
  calculatePhenotype,
} from './services/phenotypeCalculationService.mjs';
// Equoria-merxy: every coat color in the game, for the Marketplace color dropdown.
export { coatColorNames, canonicalCoatColorName } from './services/coatColorNames.mjs';
// Equoria-de7ts: a breed's coat-color portrait, rolled once when the horse is created.
export { coatImageUrl, defaultHorseImageUrl } from './services/coatImageService.mjs';
export {
  defaultTemperamentBreed,
  generateTemperament,
  generateTemperamentWithDefault,
  getTemperamentGroomFit,
  getTemperamentGroomSynergy,
} from './services/temperamentService.mjs';

// Consumed only by other modules' tests that check a stored temperament against the
// canonical list: auth/__tests__/onboardingStarterHorseLocked.integration.test.mjs,
// auth/__tests__/starterHorseTemperament.integration.test.mjs and
// training/__tests__/trainerTrainingModifier.integration.test.mjs and
// training/__tests__/temperamentTrainingModifiers.test.mjs. No production importer.
// Equoria-7t1tn: kept as a small documented public API (orchestrator decision 2026-10-23).
export { temperamentTypes } from './data/temperamentTypes.mjs';
// Equoria-z4v77.5: breeding's foal read view decides foal status from the birth date.
export { isFoalByBirthDate } from './services/foalAgeUtils.mjs';
// Equoria-40uae: horse–staff familiarity. Rider and trainer assign paths open their
// pair in their transaction; "groom horse" opens and accrues the one canonical groom
// pair (GroomHorseSynergy); the nightly job accrues riders and trainers; the
// application layer serves the owner's read.
export {
  accrueAssignedStaffFamiliarity,
  accrueStaffFamiliarityTx,
  getHorseStaffFamiliarity,
  openStaffFamiliarityTx,
} from './services/staffFamiliarityService.mjs';
// The repo's one active-trait gate (revealed, and not hidden or dormant), for scorers elsewhere.
export { activeTraitSet } from './services/staffFamiliarityRules.mjs';
// Equoria-40uae.4: the familiarity accrual checks a claimed foal enrichment against the
// grooms module's foal care schedule, which the app layer registers at start-up.
export { registerFoalCareSchedule } from './services/foalCarePort.mjs';
// Equoria-zo8qx: fixture purge and test cleanup clear a fixture user's barns before the user delete.
export { purgeFixtureBarnsTx } from './services/customBarnPurge.mjs';
// Equoria-3siaj.6 (BF-03): which horses show entry offers while a barn is Active.
export { readEntryBarn } from './services/customBarnService.mjs';
// Equoria-5n9gq (Q-DESK-753): Camarillo White Horse automatic registration status.
export {
  camarilloRegistrationStatus,
  isCamarilloBreedName,
} from './services/camarilloRegistration.mjs';
