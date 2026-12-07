/**
 * Player block and mute routes (Equoria-10fyr, owner ruling BF-09B-10) under
 * /api/v1/player-blocks. A signed-in player manages only their own list.
 *
 *   GET    /          the players I blocked or muted
 *   PUT    /:userId   { kind: 'block' | 'mute' }
 *   DELETE /:userId   unblock or unmute
 */

import express from 'express';
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  listPlayerBlocks,
  removePlayerBlock,
  setPlayerBlock,
} from '../controllers/playerBlockController.mjs';

const router = express.Router();
router.use(authenticateToken);

router.get('/', listPlayerBlocks);
router.put('/:userId', setPlayerBlock);
router.delete('/:userId', removePlayerBlock);

export default router;
