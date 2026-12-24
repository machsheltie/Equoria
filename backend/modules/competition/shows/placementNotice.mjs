/**
 * The competitionPlacement notice of a top-three finish, shared by the ridden and the
 * Conformation settlements (moved from showExecutionService.mjs, Equoria-cjz1j.1).
 *
 * Equoria-o26xc / Equoria-pi4nk: sent AFTER the settlement has committed and wrapped in a
 * try/catch, because a notification failure must never undo a payout or stop a show. The
 * ordinals ('1st', '2nd', '3rd') are the payload shape the game's notices have always had.
 */

import logger from '../../../utils/logger.mjs';
import { createNotification } from '../../../utils/notificationService.mjs';
import { computePlacementAwards, paidPlaceCount } from '../rules/competitionRewards.mjs';

/**
 * @param {{ discipline: string, name: string }} show
 * @param {{ userId: string, horseId: number, horseName: string|null, placement: number,
 *   ageClass?: string, material?: { name: string, count: number }|null }} placing -
 *   `ageClass` is the class name players read, never its key; only a show judged in classes has
 *   one (Equoria-cao7n). `material` is the pieces a theme show gave for the place, by the name
 *   players read (Equoria-hmm14.2)
 * @param {number} prize - the coins the placing was really paid
 */
export async function announcePlacement(show, placing, prize) {
  const { userId, horseId, horseName, placement, ageClass, material } = placing;
  if (placement > paidPlaceCount) {
    return;
  }
  try {
    await createNotification(userId, 'competitionPlacement', {
      horseName,
      placement: computePlacementAwards(placement).ordinal,
      discipline: show.discipline,
      showName: show.name,
      prizeWon: prize,
      ...(ageClass ? { ageClass } : {}),
      ...(material ? { materialName: material.name, materialCount: material.count } : {}),
    });
  } catch (notifErr) {
    logger.error(
      `[placementNotice] Failed to create competitionPlacement notification for user ${userId} (horse ${horseId}): ${notifErr.message}`,
    );
  }
}
