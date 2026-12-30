/**
 * Weekly task publishing routes (Equoria-m1wpx, slice 5). Mounted on adminRouter at
 * /api/v1/admin/weekly-tasks, so authenticateToken, requireRole('admin'), the emailed
 * staff check-in and CSRF already apply. Only the Head Admin schedules seasonal content
 * (design E-07), so the owner gate is added here, as the other owner-only admin tools do.
 *
 *   GET  /options                   -> allowed task kinds (with wording) and usable tack pieces
 *   GET  /themes/:monthKey          -> a theme, its pieces and each week's stored set
 *   PUT  /themes/:monthKey          -> create or change a theme { name, story?, itemIds,
 *                                   parades?: { disciplines, entryFee },
 *                                   crafts?: [{ id?, name, details, startsOn, endsOn }] }
 *   POST /themes/:monthKey/publish  -> publish a draft theme
 *   POST /themes/:monthKey/publish-with-weeks -> publish a draft theme and create every week
 *                                   in one step { weeks: [{ weekKey, rewardItemId, tasks? }] }
 *   GET  /weeks/:weekKey            -> a week's stored set and the game's suggested tasks
 *   PUT  /weeks/:weekKey            -> create or replace a week's set { rewardItemId, tasks? }
 */
import express from 'express';
import { body, param, validationResult } from 'express-validator';
import { requireRole, requireStaffCheckin } from '../../../../middleware/auth.mjs';
import { allowOnlyBodyFields } from '../../../../middleware/bodyFieldAllowList.mjs';
import { isWeeklyTaskWeekKey } from '../../../events/index.mjs';
import {
  getOptions,
  getTheme,
  getWeek,
  postPublishTheme,
  postPublishThemeWithWeeks,
  putTheme,
  putWeek,
} from '../controllers/weeklyTaskAdminController.mjs';
import { isThemeMonthKey } from '../services/weeklyTaskPublishing.mjs';

const router = express.Router();

router.use(requireRole('owner'), requireStaffCheckin('owner'));

const invalid = (req, res, next) => {
  if (!validationResult(req).isEmpty()) {
    return res.status(400).json({ success: false, message: 'Invalid weekly task request' });
  }
  return next();
};

const monthParam = param('monthKey').custom(isThemeMonthKey);
const weekParam = param('weekKey').custom(isWeeklyTaskWeekKey);

router.get('/options', getOptions);
router.get('/themes/:monthKey', [monthParam, invalid], getTheme);
router.put(
  '/themes/:monthKey',
  allowOnlyBodyFields(['name', 'story', 'itemIds', 'parades', 'crafts']),
  [
    monthParam,
    body('name').isString(),
    body('story').optional({ values: 'null' }).isString(),
    body('itemIds').isArray(),
    body('parades').optional().isObject(),
    body('crafts').optional().isArray(),
    invalid,
  ],
  putTheme,
);
router.post('/themes/:monthKey/publish', [monthParam, invalid], postPublishTheme);
router.post(
  '/themes/:monthKey/publish-with-weeks',
  allowOnlyBodyFields(['weeks']),
  [monthParam, body('weeks').isArray(), invalid],
  postPublishThemeWithWeeks,
);

router.get('/weeks/:weekKey', [weekParam, invalid], getWeek);
router.put(
  '/weeks/:weekKey',
  allowOnlyBodyFields(['rewardItemId', 'tasks']),
  [weekParam, body('rewardItemId').isString(), body('tasks').optional().isArray(), invalid],
  putWeek,
);

export default router;
