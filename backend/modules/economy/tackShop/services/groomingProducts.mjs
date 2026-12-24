/**
 * groomingProducts.mjs (economy / tackShop, Equoria-gfgdh)
 *
 * The four grooming products (owner ruling Q-DESK-975 A). Each treats one horse, for
 * the Eastern day it is used plus the next six, and fills part of the 10-point Items
 * part of Presentation in a Conformation Show. Parades and ridden shows do not read
 * them. A use is stored on the horse's tack document as
 * `tack.groomingProducts.<key> = { usedAt: <ISO instant> }`; the last day is worked
 * out from it, never stored.
 *
 * They are not worn, so they are not in `tackInventory`.
 */

import { gameDayIndex } from '../../../../utils/gameTime.mjs';

/** The four products: points in the Items part, and the line the horse's page shows. */
export const groomingProducts = Object.freeze(
  [
    { key: 'coatOil', itemId: 'coat-oil', name: 'Coat Oil', points: 4, line: 'Coat: gleaming' },
    {
      key: 'maneTailConditioner',
      itemId: 'mane-tail-conditioner',
      name: 'Mane and Tail Conditioner',
      points: 3,
      line: 'Mane and tail: silky',
    },
    {
      key: 'braidingBands',
      itemId: 'braiding-bands',
      name: 'Braiding Bands',
      points: 3,
      line: 'Mane: braided',
    },
    {
      key: 'whitener',
      itemId: 'whitener',
      name: 'Whitener',
      points: 3,
      line: 'Markings: bright white',
    },
  ].map(Object.freeze),
);

/** The day of use plus the next six. */
export const groomingProductWeekDays = 7;

/** The most the products give together. */
export const groomingProductPointsMax = 10;

/**
 * The Eastern game day a product was used, or null when there is no readable record.
 * @param {unknown} tack - Horse.tack
 * @param {string} key - a product key
 * @returns {number|null} a gameDayIndex
 */
function usedDayIndex(tack, key) {
  const usedAt =
    tack !== null && typeof tack === 'object' ? tack.groomingProducts?.[key]?.usedAt : null;
  if (typeof usedAt !== 'string') {
    return null;
  }
  const at = new Date(usedAt);
  return Number.isNaN(at.getTime()) ? null : gameDayIndex(at);
}

/**
 * The products active on a horse on one Eastern game day, and their points together.
 * Unreadable data counts as no product and never throws: a Conformation Show settles in
 * one transaction, so one bad record must not stop the whole show.
 * @param {unknown} tack - Horse.tack
 * @param {number} dayIndex - a gameDayIndex
 * @returns {{ points: number, products: string[] }} points 0..10; the active product keys
 */
export function groomingProductsOn(tack, dayIndex) {
  const active = groomingProducts.filter(({ key }) => {
    const used = usedDayIndex(tack, key);
    return used !== null && dayIndex >= used && dayIndex < used + groomingProductWeekDays;
  });
  return {
    points: Math.min(
      groomingProductPointsMax,
      active.reduce((sum, { points }) => sum + points, 0),
    ),
    products: active.map(({ key }) => key),
  };
}
