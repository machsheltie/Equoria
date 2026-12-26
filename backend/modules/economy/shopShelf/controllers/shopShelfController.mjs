import { listPiece, takeBackPiece } from '../services/shelfListing.mjs';
import { buyPiece } from '../services/shelfPurchase.mjs';
import { ShelfRefusedError } from '../services/shelfRules.mjs';
import { readShopShelves } from '../services/shelfView.mjs';

/** Answer with what `action` returns, or with the shelf's refusal and its code. */
const answerWith = action => async (req, res, next) => {
  try {
    return res.json({ success: true, data: await action(req.user.id, req.body ?? {}) });
  } catch (error) {
    if (error instanceof ShelfRefusedError) {
      return res
        .status(error.status)
        .json({ success: false, message: error.message, data: { code: error.code } });
    }
    return next(error);
  }
};

/** GET /shop-shelves/tack-shop */
export const getTackShopShelves = answerWith(viewerId =>
  readShopShelves({ shop: 'tackShop', viewerId }),
);

/** GET /shop-shelves/feed-shop */
export const getFeedShopShelves = answerWith(viewerId =>
  readShopShelves({ shop: 'feedShop', viewerId }),
);

/** POST /shop-shelves/list  { inventoryItemId, price }; a good with a set price needs no price */
export const listPieceEndpoint = answerWith((sellerId, { inventoryItemId, price }) =>
  listPiece({ sellerId, inventoryItemId, price }),
);

/** POST /shop-shelves/buy  { pieceId } */
export const buyPieceEndpoint = answerWith((buyerId, { pieceId }) =>
  buyPiece({ buyerId, pieceId }),
);

/** POST /shop-shelves/take-back  { pieceId } */
export const takeBackEndpoint = answerWith((sellerId, { pieceId }) =>
  takeBackPiece({ sellerId, pieceId }),
);
