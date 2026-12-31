/**
 * The open theme shows for the Seasonal Events page (Equoria-4m2ca.9.1; Q-DESK-906 A, 582, 583).
 *
 * A theme show is listed from the row that opened it, while it takes entries, whichever month
 * that row belongs to: a set opened January 31 closes in February. Only the fields below leave
 * here: never an unopened row's, and never a row's winner or what was given.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameDateKey, gameMonthKey } from '../../../utils/gameTime.mjs';
import { materialOfThemeShow } from '../../crafting/index.mjs';
import { authoredTackName } from '../../economy/index.mjs';
import { isThemeShow } from '../rules/competitionRewards.mjs';
import { lastEntryOf } from './seasonalShowNews.mjs';

/**
 * @param {{ now?: Date }} [options]
 * @returns {Promise<Array<{ showId: number, name: string, themeName: string, showType: string,
 *   discipline: string, levelMin: number, levelMax: number, entryFee: number, prize: number,
 *   lastEntryDay: string, pieceName: string|null, materialName: string }>>} soonest close first;
 *   `lastEntryDay` is an Eastern 'YYYY-MM-DD'
 */
export async function getThemeShows({ now = new Date() } = {}) {
  const rows = await prisma.seasonalThemeShow.findMany({
    where: { show: { is: { status: 'open', closeDate: { gt: now } } } },
    select: {
      prizeItemId: true,
      theme: { select: { name: true } },
      show: {
        select: {
          id: true,
          name: true,
          showType: true,
          discipline: true,
          levelMin: true,
          levelMax: true,
          entryFee: true,
          prize: true,
          openDate: true,
          createdAt: true,
          closeDate: true,
          hostUserId: true,
          createdByUserId: true,
          createdByClubId: true,
          prestigeEventClass: true,
        },
      },
    },
    orderBy: [{ show: { closeDate: 'asc' } }, { show: { discipline: 'asc' } }, { id: 'asc' }],
  });

  // One read of the month's material for all the shows opened in it.
  const materials = new Map();
  const materialNameOf = async show => {
    const monthKey = gameMonthKey(show.openDate ?? show.createdAt);
    if (!materials.has(monthKey)) {
      materials.set(monthKey, (await materialOfThemeShow(prisma, show)).name);
    }
    return materials.get(monthKey);
  };

  const list = [];
  for (const { show, theme, prizeItemId } of rows) {
    if (!isThemeShow(show)) {
      continue;
    }
    list.push({
      showId: show.id,
      name: show.name,
      themeName: theme.name,
      showType: show.showType,
      discipline: show.discipline,
      levelMin: show.levelMin,
      levelMax: show.levelMax,
      entryFee: show.entryFee,
      prize: show.prize,
      lastEntryDay: gameDateKey(lastEntryOf(show.closeDate).lastEntryEnd.getTime() - 1),
      pieceName: (prizeItemId && authoredTackName(prizeItemId)) || null,
      materialName: await materialNameOf(show),
    });
  }
  return list;
}
