/**
 * NextActions Routes (Task 23-4)
 *
 * GET /api/v1/next-actions — returns prioritized action list for authenticated user
 *
 * A factory (Equoria-eb13w): the level and the Prestige rank a show asks for, and when it takes
 * entries, are the competition module's rules, and who may train is the training module's
 * (Equoria-k219j). This module cannot import either, so backend/app/routers.mjs hands them in.
 */

import express from 'express';
import { getNextActions } from '../controllers/nextActionsController.mjs';

/**
 * @param {{ horseLevelForShow: Function, horseLevelSelect: object,
 *   overallConformationOrNull: Function,
 *   rankRuleOf: Function, showEventSelect: object, entryWindowWhere: Function,
 *   trainingRefusalReason: Function, horseIdsWithTrainer: Function }} rules
 * @returns {import('express').Router}
 */
export function createNextActionsRoutes(rules) {
  if (typeof rules?.horseLevelForShow !== 'function' || !rules.horseLevelSelect) {
    throw new TypeError('createNextActionsRoutes needs horseLevelForShow and horseLevelSelect');
  }
  if (typeof rules.overallConformationOrNull !== 'function') {
    throw new TypeError('createNextActionsRoutes needs overallConformationOrNull');
  }
  if (typeof rules.rankRuleOf !== 'function' || !rules.showEventSelect) {
    throw new TypeError('createNextActionsRoutes needs rankRuleOf and showEventSelect');
  }
  if (typeof rules.entryWindowWhere !== 'function') {
    throw new TypeError('createNextActionsRoutes needs entryWindowWhere');
  }
  if (
    typeof rules.trainingRefusalReason !== 'function' ||
    typeof rules.horseIdsWithTrainer !== 'function'
  ) {
    throw new TypeError(
      'createNextActionsRoutes needs trainingRefusalReason and horseIdsWithTrainer',
    );
  }
  const router = express.Router();
  // Authentication is applied at the authRouter level in app.mjs
  router.get('/', (req, res) => getNextActions(req, res, rules));
  return router;
}
