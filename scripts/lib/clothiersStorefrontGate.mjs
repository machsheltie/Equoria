// Bridleway Clothiers storefront gate (Equoria-e31ko.4; avatar design draft X-04, X-03,
// D-13, A-17c). The storefront (backend/modules/economy/clothiers/services/
// clothiersStorefront.mjs) may sell only what the avatar catalog can draw, and the shop
// sits behind the R6 firewall, so it cannot ask the catalog at run time. This check
// joins the two at commit time instead; check-avatar-assets.mjs runs it.
//
// Fails when:
//   - the price is not a positive whole number of coins;
//   - a storefront piece is not an avatar catalog item, or is a free starter piece;
//   - a piece is listed twice, or has no colors, or lists a color twice;
//   - a listed color is not one the item comes in;
//   - a piece is on sale while the catalog is not ready, the item or any of its listed
//     colors is not released, or the item is retired.

/**
 * @param {{catalog: object, storefront: {price: number, pieces: Array<{item: string, colors: string[], onSale: boolean}>}}} input
 * @returns {string[]} one message per violation
 */
export function checkClothiersStorefront({ catalog, storefront }) {
  const violations = [];
  if (!Number.isInteger(storefront.price) || storefront.price <= 0) {
    violations.push(`clothiers: price ${storefront.price} is not a positive whole number of coins`);
  }
  const seen = new Set();
  for (const piece of storefront.pieces) {
    const where = `clothiers piece ${piece.item}`;
    if (seen.has(piece.item)) {
      violations.push(`${where} is listed twice`);
    }
    seen.add(piece.item);
    const item = catalog.items.find((entry) => entry.id === piece.item);
    if (!item) {
      violations.push(`${where} is not an avatar catalog item`);
      continue;
    }
    if (catalog.starterItems.includes(item.id)) {
      violations.push(`${where} is a free starter piece and cannot be sold`);
    }
    if (piece.colors.length === 0) {
      violations.push(`${where} has no colors`);
    }
    if (new Set(piece.colors).size !== piece.colors.length) {
      violations.push(`${where} lists a color twice`);
    }
    for (const color of piece.colors) {
      if (!item.colors.includes(color)) {
        violations.push(`${where} lists color ${color}, which the item does not come in`);
      }
    }
    if (piece.onSale !== true) {
      continue;
    }
    if (catalog.ready !== true) {
      violations.push(`${where} is on sale while the avatar catalog is not ready`);
    }
    if (item.released !== true || item.retired === true) {
      violations.push(`${where} is on sale but the item is not released`);
    }
    for (const color of piece.colors) {
      const option = catalog.garmentColors.find((entry) => entry.id === color);
      if (!option || option.released !== true || option.retired === true) {
        violations.push(`${where} is on sale but color ${color} is not released`);
      }
    }
  }
  return violations;
}
