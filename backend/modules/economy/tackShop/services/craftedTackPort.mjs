/**
 * craftedTackPort.mjs (Equoria-szhht)
 *
 * Tack in a player's inventory is either a shop catalogue item or a crafted
 * item, whose definition is its crafting recipe. The crafting module imports
 * this module (labels and prices), so economy cannot import crafting back
 * without a cycle; the application layer (backend/app/routers.mjs) fills this
 * port with the crafting module's recipe lookup at start-up instead, as the
 * staff and horses ports are filled.
 *
 * Its use: effect text shown to the player always comes from the item's
 * definition, never from what was stored when it was bought or crafted, so a
 * Handcrafted Halter crafted while it was Coming soon shows its current
 * "+2 presentation in Conformation Shows" (owner ruling 2026-12-08, Q-DESK-530)
 * on the Inventory and Equip pages.
 */

import { allTackItems, tackEffectFields } from './tackInventory.mjs';

let craftedTackDefinition = null;

/**
 * Fill the port (once, at start-up).
 *
 * @param {(itemId: string) => object | null} lookup - The crafting recipe whose
 *   result is `itemId`, or null.
 */
export function registerCraftedTackDefinitions(lookup) {
  craftedTackDefinition = lookup;
}

/**
 * The crafting recipe that makes an item, or null for everything else: shop tack, event
 * tack, feed, or an item the game no longer knows. The World shop shelves take only what a
 * recipe makes (Equoria-8o83w.1), never by a record's `origin`, which a horse sale can lose.
 *
 * @param {unknown} itemId
 * @returns {object|null}
 */
export function craftedGoodDefinition(itemId) {
  if (typeof itemId !== 'string') {
    return null;
  }
  if (!craftedTackDefinition) {
    throw new Error('The crafted tack lookup was not registered at start-up');
  }
  return craftedTackDefinition(itemId) ?? null;
}

/**
 * The definition of an inventory item: its catalogue entry, else its crafting
 * recipe, else null (feed, or an item the game no longer knows).
 *
 * @param {unknown} itemId
 * @returns {object|null}
 */
export function tackItemDefinition(itemId) {
  if (typeof itemId !== 'string') {
    return null;
  }
  const catalogued = allTackItems().find(item => item.id === itemId);
  return catalogued ?? craftedGoodDefinition(itemId);
}

/**
 * The authored name of a tack item id (Equoria-67wi8, Equoria-6b1gi): its
 * catalogue name (legacy aliases and monthly-theme items included), else the
 * name its crafting recipe gives what it makes, else undefined. Players never
 * see a stored id (owner ruling 2026-10-23); a caller with no name shows its
 * own authored fallback. The horse page Tack tab and the inventory record for
 * displaced tack both read this.
 *
 * @param {unknown} itemId
 * @returns {string|undefined}
 */
export function authoredTackName(itemId) {
  const definition = tackItemDefinition(itemId);
  if (!definition) {
    return undefined;
  }
  // A recipe's own `name` is the recipe ("Basic Halter"); what it makes is `resultName`.
  return definition.resultName ?? definition.name;
}

/**
 * An inventory record with its definition's current effect fields in place of
 * the stored ones (tackEffectFields: `bonus` when it scores, `comingSoon` when it
 * does not yet). A record with no definition is returned unchanged.
 *
 * @param {object} record - A User.settings.inventory record.
 * @returns {object}
 */
export function withCurrentTackEffect(record) {
  const definition = tackItemDefinition(record?.itemId);
  if (!definition) {
    return record;
  }
  const { bonus: _bonus, comingSoon: _comingSoon, ...rest } = record;
  return { ...rest, ...tackEffectFields(definition) };
}
