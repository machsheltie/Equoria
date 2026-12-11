/**
 * Attire entries: the write seam for owned avatar attire (Equoria-e31ko.1; design
 * draft D-08, D-09).
 *
 * Every channel that gives a player a piece (Bridleway Clothiers, crafting, premium,
 * event prizes) calls `grantAttireEntryTx` inside its own transaction. Starter pieces
 * have no entry. Only the cosmetic files of the users module name the AttireEntry model.
 *
 * `grantAttireEntryTx` is a write seam: it resolves to `undefined`, its outcome
 * depends only on its arguments and the catalog (never on the player's avatar or
 * wardrobe), and a refusal is a fixed-message error that carries no id and must abort
 * the caller's whole transaction.
 */

import { randomInt } from 'node:crypto';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';

/** How a piece was acquired (D-08). */
export const attireOrigins = Object.freeze([
  'shop',
  'crafted',
  'premiumShop',
  'eventPrize',
  'weeklyReward',
  'ownerGrant',
]);

const idAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** `attire` followed by ten random lowercase letters or digits (D-08). */
export function newAttireEntryId() {
  let tail = '';
  for (let i = 0; i < 10; i += 1) {
    tail += idAlphabet[randomInt(idAlphabet.length)];
  }
  return `attire${tail}`;
}

/** Fixed message, no ids; deliberately not exported from the users barrel. */
export class AttireGrantRefusedError extends Error {
  constructor() {
    super("That piece can't be added to the wardrobe");
    this.name = 'AttireGrantRefusedError';
  }
}

/**
 * @param {object} tx the caller's Prisma transaction client
 * @param {object} grant
 * @param {string} grant.userId
 * @param {string} grant.itemId avatar catalog item id
 * @param {string} grant.color avatar catalog garment color id, allowed for the item
 * @param {string} grant.origin one of `attireOrigins`
 * @param {string|null} [grant.originRef] the record that granted it, when there is one
 * @param {object} [options]
 * @param {object} [options.catalog] the avatar catalog (tests pass a fixture; nothing in production does)
 * @returns {Promise<undefined>}
 */
export async function grantAttireEntryTx(
  tx,
  { userId, itemId, color, origin, originRef = null },
  { catalog = avatarCatalog } = {},
) {
  const item = catalog.items.find(entry => entry.id === itemId);
  const colorKnown = catalog.garmentColors.some(entry => entry.id === color);
  const valid =
    typeof userId === 'string' &&
    userId.length > 0 &&
    Boolean(item) &&
    colorKnown &&
    item.colors.includes(color) &&
    attireOrigins.includes(origin) &&
    (originRef === null || (typeof originRef === 'string' && originRef.length > 0));
  if (!valid) {
    throw new AttireGrantRefusedError();
  }
  await tx.attireEntry.create({
    data: { id: newAttireEntryId(), userId, itemId, color, origin, originRef },
  });
}
