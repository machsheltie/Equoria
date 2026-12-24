import { buyMaterial, MaterialPurchaseRefusedError } from '../services/materialPurchase.mjs';

/**
 * POST /crafting/materials/buy
 * Body: { material, quantity, have, price }, where `have` is the count and `price` the
 * price of one that the page was showing.
 */
export async function buyMaterialEndpoint(req, res, next) {
  const { material, quantity, have, price } = req.body;
  try {
    const data = await buyMaterial({ userId: req.user.id, material, quantity, have, price });
    return res.json({ success: true, message: 'Bought', data });
  } catch (error) {
    if (error instanceof MaterialPurchaseRefusedError) {
      return res
        .status(error.status)
        .json({ success: false, message: error.message, data: { code: error.code } });
    }
    return next(error);
  }
}
