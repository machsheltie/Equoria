/**
 * What a horse's owner can use on it (Equoria-crjaj.1, owner rulings Q-DESK-975 A and
 * Q-DESK-1135 A). It composes Economy (the inventory and the rules of the four products),
 * Horses (whether white shows) and Competition (when a Conformation Show is judged), so it
 * lives above the domain modules.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import {
  activeGroomingProducts,
  groomingLastDayIfUsedOn,
  groomingProductRefusal,
  groomingProducts,
  usableUnits,
} from '../../modules/economy/index.mjs';
import { showsWhite } from '../../modules/horses/index.mjs';
import { scheduledRunDayIndex } from '../../modules/competition/index.mjs';
import { gameDateKey, startOfGameDayIndex } from '../../utils/gameTime.mjs';

/** The Eastern dates this horse's open Conformation Shows are judged, each once, in order. */
async function conformationShowDays(horseId) {
  const entries = await prisma.showEntry.findMany({
    where: { horseId, show: { showType: 'conformation', status: 'open' } },
    select: { show: { select: { closeDate: true } } },
  });
  const days = entries
    .filter(({ show }) => show.closeDate !== null)
    .map(({ show }) => gameDateKey(startOfGameDayIndex(scheduledRunDayIndex(show.closeDate))));
  return [...new Set(days)].sort();
}

/**
 * The four products for one horse, in catalogue order. No gene, flag or point is sent.
 *
 * @param {{ userId: string, horse: object, now?: Date }} request `horse` is the owner's whole row
 */
export async function getHorseGroomingProducts({ userId, horse, now = new Date() }) {
  const [owner, showsJudgedOn] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { settings: true } }),
    conformationShowDays(horse.id),
  ]);
  const inventory = Array.isArray(owner?.settings?.inventory) ? owner.settings.inventory : [];
  const active = activeGroomingProducts(horse.tack, now);
  const facts = { name: horse.name, tack: horse.tack, hasWhiteMarkings: showsWhite(horse) };

  return {
    lastDayIfUsedToday: groomingLastDayIfUsedOn(now),
    products: groomingProducts.map(product => {
      const held = inventory.filter(
        record => record?.itemId === product.itemId && usableUnits(record) > 0,
      );
      return {
        itemId: product.itemId,
        name: product.name,
        line: product.line,
        count: held.reduce((sum, record) => sum + usableUnits(record), 0),
        inventoryItemId: held[0]?.id ?? null,
        lastDay: active.find(({ itemId }) => itemId === product.itemId)?.lastDay ?? null,
        refusal: groomingProductRefusal(product, facts, now),
      };
    }),
    showsJudgedOn,
  };
}
