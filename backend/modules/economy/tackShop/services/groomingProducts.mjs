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
 *
 * Equoria-ool9i: the rules of using one. Pure: the caller hands in the tack document and
 * the time, and Horses says whether the horse has white markings (Economy cannot import it).
 */

import { isPlainObject, rewriteMatching } from '../../../../utils/copyOnWriteRewrite.mjs';
import {
  gameDateKey,
  gameDayIndex,
  gameTimeZone,
  startOfGameDayIndex,
} from '../../../../utils/gameTime.mjs';

/**
 * The four products: points in the Items part, the line the horse's page shows, and the
 * same look as the end of a sentence for the answer after Use.
 */
export const groomingProducts = Object.freeze(
  [
    {
      key: 'coatOil',
      itemId: 'coat-oil',
      name: 'Coat Oil',
      points: 4,
      line: 'Coat: gleaming',
      look: 'coat is gleaming',
    },
    {
      key: 'maneTailConditioner',
      itemId: 'mane-tail-conditioner',
      name: 'Mane and Tail Conditioner',
      points: 3,
      line: 'Mane and tail: silky',
      look: 'mane and tail are silky',
    },
    {
      key: 'braidingBands',
      itemId: 'braiding-bands',
      name: 'Braiding Bands',
      points: 3,
      line: 'Mane: braided',
      look: 'mane is braided',
    },
    {
      key: 'whitener',
      itemId: 'whitener',
      name: 'Whitener',
      points: 3,
      line: 'Markings: bright white',
      look: 'markings are bright white',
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

/**
 * The product an inventory item id names, or null.
 * @param {unknown} itemId
 * @returns {(typeof groomingProducts)[number]|null}
 */
export function groomingProductByItemId(itemId) {
  return groomingProducts.find(product => product.itemId === itemId) ?? null;
}

/** The start of the last Eastern day a product used on `dayIndex` counts. */
const lastDayStart = dayIndex => startOfGameDayIndex(dayIndex + groomingProductWeekDays - 1);

const dayWords = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  timeZone: gameTimeZone,
});

/**
 * The products active on a horse now, as its owner reads them. `lastDay` is an Eastern date
 * ("2027-01-03"), never an instant, which a browser elsewhere would show as another day.
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @returns {{ itemId: string, name: string, line: string, lastDay: string }[]}
 */
export function activeGroomingProducts(tack, now) {
  const active = groomingProductsOn(tack, gameDayIndex(now)).products;
  return groomingProducts
    .filter(({ key }) => active.includes(key))
    .map(({ key, itemId, name, line }) => ({
      itemId,
      name,
      line,
      lastDay: gameDateKey(lastDayStart(usedDayIndex(tack, key))),
    }));
}

/**
 * The lines of the products active on a horse now: all a visitor is told.
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @returns {string[]}
 */
export function groomingLines(tack, now) {
  return activeGroomingProducts(tack, now).map(({ line }) => line);
}

/**
 * Why a product cannot be used on a horse now, or null. Whitener's words are the same for
 * every horse without white markings, so they never hint at a pattern the horse carries.
 * @param {(typeof groomingProducts)[number]} product
 * @param {{ name: string, tack: unknown, hasWhiteMarkings: boolean }} horse
 * @param {Date} now
 * @returns {string|null}
 */
export function groomingProductRefusal(product, horse, now) {
  if (groomingProductsOn(horse.tack, gameDayIndex(now)).products.includes(product.key)) {
    const lastDay = dayWords.format(lastDayStart(usedDayIndex(horse.tack, product.key)));
    return `${product.name} is still working on ${horse.name}. It lasts through ${lastDay}.`;
  }
  if (product.key === 'whitener' && !horse.hasWhiteMarkings) {
    return `Whitener brightens white you can see on a horse, and ${horse.name} has none.`;
  }
  return null;
}

/**
 * The tack document after a product is used. Nothing else on it changes. The full instant
 * is written: a bare date would be read as UTC and count from the Eastern day before.
 * @param {unknown} tack - Horse.tack
 * @param {(typeof groomingProducts)[number]} product
 * @param {Date} now
 * @returns {object}
 */
export function withGroomingProduct(tack, product, now) {
  const base = isPlainObject(tack) ? tack : {};
  const used = isPlainObject(base.groomingProducts) ? base.groomingProducts : {};
  return {
    ...base,
    groomingProducts: { ...used, [product.key]: { usedAt: now.toISOString() } },
  };
}

/** The answer after Use: the look, and the last day it counts. */
export function groomingProductUsedWords(product, horseName, now) {
  const lastDay = dayWords.format(lastDayStart(gameDayIndex(now)));
  return `${horseName}'s ${product.look}. It counts in Conformation Shows judged through ${lastDay}.`;
}

const holdsStoredProducts = node =>
  isPlainObject(node.tack) && Object.hasOwn(node.tack, 'groomingProducts');

function withoutStoredProducts(node) {
  const { groomingProducts: _stored, ...tack } = node.tack;
  return { ...node, tack };
}

/**
 * `body` with the stored product record (keys and dates) taken out of every `tack` document,
 * at any depth. The input is never changed.
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutStoredGroomingProducts(body) {
  return rewriteMatching(body, holdsStoredProducts, withoutStoredProducts);
}
