import { requestKeyRefusal } from '../../economy/index.mjs';
import { buyMaterial, MaterialPurchaseRefusedError } from '../services/materialPurchase.mjs';

/**
 * POST /crafting/materials/buy
 * Body: { material, quantity, have, price }, where `have` is the count and `price` the
 * price of one that the page was showing.
 * Header: Idempotency-Key names one press of Buy, so that a repeat of it is not charged
 * again. A page from before the key sends none; `have` still refuses its plain repeats.
 */
export async function buyMaterialEndpoint(req, res, next) {
  const { material, quantity, have, price } = req.body;
  const requestKey = req.get('Idempotency-Key');
  const refusal = requestKey === undefined ? null : requestKeyRefusal(requestKey);
  if (refusal) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  try {
    const data = await buyMaterial({
      userId: req.user.id,
      material,
      quantity,
      have,
      price,
      requestKey,
    });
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
