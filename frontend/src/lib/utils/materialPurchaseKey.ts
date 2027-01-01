/** The key that names one press of Buy at the Leathersmith (Equoria-7apqc); see pressKey.ts. */

import type { CraftingMaterials } from '@/lib/api-client';
import { isPressKeyFromBefore, pressKeyFor, settlePressKey } from './pressKey';

type Material = keyof CraftingMaterials;

const pressOf = (material: Material, quantity: number) =>
  `material-purchase:${material}:${quantity}`;

/** Whether that key was kept from before this page was loaded; ask before purchaseKeyFor. */
export const isPurchaseKeyFromBefore = (
  material: Material,
  quantity: number,
  player: string | null
): boolean => isPressKeyFromBefore(pressOf(material, quantity), player);

/** The key of the unsettled press for this much of this material, or a new one. */
export const purchaseKeyFor = (
  material: Material,
  quantity: number,
  player: string | null = null
): string => pressKeyFor(pressOf(material, quantity), player);

/** The shop sold the press that carried `sentKey`: the next press is a purchase of its own. */
export const settlePurchaseKey = (
  material: Material,
  quantity: number,
  player: string | null,
  sentKey: string
): void => settlePressKey(pressOf(material, quantity), player, sentKey);
