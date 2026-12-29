/**
 * Crafting System API client (Equoria-rfsml).
 *
 * Owns the crafting endpoint wrappers and their response types. Uses the
 * shared transport from ../http/apiClient.
 */

import { apiClient } from '../http/apiClient.js';

export interface CraftingMaterials {
  leather: number;
  cloth: number;
  dye: number;
  metal: number;
  thread: number;
}

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  tier: number;
  cost: number;
  materials: CraftingMaterials;
  result: string;
  resultName: string;
  resultCategory: string;
  /** What the item scores (saddles, bridles and halters only). */
  bonus?: string;
  /** True for crafted items that do not score yet. */
  comingSoon?: boolean;
  isCosmetic: boolean;
  locked: boolean;
  affordable: boolean;
  deficit?: string;
  lockReason?: string;
  /** Locked only: how many more pieces of tack open it. Absent from an older server. */
  piecesToGo?: number;
}

export interface CraftedItem {
  id: string;
  itemId: string;
  category: string;
  name: string;
  bonus?: string;
  comingSoon?: boolean;
  isCosmetic: boolean;
  quantity: number;
  origin: 'crafted';
  craftedAt: string;
  equippedToHorseId: number | null;
  equippedToHorseName: string | null;
}

export interface CraftResult {
  /** Absent when the server answers a repeat of a press that already made its item. */
  item?: CraftedItem;
  remainingMaterials: CraftingMaterials;
  coinsSpent: number;
  newBalance: number;
}

/** The pieces of one themed material a player holds (Q-DESK-981 A). */
export interface ThemedPieces {
  material: string;
  name: string;
  quantity: number;
}

/** An ordinary item made from one themed material instead of the ordinary five. */
export interface ThemedRecipe {
  id: string;
  name: string;
  description: string;
  material: string;
  materialName: string;
  /** How many pieces it takes. */
  pieces: number;
  cost: number;
  locked: boolean;
  lockReason?: string;
  /** Locked only: how many more pieces of tack open it. Absent from an older server. */
  piecesToGo?: number;
  bonus?: string;
  comingSoon?: boolean;
}

export interface ThemedCraftResult extends CraftResult {
  remainingPieces: ThemedPieces;
}

/** One material the Leathersmith sells, and what one of it costs in EQ. */
export interface MaterialForSale {
  material: string;
  price: number;
}

export interface CraftingStock {
  materials: CraftingMaterials;
  workshopTier: number;
  /** Absent from an older server: nothing is on sale. */
  forSale?: MaterialForSale[];
  /** The themed materials held. Absent from an older server. */
  themed?: ThemedPieces[];
}

export interface MaterialPurchase {
  material: keyof CraftingMaterials;
  quantity: number;
  /** The count the player was shown; the server refuses a purchase when it is out of date. */
  have: number;
  /** The price of one shown on the button; the server refuses any other. */
  price: number;
}

export interface MaterialPurchaseResult {
  material: keyof CraftingMaterials;
  /** The new count. */
  have: number;
  remainingMoney: number;
}

export const craftingApi = {
  getMaterials: () => apiClient.get<CraftingStock>('/api/v1/crafting/materials'),

  /** `requestKey` names one press: the server does not charge a repeat of it again. */
  buyMaterial: (purchase: MaterialPurchase, requestKey: string) =>
    apiClient.post<MaterialPurchaseResult>('/api/v1/crafting/materials/buy', purchase, {
      headers: { 'Idempotency-Key': requestKey },
    }),

  getRecipes: () =>
    apiClient.get<{
      workshopTier: number;
      recipes: CraftingRecipe[];
      /** Only for the themed materials the player holds. Absent from an older server. */
      themedRecipes?: ThemedRecipe[];
    }>('/api/v1/crafting/recipes'),

  /** `requestKey` names one press: the server makes nothing again for a repeat of it. */
  craftItem: (recipeId: string, requestKey: string) =>
    apiClient.post<CraftResult>(
      '/api/v1/crafting/craft',
      { recipeId },
      { headers: { 'Idempotency-Key': requestKey } }
    ),

  /** `have` is the count the player was shown; the server refuses the craft when it is not. */
  craftThemedItem: (recipeId: string, have: number, requestKey: string) =>
    apiClient.post<ThemedCraftResult>(
      '/api/v1/crafting/craft',
      { recipeId, have },
      { headers: { 'Idempotency-Key': requestKey } }
    ),
};
