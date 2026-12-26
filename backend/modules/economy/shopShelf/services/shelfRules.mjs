/**
 * What the World shop shelves take, at what price, and how they refuse (Equoria-8o83w.1, .2,
 * Equoria-t4ekc.2).
 */

/** The most pieces of one good a player may have on its shelf (Q-DESK-998 A). */
export const shelfLimit = 20;

/** The prices a player may name, in whole EQ (Q-DESK-996 A). An herb's price is set, not named. */
const lowestPrice = 1;
const highestPrice = 9_999_999;

const refusals = Object.freeze({
  priceOutOfRange: { status: 400, message: 'Name a whole price from 1 to 9,999,999 EQ.' },
  goodGone: { status: 404, message: "That piece isn't in your inventory any more." },
  notTakenHere: { status: 400, message: "The shops don't take this piece." },
  pieceWorn: { status: 409, message: 'A horse is wearing this. Take it off first.' },
  shelfFull: { status: 409, message: `You already have ${shelfLimit} of these on the shelf.` },
  pieceGone: { status: 409, message: "That one isn't on the shelf any more." },
  ownPiece: { status: 400, message: 'That one is yours.' },
  insufficientFunds: { status: 400, message: 'Not enough EQ for this piece.' },
});

/** A request the shelf turns down; nothing changed. `message` is for the player. */
export class ShelfRefusedError extends Error {
  /** @param {keyof typeof refusals} code */
  constructor(code) {
    super(refusals[code].message);
    this.name = 'ShelfRefusedError';
    this.code = code;
    this.status = refusals[code].status;
  }
}

/** A number, never the text "300": the request's own value is what gets stored. */
export function isShelfPrice(price) {
  return Number.isInteger(price) && price >= lowestPrice && price <= highestPrice;
}

const uuidShape = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The shape of a piece's id. Some other text (a NUL character) the database will not even read. */
export function isPieceId(value) {
  return typeof value === 'string' && uuidShape.test(value);
}

/**
 * The one shop that sells a good, or null when no shop takes it. A recipe that names no shop is
 * not taken, and one with a rarity never is (Q-DESK-955 A).
 *
 * @param {object|null} recipe what the good is (shelfGoodDefinition)
 * @returns {string|null}
 */
export function homeShopOf(recipe) {
  return (recipe?.rarity ?? null) === null ? (recipe?.homeShop ?? null) : null;
}

/** The shops as the player reads them; the key is a recipe's `homeShop`. */
const shopNames = Object.freeze({ tackShop: 'Tack Shop', feedShop: 'Feed Shop' });

/**
 * The name of the shop that sells a good, for the player.
 *
 * @param {object} recipe a recipe whose good a shop takes (homeShopOf)
 */
export const homeShopNameOf = recipe => shopNames[homeShopOf(recipe)];

/** On a horse, by the same reading the Inventory's own Unequip uses. */
export function isWorn(record) {
  return Boolean(record.equippedToHorseId);
}
