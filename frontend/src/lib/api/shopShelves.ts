/**
 * World shop shelves API client (Equoria-8o83w.3): crafted goods players sell each other.
 *
 *   GET  /api/v1/shop-shelves/tack-shop  → ShopShelves
 *   POST /api/v1/shop-shelves/buy        { pieceId }
 *   POST /api/v1/shop-shelves/list       { inventoryItemId, price }
 *   POST /api/v1/shop-shelves/take-back  { pieceId }
 *
 * A listed piece never changes its price: one put back at another price is a new piece. So
 * the piece a request names is also the price the player saw.
 */

import { apiClient } from '../http/apiClient.js';

/** One piece on a shelf. Nothing says whose it is. */
export interface ShelfPiece {
  pieceId: string;
  price: number;
}

interface GoodWords {
  goodId: string;
  name: string;
  category: string;
  /** What it scores; absent for a good that adds nothing. */
  bonus?: string;
  comingSoon?: boolean;
}

/** A good someone has put on sale at least once; it stays when the last piece is sold. */
export interface ShelfGood extends GoodWords {
  description: string;
  /** Every piece on the shelf, the player's own included. */
  count: number;
  /** The cheapest piece that is not the player's, or null. */
  forSale: ShelfPiece | null;
  /** The player's own pieces, cheapest first, then the one listed first. */
  yours: ShelfPiece[];
  /** The player may put no more of this good on the shelf. */
  limitReached: boolean;
}

/** One piece in the player's inventory that this shop takes. */
export interface SellablePiece extends GoodWords {
  inventoryItemId: string;
  worn: boolean;
}

export interface ShopShelves {
  shelves: ShelfGood[];
  sellable: SellablePiece[];
}

const root = '/api/v1/shop-shelves';

export const shopShelvesApi = {
  getTackShop: (signal?: AbortSignal) =>
    apiClient.get<ShopShelves>(`${root}/tack-shop`, { signal }),
  buy: (data: { pieceId: string }, signal?: AbortSignal) =>
    apiClient.post<unknown>(`${root}/buy`, data, { signal }),
  list: (data: { inventoryItemId: string; price: number }, signal?: AbortSignal) =>
    apiClient.post<unknown>(`${root}/list`, data, { signal }),
  takeBack: (data: { pieceId: string }, signal?: AbortSignal) =>
    apiClient.post<unknown>(`${root}/take-back`, data, { signal }),
};
