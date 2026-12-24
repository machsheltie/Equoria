/**
 * The inventory after one unit of the record at `index` is used: one fewer, or the record gone.
 * Shared by Glitter Spray and the grooming products (Equoria-7344q, Equoria-ool9i).
 *
 * @param {object[]} inventory - User.settings.inventory
 * @param {number} index
 * @returns {object[]}
 */
export function withoutOneItem(inventory, index) {
  const record = inventory[index];
  const quantity = Number.isInteger(record.quantity) ? record.quantity : 1;
  if (quantity > 1) {
    return inventory.map((r, i) => (i === index ? { ...r, quantity: quantity - 1 } : r));
  }
  return inventory.filter((_, i) => i !== index);
}
