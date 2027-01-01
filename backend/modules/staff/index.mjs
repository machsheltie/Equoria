/**
 * staff module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export { can, isStaffRole, rolesWithCapability, satisfiesRole } from './capabilities.mjs';
// Equoria-ehlbj: the owner's quarantine tools live in the competition module. They
// write the staff audit record, and the staff routes reach them through a port
// the app layer fills (staff cannot import competition: that edge would be a cycle).
export { recordStaffActionTx, recordStaffFailure } from './services/staffActionLogService.mjs';
export {
  SignInRefusedError,
  accountStanding,
  assertMaySignInTx,
  bannedUserIds,
  cachedAccountStanding,
  postingCooldownRefusal,
  postingCooldownUntil,
  recordLoginSighting,
  refuseSignIn,
  standingRefusal,
} from './services/conductEnforcementService.mjs';
export {
  accountLimitRefusal,
  createAccountWithinDeviceLimit,
} from './services/deviceAccountLimitService.mjs';
export {
  finalizeStaffNews,
  recordStaffGrowthNewsTx,
  staffItemRevealedType,
  staffNewsLine,
  staffStarGainedType,
} from './services/staffGrowthNews.mjs';
export { registerQuarantinedShowTools } from './services/quarantinedShowToolsPort.mjs';
export { registerGroomPayrollRun } from './services/groomPayrollPort.mjs';
// Equoria-puj1e.3: a steward's horse rename asks the horses module's name rule by port.
export { registerHorseNameRule } from './services/contentRulesPort.mjs';
// Equoria-nsgsk: the owner creates a club through the community module's own function, by port.
export { registerClubCreation } from './services/clubCreationPort.mjs';
// Equoria-x2tx5: a steward who becomes a player again loses the friends an old block forbids, by port.
export { registerBlockedFriendshipEnding } from './services/blockedFriendshipsPort.mjs';
export { registerHorseTraitView } from './services/horseTraitViewPort.mjs';
// Equoria-wa1ze: a time-back that takes a stallion off stud declines his pending requests by port.
export { registerStudRequestDecline } from './services/studRequestPort.mjs';
// Equoria-2eho9: undoing a time-back releases a retired horse's staff by port.
export { registerRetiredStaffRelease } from './services/retiredStaffPort.mjs';
// Equoria-n7kna: a time-back that moves a pregnancy has the mare's feeds counted again by port.
export { registerPregnancyFeedRecount } from './services/pregnancyFeedsPort.mjs';
// Equoria-bo6o4: an owner's own stud decision is marked, so undoing a time-back never overrides it.
// Equoria-vzc92: an age the Owner sets by hand is marked the same way, for a later time-back or undo.
export { recordOwnerAgeChangeTx, recordOwnerStudChangeTx } from './services/timeBackBirthDates.mjs';
// Equoria-puj1e.3 (owner rulings q380/q381): the forum asks the word lists whether a
// new thread or reply is refused (blocked) or held for a moderator (review).
export { blockedWordRefusal, forumWordVerdict } from './services/forumWordService.mjs';
// Equoria-brh8c: payroll failures are recorded by the grooms and riders modules and
// re-run through a port the app layer fills (staff cannot import either module).
export { recordPayrollFailure } from './services/payrollFailureLog.mjs';
// Equoria-tt62f.6: the response metrics store (services/responsePerformanceMetrics.mjs)
// is deliberately NOT exported here. Its writers are response-layer files that import
// it by path; no module may write the owner's health numbers.
export { registerPayrollReplays } from './services/payrollReplayPort.mjs';
// Equoria-7gsqq (owner ruling Q-DESK-836): player sign-in codes follow the staff
// codes' limits and the same rule for when a code is dead.
export {
  checkinCodeTtlMs,
  checkinMaxAttempts,
  checkinRequestLimit,
  checkinRequestWindowMs,
  isLiveCode,
} from './services/staffCheckinService.mjs';
export {
  retireStaffCheckinCodesTx,
  revokeStaffTrustedDevicesTx,
} from './services/staffChallengeRetirement.mjs';
// Equoria-n256i (owner ruling q289): every admin route asks for the emailed check-in.
export { hasStaffCheckin, requireStaffCheckin } from './middleware/requireStaffCheckin.mjs';
export { purgeStaleStaffCheckinRecords } from './services/staffCheckinRetentionService.mjs';
export { purgeSettledEmails, runEmailOutbox } from './services/ticketEmailOutbox.mjs';
// Equoria-puj1e.5 (owner ruling q377): every scheduled job reads the durable hold,
// under the nightly-job barrier lock (Codex r2 #1).
export { admitJobRunTx } from './services/jobHoldService.mjs';
// Equoria-puj1e.5.3: show settlements that are not nightly jobs take the same barrier, shared.
// Equoria-cv50k: the hand-run fixture purge takes it exclusively, or is refused.
export {
  isConnectionWaitTimeout,
  lockJobHoldTx,
  takeJobBarrierSharedTx,
} from './services/jobHoldService.mjs';
// Equoria-puj1e.5 (owner ruling 2026-10-12): a time-back owes players the bank weeks an
// outage covered; the bank pays them from this settings key with the weekly claim.
export { owedWeeklyClaimsKey } from './services/timeBackBankClaims.mjs';
// Equoria-82zoc: the settlement of missed staff pay weeks passes over an outage given back.
export { appliedTimeBackWindows, weekGivenBack } from './services/timeBackWindows.mjs';
// Equoria-y4oni (owner ruling Q-DESK-1156 A): a full week to pay after the unpaid message.
export { lastDayToPay, weekCosts } from './services/unpaidStaffWarning.mjs';
export { lastStaffPaySettlement, unpaidStates } from './services/unpaidStaffState.mjs';
