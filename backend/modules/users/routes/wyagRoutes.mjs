/**
 * WhileYouWereGone Routes (Task 24-1)
 *
 * GET /api/v1/while-you-were-gone?since=<ISO-timestamp>
 *
 * A factory (Equoria-k219j): who may train is the training module's rule, which
 * this module cannot import, so backend/app/routers.mjs hands it in.
 */

import express from 'express';
import { getWhileYouWereGone } from '../controllers/wyagController.mjs';

/**
 * @param {{ trainingRefusalReason: Function, horseIdsWithTrainer: Function }} rules
 * @returns {import('express').Router}
 */
export function createWyagRoutes(rules) {
  if (
    typeof rules?.trainingRefusalReason !== 'function' ||
    typeof rules.horseIdsWithTrainer !== 'function'
  ) {
    throw new TypeError('createWyagRoutes needs trainingRefusalReason and horseIdsWithTrainer');
  }
  const router = express.Router();
  // Authentication is applied at the authRouter level in app.mjs
  router.get('/', (req, res) => getWhileYouWereGone(req, res, rules));
  return router;
}
