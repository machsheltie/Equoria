/**
 * The club crest save (Equoria-0npnn.1; owner ruling Q-DESK-914): a player crest's validator and
 * catalog, for the crest a club holds. The community module decides who may save and writes it
 * (clubCrest.mjs there), before the validator is asked, so a player who is not the president never
 * learns whether the workshop is open.
 *
 * Refusals are returned, never thrown. Changing a club's crest is free, as a player's is.
 */

import { changeClubCrestAsPresident } from '../../community/index.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
import { validateCrestDocument } from '../rules/crestValidation.mjs';

/**
 * @param {number} clubId
 * @param {string} userId the signed-in player (taken from the token, never the body)
 * @param {unknown} document the submitted document
 * @param {object} [catalog] always the real catalog in production; service tests pass a fixture
 * @returns {Promise<{ok: true, document: object} | {ok: false, reason: string, message: string}>}
 */
export function saveClubCrest(clubId, userId, document, catalog = crestCatalog) {
  return changeClubCrestAsPresident({
    clubId,
    userId,
    decide: storedCrest =>
      validateCrestDocument(document, {
        catalog,
        // Re-parsed as in saveCrest: the validator's plain-object check needs objects of this realm.
        previousDocument: storedCrest ? JSON.parse(JSON.stringify(storedCrest)) : null,
      }),
  });
}
