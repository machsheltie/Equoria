/**
 * Crest routes (Equoria-e31ko.2; design draft CR-01 to CR-05).
 *
 * GET /api/v1/crest/catalog  what can be chosen (only `ready: false` until the art lands)
 * GET /api/v1/crest          her own crest
 * PUT /api/v1/crest          replace her crest
 * PUT /api/v1/crest/clubs/:clubId  replace a club's crest, by its president only
 *                            (Equoria-0npnn.1; Q-DESK-914)
 *
 * Authentication and CSRF are applied at the authRouter level (routers.mjs). No route
 * takes a player id: the player is always the signed-in one, so nobody can change or
 * read another player's stored document here. The 2 KB body cap runs ahead of the
 * global parser (app.mjs).
 */

import express from 'express';
import { param, validationResult } from 'express-validator';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { profileRateLimiter } from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { saveClubCrest } from '../services/clubCrestService.mjs';
import { getOwnCrest, saveCrest } from '../services/crestSaveService.mjs';
import { toClientCrestCatalog } from '../rules/crestCatalogView.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';

const router = express.Router();
router.use(profileRateLimiter);

const refusalStatus = { notOpen: 409, notPresident: 403 };

/** Answer a save: the saved crest as everyone sees it, or the refusal's own status and words. */
function answerSave(res, result) {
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
}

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
    return answerSave(res, await saveCrest(req.user.id, req.body));
  } catch (error) {
    return next(error);
  }
});

router.put(
  '/clubs/:clubId',
  param('clubId').isInt({ min: 1, max: maxPostgresInt }).toInt(),
  async (req, res, next) => {
    if (!validationResult(req).isEmpty()) {
      return res.status(400).json({ success: false, message: "That club can't be found" });
    }
    try {
      return answerSave(res, await saveClubCrest(req.params.clubId, req.user.id, req.body));
    } catch (error) {
      return next(error);
    }
  },
);

export default router;
