/**
 * Tack Shop API client (Equoria-rfsml).
 *
 *   GET  /api/v1/tack-shop/inventory              → TackInventoryData
 *   POST /api/v1/tack-shop/purchase               → TackPurchaseResult
 *   POST /api/v1/tack-shop/unequip-decoration     → TackUnequipDecorationResult
 */

import { apiClient } from '../http/apiClient.js';

export interface TackItem {
  id: string;
  category:
    | 'saddle'
    | 'bridle'
    | 'halter'
    | 'saddlePad'
    | 'legWraps'
    | 'reins'
    | 'girth'
    | 'breastplate'
    | 'decorative';
  name: string;
  description: string;
  cost: number;
  /** What the item scores (saddles and bridles only); absent for Coming soon tack. */
  bonus?: string;
  /** True for tack that does not score yet (owner ruling 2026-10-23). */
  comingSoon?: boolean;
  tier: 'basic' | 'quality' | 'premium';
  disciplines: string[];
  /**
   * The shows where it adds points (competition disciplines, and
   * 'Conformation' for Conformation Shows); empty when it counts nowhere yet.
   * The shop's discipline filter lists it only under these (Equoria-szhht).
   */
  countsIn?: string[];
  icon?: string;
  image?: string;
  ageRestriction?: number;
  /**
   * True for looks items. Some are Parade decorations (they count only in
   * Parades); leg wraps, reins and breastplates are looks only everywhere.
   */
  isCosmetic?: boolean;
  /** Limited-use count (e.g. Glitter Spray is 1: one use on one horse) */
  limitedUse?: number;
}

export interface TackInventoryData {
  items: TackItem[];
  categories: Record<string, TackItem[]>;
  categoryDisplayNames?: Record<string, string>;
}

export interface TackPurchaseResult {
  item: TackItem;
  cost: number;
  remainingMoney: number;
  /** Set when this press had been paid before; nothing was charged now. */
  repeated?: boolean;
}

export interface TackUnequipDecorationResult {
  horse: { id: number; name: string; tack: Record<string, unknown> };
  removedItemId: string;
}

export const tackShopApi = {
  getInventory: () => apiClient.get<TackInventoryData>('/api/v1/tack-shop/inventory'),
  /** Buying puts the tack in the player's inventory; equipping happens elsewhere. */
  purchaseItem: (data: { itemId: string }, requestKey: string) =>
    apiClient.post<TackPurchaseResult>('/api/v1/tack-shop/purchase', data, {
      headers: { 'Idempotency-Key': requestKey },
    }),
  unequipDecoration: (data: { horseId: number; itemId: string }) =>
    apiClient.post<TackUnequipDecorationResult>('/api/v1/tack-shop/unequip-decoration', data),
};
