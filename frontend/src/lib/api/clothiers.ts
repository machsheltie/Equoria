/**
 * Bridleway Clothiers API client (Equoria-e31ko.4).
 *
 *   GET  /api/v1/bridleway-clothiers/storefront → ClothiersStorefront (only pieces on sale)
 *   POST /api/v1/bridleway-clothiers/purchase   → ClothiersPurchaseResult
 *
 * Pieces and colors arrive as opaque ids; their authored names come from the avatar
 * catalog (GET /api/v1/avatar/catalog), never from the shop.
 */

import { apiClient } from '../http/apiClient.js';

export interface ClothiersPiece {
  /** Avatar catalog item id. */
  item: string;
  /** Avatar catalog color ids the piece is sold in. */
  colors: string[];
}

export interface ClothiersStorefront {
  /** Coins per piece (one flat price). */
  price: number;
  pieces: ClothiersPiece[];
}

export interface ClothiersPurchaseResult {
  item: string;
  color: string;
  cost: number;
  remainingMoney: number;
}

export const clothiersApi = {
  getStorefront: () => apiClient.get<ClothiersStorefront>('/api/v1/bridleway-clothiers/storefront'),
  purchase: (data: { item: string; color: string }) =>
    apiClient.post<ClothiersPurchaseResult>('/api/v1/bridleway-clothiers/purchase', data),
};
