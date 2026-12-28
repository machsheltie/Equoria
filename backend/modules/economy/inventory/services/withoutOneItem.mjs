/**
 * How many units an inventory record holds, and using one of them.
 * Shared by Glitter Spray, the grooming products, herbs and the World shop shelves
 * (Equoria-7344q, Equoria-ool9i, Equoria-pp0b6).
 */

/**
 * A record with no quantity field is one unit. Any other value than a whole number of 1 or
 * more holds nothing that can be used.
 *
 * @param {object} record - one entry of User.settings.inventory
 * @returns {number}
 */
export function usableUnits(record) {
  const { quantity } = record;
  if (quantity === undefined) {
    return 1;
  }
  return Number.isSafeInteger(quantity) && quantity >= 1 ? quantity : 0;
}

/**
 * The inventory after one unit of the record at `index` is used: one fewer, or the record gone.
 * The caller picks a record that `usableUnits` says holds one.
 *
 * @param {object[]} inventory - User.settings.inventory
 * @param {number} index
 * @returns {object[]}
 */
export function withoutOneItem(inventory, index) {
  const record = inventory[index];
  const quantity = usableUnits(record);
  if (quantity > 1) {
    return inventory.map((r, i) => (i === index ? { ...r, quantity: quantity - 1 } : r));
  }
  return inventory.filter((_, i) => i !== index);
}
