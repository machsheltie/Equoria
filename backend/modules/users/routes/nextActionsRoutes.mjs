/**
 * NextActions Routes (Task 23-4)
 *
 * GET /api/v1/next-actions — returns prioritized action list for authenticated user
 *
 * A factory (Equoria-eb13w): the level a show asks for is the competition
 * module's rule, which this module cannot import, so backend/app/routers.mjs
 * hands it in.
 */

import express from 'express';
import { getNextActions } from '../controllers/nextActionsController.mjs';

/**
 * @param {{ horseLevelForShow: Function, horseLevelSelect: object }} levels
 * @returns {import('express').Router}
 */
export function createNextActionsRoutes(levels) {
  if (typeof levels?.horseLevelForShow !== 'function' || !levels.horseLevelSelect) {
    throw new TypeError('createNextActionsRoutes needs horseLevelForShow and horseLevelSelect');
  }
  const router = express.Router();
  // Authentication is applied at the authRouter level in app.mjs
  router.get('/', (req, res) => getNextActions(req, res, levels));
  return router;
}
