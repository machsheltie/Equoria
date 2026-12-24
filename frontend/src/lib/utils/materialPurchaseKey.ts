/**
 * The key that names one press of Buy at the Leathersmith (Equoria-7apqc). The server
 * charges a key once, so pressing again after a lost answer must send the same key, and the
 * next purchase after that a new one. A key is therefore kept from the press until the shop
 * is known to have sold it, however long that takes; a refusal keeps it too, since nothing
 * was sold.
 *
 * Kept in session storage: it survives a reload, and each tab has its own, because the same
 * purchase in two tabs is two presses. Where storage is blocked it lasts as long as the page.
 */

import type { CraftingMaterials } from '@/lib/api-client';

type Material = keyof CraftingMaterials;

const nameOf = (material: Material, quantity: number) =>
  `equoria-material-purchase:${material}:${quantity}`;

const withoutStorage = new Map<string, string>();

/** The key of the unsettled press for this much of this material, or a new one. */
export function purchaseKeyFor(material: Material, quantity: number): string {
  const name = nameOf(material, quantity);
  let kept = withoutStorage.get(name) ?? null;
  try {
    kept ??= window.sessionStorage.getItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: the map below is all there is.
  }
  if (kept) return kept;
  const key = crypto.randomUUID();
  try {
    window.sessionStorage.setItem(name, key);
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the page remembers it instead.
    withoutStorage.set(name, key);
  }
  return key;
}

/** The shop sold it: the next press is a purchase of its own. */
export function settlePurchaseKey(material: Material, quantity: number): void {
  const name = nameOf(material, quantity);
  withoutStorage.delete(name);
  try {
    window.sessionStorage.removeItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no key to forget.
  }
}
