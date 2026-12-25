/**
 * Clubs in the Steward's Office (Equoria-nsgsk, owner ruling chat-1224-club-founding, 2026-12-24).
 *
 * `clubs.create` (the Owner alone): the only way a club is made. The club and its staff log entry
 * commit together. The Owner does not join it or become its president; its first monthly vote
 * seats one.
 */

import {
  clubCategoryMaxLength,
  clubDescriptionMaxLength,
  clubNameMaxLength,
  clubTypes,
} from '../../../constants/clubTextLimits.mjs';
import { isSavableText } from '../../../constants/savableText.mjs';
import { createClub } from '../services/clubCreationPort.mjs';
import { Refusal, fail, isText, runContentAction } from '../services/staffContentAction.mjs';

/** The new club's checked and trimmed texts, or null when any of them is wrong. */
function readClubInput(body) {
  const { name, type, category, description } = body ?? {};
  if (
    !isText(name, clubNameMaxLength) ||
    !clubTypes.includes(type) ||
    !isText(category, clubCategoryMaxLength) ||
    !isText(description, clubDescriptionMaxLength) ||
    ![name, category, description].every(isSavableText)
  ) {
    return null;
  }
  return { name: name.trim(), type, category: category.trim(), description: description.trim() };
}

/** POST /api/v1/staff/clubs { name, type, category, description } */
export function createStaffClub(req, res, next) {
  const input = readClubInput(req.body);
  if (!input) {
    return fail(res, 400, 'Check the name, type, category and description.', 'invalidClub');
  }
  return runContentAction(req, res, next, {
    capability: 'clubs.create',
    targetType: 'club',
    reasonRequired: false,
    async apply(tx) {
      const club = await createClub(tx, input);
      if (!club) {
        throw new Refusal(409, 'Club name already taken', 'clubNameTaken');
      }
      return {
        targetId: String(club.id),
        after: club,
        body: { success: true, data: { club } },
      };
    },
  });
}
