/**
 * Crest routes (Equoria-e31ko.2; design draft CR-01 to CR-05).
 *
 * GET /api/v1/crest/catalog  what can be chosen (only `ready: false` until the art lands)
 * GET /api/v1/crest          her own crest
 * PUT /api/v1/crest          replace her crest
 *
 * Authentication and CSRF are applied at the authRouter level (routers.mjs). No route
 * takes a player id: the player is always the signed-in one, so nobody can change or
 * read another player's stored document here. The 2 KB body cap runs ahead of the
 * global parser (app.mjs).
 */

import express from 'express';
import { profileRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { getOwnCrest, saveCrest } from '../services/crestSaveService.mjs';
import { toClientCrestCatalog } from '../rules/crestCatalogView.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';

const router = express.Router();
router.use(profileRateLimiter);

const refusalStatus = { notOpen: 409 };

router.get('/catalog', (req, res) => {
  res.status(200).json({ success: true, message: 'Crest catalog', data: toClientCrestCatalog() });
});

router.get('/', async (req, res, next) => {
  try {
    const crest = await getOwnCrest(req.user.id);
    res.status(200).json({ success: true, message: 'Crest retrieved', data: { crest } });
  } catch (error) {
    next(error);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const result = await saveCrest(req.user.id, req.body);
    if (!result.ok) {
      return res
        .status(refusalStatus[result.reason] ?? 400)
        .json({ success: false, message: result.message });
    }
    return res.status(200).json({
      success: true,
      message: 'Crest saved',
      data: { crest: toPublicCrest(result.document) },
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
