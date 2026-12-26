/**
 * Friends routes (Equoria-korit.1) under /api/v1/friends. A signed-in player sees and changes only
 * their own friends and requests. The other player goes by their exact username, because a public
 * profile does not show the account id.
 *
 *   GET    /                    my friends, the requests I received and the ones I made
 *   POST   /:username/ask       ask, or become friends if they already asked me
 *   POST   /:username/accept    say yes to their request
 *   POST   /:username/decline   say no; they are not told
 *   POST   /:username/withdraw  take my own request back
 *   DELETE /:username           end the friendship; they are not told
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import {
  acceptFriend,
  askFriend,
  declineFriend,
  deleteFriend,
  listFriends,
  withdrawFriend,
} from '../controllers/friendController.mjs';

const router = express.Router();
router.use(authenticateToken);

router.get('/', queryRateLimiter, listFriends);
router.post('/:username/ask', mutationRateLimiter, askFriend);
router.post('/:username/accept', mutationRateLimiter, acceptFriend);
router.post('/:username/decline', mutationRateLimiter, declineFriend);
router.post('/:username/withdraw', mutationRateLimiter, withdrawFriend);
router.delete('/:username', mutationRateLimiter, deleteFriend);

export default router;
