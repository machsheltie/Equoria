/**
 * Bridleway Clothiers storefront catalog (Equoria-e31ko.4; owner ruling Q-DESK-467;
 * avatar design draft X-04, D-06a).
 *
 * The one place that says what the Clothiers sells, in which colors and for how much.
 * What each piece IS (its slot, its authored name, its allowed colors, how it draws)
 * lives in the avatar catalog (backend/modules/users/rules/avatarCatalog.mjs, D-06);
 * this file holds only sale placement and price. The ids below are that catalog's
 * opaque item and color ids; the comment beside each says what it is. Players only
 * ever see the authored labels, which reach the browser from GET /avatar/catalog.
 *
 * Q-DESK-467: single pieces (show jacket, show shirt, breeches, tall boots, show
 * helmet, show gloves), in a handful of colors, one flat price like tack: 500 coins
 * each. Q-DESK-610: one purchase fits both the male and female rider.
 *
 * `onSale` is the release switch for the shop. A piece goes on sale only in the commit
 * that releases its art (avatar draft A-15, A-17c, X-03), and only while the dressing
 * room is open: the doctrine check scripts/doctrine-checks/check-avatar-assets.mjs
 * fails any row on sale whose piece or colors are not released, or while the avatar
 * catalog is not ready, so nothing un-drawable can be bought. No show-piece art exists
 * yet, so nothing is on sale.
 *
 * This file sits in a gameplay-walled module (R6): it names no cosmetic word outside
 * comments and imports nothing from the users module.
 */

/** Every Clothiers piece costs the same (Q-DESK-467). */
export const clothiersPrice = 500;

// Color ids (the avatar catalog's garment palette).
const white = 'ovrz2v';
const black = 'appst2';
const navy = 'c1b7gv';
const heatherGray = 'y84gp6';
const tan = 'kes1pz';
const chocolateBrown = 'z1pcrr';
const forestGreen = 'y644yq';
const paleBlue = 'plf2cg';
const palePink = '7favoy';

const piece = (item, colors, onSale = false) =>
  Object.freeze({ item, colors: Object.freeze(colors), onSale });

/** In the owner's order (X-04: pieces, price and order are locked). */
export const clothiersStorefront = Object.freeze({
  price: clothiersPrice,
  pieces: Object.freeze([
    piece('esw4af', [navy, black, forestGreen, heatherGray]), // show jacket
    piece('orw30n', [white, paleBlue, palePink]), // show shirt
    piece('w1eopf', [white, tan, heatherGray, navy]), // breeches
    piece('lnv66i', [black, chocolateBrown]), // tall boots
    piece('mgs5ct', [black, navy, chocolateBrown]), // show helmet
    piece('z8692f', [black, white, chocolateBrown]), // show gloves
  ]),
});

/** What the shop shows: the pieces on sale, each with its colors, and the price. */
export function storefrontView(storefront = clothiersStorefront) {
  return {
    price: storefront.price,
    pieces: storefront.pieces
      .filter(entry => entry.onSale === true)
      .map(entry => ({ item: entry.item, colors: [...entry.colors] })),
  };
}

/**
 * Why a piece and color cannot be bought here, or null when it can.
 * @returns {{status: number, message: string}|null}
 */
export function storefrontRefusal(storefront, item, color) {
  const entry = storefront.pieces.find(candidate => candidate.item === item);
  if (!entry || !entry.colors.includes(color)) {
    return { status: 404, message: "Bridleway Clothiers doesn't sell that piece." };
  }
  if (entry.onSale !== true) {
    return { status: 409, message: "That piece isn't on sale yet." };
  }
  return null;
}

const longestRequestKey = 100;

/**
 * Why a purchase key cannot be used, or null when it can. The key names one purchase, so a
 * repeat of it is recognized. A page from before the key must be reloaded. 428 because the
 * page reads 400, 404 and 409 as "not enough EQ" or "not on sale", which would be untrue.
 * @returns {{status: number, message: string}|null}
 */
export function requestKeyRefusal(requestKey) {
  if (typeof requestKey === 'string' && requestKey && requestKey.length <= longestRequestKey) {
    return null;
  }
  return { status: 428, message: 'Reload the page and try again.' };
}
