/**
 * Inventory API client (Equoria-rfsml).
 *
 *   GET  /api/v1/inventory         → InventoryData   (fetchWithAuth unwraps data.data)
 *   POST /api/v1/inventory/equip   → EquipResult
 *   POST /api/v1/inventory/unequip → UnequipResult
 *   POST /api/v1/inventory/apply-glitter-spray → the sprayed horse (Equoria-6y89o)
 */

import { apiClient } from '../http/apiClient.js';

export interface InventoryItem {
  id: string;
  itemId: string;
  category:
    | 'saddle'
    | 'bridle'
    | 'feed'
    | 'halter'
    | 'leadRope'
    | 'blanket'
    | 'breastplate'
    | 'decorative'
    | 'girth'
    | 'legWraps'
    | 'reins'
    | 'saddlePad';
  name: string;
  bonus?: string;
  /** True for tack that does not score yet (owner ruling 2026-10-23). */
  comingSoon?: boolean;
  quantity: number;
  equippedToHorseId?: number | null;
  equippedToHorseName?: string | null;
}

export interface InventoryData {
  items: InventoryItem[];
  total: number;
}

export interface EquipResult {
  items: InventoryItem[];
  equippedItem: InventoryItem;
}

export interface UnequipResult {
  items: InventoryItem[];
  unequippedItem: InventoryItem;
}

export const inventoryApi = {
  getInventory: () => apiClient.get<InventoryData>('/api/v1/inventory'),
  equipItem: (vars: { inventoryItemId: string; horseId: number }) =>
    apiClient.post<EquipResult>('/api/v1/inventory/equip', vars),
  unequipItem: (vars: { inventoryItemId: string }) =>
    apiClient.post<UnequipResult>('/api/v1/inventory/unequip', vars),
  /** Use one Glitter Spray on one horse; it lasts seven Eastern days (Q-DESK-486). */
  applyGlitterSpray: (vars: { inventoryItemId: string; horseId: number }) =>
    apiClient.post<unknown>('/api/v1/inventory/apply-glitter-spray', vars),
};
