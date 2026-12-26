import { PriceChangedError, requestKeyRefusal, sendPriceChanged } from '../../economy/index.mjs';
import {
  gatherPlants,
  HerbalistRefusedError,
  makeHerb,
  readHerbalist,
} from '../services/herbalist.mjs';

/** Answer with what `action` returns, or with the refusal, its code and the plants held. */
const answerWith = action => async (req, res, next) => {
  try {
    return res.json({ success: true, ...(await action(req)) });
  } catch (error) {
    if (error instanceof PriceChangedError) {
      return sendPriceChanged(res, error);
    }
    if (error instanceof HerbalistRefusedError) {
      const { status, message, code, plants } = error;
      return res
        .status(status)
        .json({ success: false, message, data: { code, ...(plants ? { plants } : {}) } });
    }
    return next(error);
  }
};

/** GET /herbalist */
export const getHerbalist = answerWith(async req => ({ data: await readHerbalist(req.user.id) }));

/** POST /herbalist/gather */
export const gatherEndpoint = answerWith(async req => ({ data: await gatherPlants(req.user.id) }));

const make = answerWith(async req => {
  const { itemId, have, price } = req.body ?? {};
  const { name, ...data } = await makeHerb({
    userId: req.user.id,
    itemId,
    have,
    price,
    requestKey: req.get('Idempotency-Key'),
  });
  return { message: `You made ${name}!`, data };
});

/**
 * POST /herbalist/make  { itemId, have, price }, where `have` is the count of each of the herb's
 * plants and `price` the fee that the page was showing.
 * Header: Idempotency-Key names one press of Make, so that a repeat of it makes nothing again.
 */
export function makeEndpoint(req, res, next) {
  const requestKey = req.get('Idempotency-Key');
  const refusal = requestKey === undefined ? null : requestKeyRefusal(requestKey);
  if (refusal) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  return make(req, res, next);
}
