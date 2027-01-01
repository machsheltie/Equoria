/**
 * community module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

// services/cronJobs.mjs imports the Hall of Fame rounds step through this barrel.

// Equoria-vb1n0: the Hall of Fame rounds step, run by the hourly cron job.
export { runHallOfFameRounds } from './services/hallOfFameService.mjs';
// Equoria-e31ko.2: the Hall of Fame page's own read, for the application layer's crest
// badge read (app/queries/crestHallOfFameBadgesQuery.mjs), which takes its horse ids so a
// badge can only sit beside a row the page itself shows.
export { getHallOfFame } from './services/hallOfFameService.mjs';

// Equoria-10fyr: whose forum threads a viewer does not see (they blocked or muted them),
// read by the users module's Community hub activity feed.
export { hiddenAuthorIdsFor } from './services/playerBlocks.mjs';
// Equoria-omqzc.5: a block between a player and the Breeding Specialist they order from.
export { blockKindBetween } from './services/playerBlocks.mjs';

// Equoria-55eo6: the start of a player's text, never half an emoji, for a line about a message.
export { startOfText } from './rules/textStart.mjs';

// Equoria-korit.3: who a player's friends are, for the Friends leaderboards.
export { friendIdsOf } from './services/friendships.mjs';
// Equoria-x2tx5: what a steward's old blocks end when they become a player again, for the staff
// module's role change (by port).
export { endBlockedFriendshipsTx } from './services/friendships.mjs';

// Equoria-yu25a: the club treasury. The weekly pay is run by the job in
// services/jobs/clubTreasuryWeeklyPayJob.mjs; the competition module takes a club
// show's prize from the balance at creation and returns it on cancel or no entries.
export {
  clubTreasuryShortMessage,
  ClubTreasuryShortError,
  payClubTreasuryWeeks,
  returnToClubTreasuryTx,
  takeFromClubTreasuryTx,
} from './services/clubTreasury.mjs';

// Equoria-eg6wa.1: the one lock on a club, which the competition module takes for its club
// shows, and the count of a due President vote, run by the election job
// (services/jobs/impl/electionTransition.mjs).
export { lockClubRowTx } from './services/clubLock.mjs';
export { decideClubElection } from './services/clubElectionDecision.mjs';

// Equoria-eg6wa.2: the monthly President vote, opened in every club by
// services/jobs/monthlyPresidentVotesJob.mjs.
export { openMonthlyPresidentVotes } from './services/clubMonthlyVote.mjs';

// Equoria-nsgsk: creating a club, for the staff module's owner-only route (by port).
export { createClubTx } from './services/clubCreation.mjs';

// Equoria-0npnn.1: a club's crest, written for its president only. The users module, which owns
// the crest document, brings the decision about it (its services/clubCrestService.mjs).
export { changeClubCrestAsPresident } from './services/clubCrest.mjs';
