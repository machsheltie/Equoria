/**
 * Avatar routes (Equoria-e31ko.1; design draft R-01 to R-05).
 *
 * GET /api/v1/avatar/catalog  what can be chosen (only `ready: false` until the art lands)
 * GET /api/v1/avatar          her own avatar and wardrobe
 * PUT /api/v1/avatar          replace her avatar
 *
 * Authentication and CSRF are applied at the authRouter level (routers.mjs). No route
 * takes a player id: the player is always the signed-in one, so nobody can change or
 * read another player's stored document or wardrobe here. The 2 KB body cap runs ahead
 * of the global parser (app.mjs).
 */

import express from 'express';
import { profileRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { getOwnAvatar, saveAvatar } from '../services/avatarSaveService.mjs';
import { toClientCatalog } from '../rules/avatarCatalogView.mjs';

const router = express.Router();
router.use(profileRateLimiter);

const refusalStatus = { notOpen: 409, pieceGone: 409 };

router.get('/catalog', (req, res) => {
  res.status(200).json({ success: true, message: 'Avatar catalog', data: toClientCatalog() });
});

router.get('/', async (req, res, next) => {
  try {
    const data = await getOwnAvatar(req.user.id);
    res.status(200).json({ success: true, message: 'Avatar retrieved', data });
  } catch (error) {
    next(error);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const result = await saveAvatar(req.user.id, req.body);
    if (!result.ok) {
      return res
        .status(refusalStatus[result.reason] ?? 400)
        .json({ success: false, message: result.message });
    }
    return res
      .status(200)
      .json({ success: true, message: 'Avatar saved', data: { avatar: result.document } });
  } catch (error) {
    return next(error);
  }
});

export default router;
