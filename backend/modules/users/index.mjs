/**
 * users module public API (named-export service contract).
 *
 * Equoria-q4uem.4 (WS4 S4): this barrel lists exactly the names other modules, the
 * application layer (backend/app) and repository scripts import. Route modules are
 * wired only by backend/app/routers.mjs and are not exported here; HTTP controllers
 * are not domain capabilities and are not exported for production use. Cross-module
 * imports still go through this file (ESLint, CONTRIBUTING.md "Module public API
 * boundaries"); add a name here when a consumer genuinely needs it, never `export *`.
 */

export {
  addXpToUser,
  addXpToUserCore,
  createUser,
  getStableLevel,
  getUserById,
  getUserWithHorses,
  levelForXp,
  levelProgress,
} from './services/userModelService.mjs';

// Equoria-jea5a: which competition results are a player's (the entrant; a row with
// no recorded entrant falls back to the horse's owner). My Results reads it.
export {
  resultsOfPlayer,
  isResultOfPlayer,
  resultsOfSettledShows,
  isResultOfUnsettledShowSql,
  unsettledGainsOfHorse,
  withoutUnsettledStatGains,
  listedResultIdsOfPlayer,
  myResultsListLimit,
  myResultsOrder,
} from './rules/playerResults.mjs';
export { readStatGain, statGainsObject } from './rules/storedStatGains.mjs';
// Equoria-ywt9y.2: how many horses a result was placed against, its class or the whole show.
export { getResultFieldSizes } from './services/resultFieldSizes.mjs';

// Equoria-81uop: account erasure is gone (owner rulings 2026-09-22/25: no account is
// ever deleted — not self-service, not on request, not by an operator).

// Equoria-e31ko.1: starter avatar. The attire write seam every channel that gives a
// player a piece calls inside its own transaction, the removal seam the fixture purge
// calls, and the public projection that drops attire entry ids.
export { grantAttireEntryTx, newAttireEntryId } from './services/attireEntryService.mjs';
export { purgeFixtureWardrobeTx } from './services/attireFixturePurge.mjs';
export { toPublicAvatar } from './rules/avatarPublicView.mjs';
export { isAvatarRoomOpen } from './rules/avatarCatalogView.mjs';

// Equoria-usyx5: the one way a bio is stored and read back.
export { readBio, storedBio } from './rules/bioText.mjs';

// Equoria-e31ko.2: stable crest. The public projection every response that shows another
// player's crest uses (builds a new object from an allow-list; never carries an id).
export { toPublicCrest } from './rules/crestPublicView.mjs';
export { getPublicCrests, getPublicCrestsWithNames } from './services/crestPublicReads.mjs';
