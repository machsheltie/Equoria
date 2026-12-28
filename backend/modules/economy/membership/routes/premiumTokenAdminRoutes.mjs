/**
 * The Owner's Premium Token gifts (Equoria-li9s4.2). Mounted on adminRouter at
 * /api/v1/admin/premium-tokens, so authenticateToken, requireRole('admin'), the emailed staff
 * check-in and CSRF already apply. Only the Owner gives tokens (Q-DESK-468), so that gate is here.
 *
 *   GET  /:userId                          -> the player's tokens and every gift
 *   POST /:userId/gifts                    -> give { tokens, lastGiftId }, with an Idempotency-Key
 *   POST /:userId/gifts/:entryId/take-back -> take one gift back, once
 */

import express from 'express';
import { requireRole, requireStaffCheckin } from '../../../../middleware/auth.mjs';
import { allowOnlyBodyFields } from '../../../../middleware/bodyFieldAllowList.mjs';
import {
  checkGift,
  getPlayerTokens,
  postGift,
  postTakeBack,
} from '../controllers/premiumTokenAdminController.mjs';

const router = express.Router();

router.use(requireRole('owner'), requireStaffCheckin('owner'));

router.get('/:userId', getPlayerTokens);
router.post('/:userId/gifts', allowOnlyBodyFields(['tokens', 'lastGiftId']), checkGift, postGift);
router.post('/:userId/gifts/:entryId/take-back', allowOnlyBodyFields([]), postTakeBack);

export default router;
