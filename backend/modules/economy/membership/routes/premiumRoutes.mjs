/**
 * The signed-in player's own Premium (Equoria-hoawb.3). Mounted on authRouter at /api/v1/premium.
 * It takes no player id, so it can answer only for the player who asks.
 *
 *   GET / -> { premium: null } or { premium: { levelName, endsAt, nextTokens } }
 */

import express from 'express';
import { getOwnPremium } from '../controllers/premiumController.mjs';

const router = express.Router();

router.get('/', getOwnPremium);

export default router;
