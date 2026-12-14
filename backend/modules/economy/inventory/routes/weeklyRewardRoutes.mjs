/**
 * Weekly task and reward routes (Equoria-m1wpx, slice 3). Mounted on authRouter at
 * /weekly-tasks, so every route here sits behind authenticateToken, CSRF for POST and
 * the global security pipeline. There is no admin publishing here.
 *
 * Path summary:
 *   GET  /        -> this week's tasks, progress and reward (optional ?weekKey=)
 *   POST /claim   -> claim a week's reward (once; retries return the same claim)
 */
import express from 'express';
import { body, query, validationResult } from 'express-validator';
import logger from '../../../../utils/logger.mjs';
import { financialRateLimiter } from '../../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { isWeeklyTaskWeekKey } from '../../../events/index.mjs';
import { getWeeklyTasks, claimWeeklyTasksReward } from '../controllers/weeklyRewardController.mjs';

const router = express.Router();

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn(`[weeklyRewardRoutes] Validation errors: ${JSON.stringify(errors.array())}`);
    return res
      .status(400)
      .json({ success: false, message: 'Validation failed', errors: errors.array() });
  }
  return next();
};

const weekKeyRule = field =>
  field
    .isString()
    .bail()
    .custom(isWeeklyTaskWeekKey)
    .withMessage('weekKey must be the Monday of a week, as YYYY-MM-DD');

router.get('/', [weekKeyRule(query('weekKey').optional()), handleValidationErrors], getWeeklyTasks);

router.post(
  '/claim',
  financialRateLimiter,
  [weekKeyRule(body('weekKey')), handleValidationErrors],
  claimWeeklyTasksReward,
);

export default router;
