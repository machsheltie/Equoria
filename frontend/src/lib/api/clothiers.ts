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
  /** EQ per piece (one flat price). */
  price: number;
  pieces: ClothiersPiece[];
}

export interface ClothiersPurchaseResult {
  item: string;
  color: string;
  cost: number;
  remainingMoney: number;
}

/**
 * What the server remembers a purchase by, so that a repeat of it is not charged again
 * (Equoria-e31ko.18). The page only ever sells a player her first copy of a piece in a color,
 * so the text is fixed: every press, tab and device of hers names that purchase alike. If a
 * bought piece can ever leave a wardrobe, buying it again will need another key.
 */
const firstPurchaseKey = (item: string, color: string) => `first:${item}:${color}`;

export const clothiersApi = {
  getStorefront: () => apiClient.get<ClothiersStorefront>('/api/v1/bridleway-clothiers/storefront'),
  purchase: (data: { item: string; color: string }, signal?: AbortSignal) =>
    apiClient.post<ClothiersPurchaseResult>('/api/v1/bridleway-clothiers/purchase', data, {
      headers: { 'Idempotency-Key': firstPurchaseKey(data.item, data.color) },
      signal,
    }),
};
