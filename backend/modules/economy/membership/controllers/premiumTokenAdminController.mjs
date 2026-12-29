/**
 * The Owner's Premium Token gifts (Equoria-li9s4.2): the HTTP layer over premiumTokenGifts.mjs.
 * The Owner is the verified token subject. A refusal carries its code: the page picks its own words
 * by it and never shows the message.
 */

import { maxPostgresInt } from '../../../../constants/postgresInt.mjs';
import logger from '../../../../utils/logger.mjs';
import { PremiumTokenRefusedError } from '../../services/premiumTokenLedgerService.mjs';
import { requestKeyRefusal } from '../../services/purchaseRepeat.mjs';
import {
  GiftsChangedError,
  givePremiumTokens,
  readPlayerTokens,
  takeBackPremiumTokens,
} from '../services/premiumTokenGifts.mjs';

const isDatabaseCount = value => Number.isInteger(value) && value >= 1 && value <= maxPostgresInt;

const refuse = (res, status, message, code) =>
  res.status(status).json({ success: false, message, data: { code } });

const handle = (message, work) => async (req, res, next) => {
  try {
    const data = await work(req, { id: req.user.id, role: req.user.role });
    return res.status(200).json({ success: true, message, data });
  } catch (error) {
    if (error instanceof PremiumTokenRefusedError || error instanceof GiftsChangedError) {
      logger.info(`[premiumTokenAdmin] refused (${error.code}) for ${req.user.id}`);
      return refuse(res, error.statusCode, error.message, error.code);
    }
    return next(error);
  }
};

/** An id no account can have is answered like an unknown one; the database would fail on some. */
function playerIdOf(req) {
  const { userId } = req.params;
  if (!/^[\w-]{1,64}$/.test(userId)) {
    throw new PremiumTokenRefusedError('playerNotFound');
  }
  return userId;
}

/** Only the id as the page got it, in plain digits: Number() alone would read "1e2" as entry 100. */
function entryIdOf(req) {
  const { entryId } = req.params;
  if (!/^[1-9]\d{0,9}$/.test(entryId) || !isDatabaseCount(Number(entryId))) {
    throw new PremiumTokenRefusedError('grantNotFound');
  }
  return Number(entryId);
}

/** A gift needs a whole number of tokens, the last gift the page shows, and an id of its own. */
export function checkGift(req, res, next) {
  const { tokens, lastGiftId } = req.body ?? {};
  if (!isDatabaseCount(tokens) || !(lastGiftId === null || isDatabaseCount(lastGiftId))) {
    return refuse(res, 400, 'Invalid Premium Token gift', 'invalidRequest');
  }
  const refusal = requestKeyRefusal(req.get('Idempotency-Key'));
  return refusal ? refuse(res, refusal.status, refusal.message, 'invalidRequest') : next();
}

export const getPlayerTokens = handle('Premium Tokens retrieved', req =>
  readPlayerTokens(playerIdOf(req)),
);

export const postGift = handle('Premium Tokens given', (req, actor) =>
  givePremiumTokens({
    actor,
    userId: playerIdOf(req),
    tokens: req.body.tokens,
    lastGiftId: req.body.lastGiftId,
    requestId: req.get('Idempotency-Key'),
  }),
);

export const postTakeBack = handle('Premium Tokens taken back', (req, actor) =>
  takeBackPremiumTokens({ actor, userId: playerIdOf(req), entryId: entryIdOf(req) }),
);
