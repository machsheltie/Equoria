/** The key that names one press of Buy at the Leathersmith (Equoria-7apqc); see pressKey.ts. */

import type { CraftingMaterials } from '@/lib/api-client';
import { pressKeyFor, settlePressKey } from './pressKey';

type Material = keyof CraftingMaterials;

const pressOf = (material: Material, quantity: number) =>
  `material-purchase:${material}:${quantity}`;

/** The key of the unsettled press for this much of this material, or a new one. */
export const purchaseKeyFor = (material: Material, quantity: number): string =>
  pressKeyFor(pressOf(material, quantity));

/** The shop sold it: the next press is a purchase of its own. */
export const settlePurchaseKey = (material: Material, quantity: number): void =>
  settlePressKey(pressOf(material, quantity));
