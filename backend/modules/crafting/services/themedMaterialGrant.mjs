/**
 * Giving a theme show's material to its top three (Equoria-hmm14.2, Q-DESK-981 A).
 *
 * The row is also the record of who won the place: the winner's theme piece is given from
 * `themeShow:<showId>:1` (Equoria-4m2ca.7), so the key, the player, the horse, the show and the
 * place must always be written. It has no link to the horse or the show and outlives both.
 */

import {
  materialByCode,
  materialOfMonth,
  themeShowMaterialCounts,
} from '../../../constants/themedMaterials.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

/** The one key of a theme show's place, whoever holds it and however it is settled. */
export const themeShowMaterialKey = (showId, placement) => `themeShow:${showId}:${placement}`;

/**
 * The material of the month the show opened in, Eastern time, however late it settles: the one
 * the month's theme names, or the month's own. The caller has decided that it is a theme show.
 *
 * @param {object} db - the settlement's transaction client, or the Prisma client for a page
 * @param {{ id: number, openDate: Date|null, createdAt?: Date }} show
 * @returns {Promise<{ code: string, name: string }>}
 */
export async function materialOfThemeShow(db, show) {
  // A show opens the moment it is created, so a row without an opening date has its creation date.
  const openedAt = show.openDate ?? show.createdAt;
  if (!openedAt) {
    throw new Error(`Show ${show.id}: no opening date to tell its month's material from`);
  }
  const monthKey = gameMonthKey(openedAt);
  const theme = await db.seasonalTheme.findUnique({
    where: { monthKey },
    select: { craftingMaterial: true },
  });
  return theme?.craftingMaterial
    ? materialByCode(theme.craftingMaterial)
    : materialOfMonth(monthKey);
}

/**
 * Give the holder of a theme show's place its pieces, on the settlement's own transaction, once
 * for the show and place. The caller has decided that the show is a theme show and holds the
 * player's User row lock.
 *
 * @param {object} tx - the settlement's transaction client
 * @param {{ show: { id: number, openDate: Date|null, createdAt?: Date }, userId: string,
 *   horseId: number, placement: number }} award - `userId`: the player who entered the horse
 * @returns {Promise<{ name: string, count: number }|null>} what was given now, or null (a place
 *   below third, or one that already has its pieces)
 */
export async function grantThemeShowMaterialTx(tx, { show, userId, horseId, placement }) {
  const quantity = themeShowMaterialCounts[placement - 1];
  if (!quantity) {
    return null;
  }
  const { code, name } = await materialOfThemeShow(tx, show);
  const { count: written } = await tx.craftingMaterialEntry.createMany({
    data: [
      {
        userId,
        material: code,
        quantity,
        source: 'themeShow',
        sourceKey: themeShowMaterialKey(show.id, placement),
        showId: show.id,
        horseId,
        placement,
      },
    ],
    skipDuplicates: true,
  });
  return written === 1 ? { name, count: quantity } : null;
}
