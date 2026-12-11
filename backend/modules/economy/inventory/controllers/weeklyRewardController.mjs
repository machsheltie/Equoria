/**
 * Weekly tasks and reward: the player's own week and claim (Equoria-m1wpx, slice 3).
 *
 * GET  /api/v1/weekly-tasks[?weekKey=YYYY-MM-DD] -> this week's tasks, progress and reward,
 *                                                    and the weeks the player is owed (claim each
 *                                                    by its weekKey through the claim route)
 * POST /api/v1/weekly-tasks/claim { weekKey }    -> claim that week's reward
 *
 * The acting player is always the verified token subject, never a body or query value.
 * Answers use authored labels only: no task kinds, item ids or claim ids reach a player.
 */
import logger from '../../../../utils/logger.mjs';
import { currentWeeklyTaskWeek, weeklyTaskWeekBounds } from '../../../events/index.mjs';
import {
  claimWeeklyReward,
  getWeeklyRewardView,
  listOwedWeeklyRewards,
  WeeklyRewardRefusedError,
} from '../services/weeklyRewardClaim.mjs';

const refusalStatus = Object.freeze({
  noWeek: 404,
  notPublished: 404,
  notUnlocked: 409,
  closed: 409,
});

/** The Monday key of the week before `weekKey` (the week whose reward may still be open). */
const previousWeekKeyOf = weekKey => {
  const { startsAt } = weeklyTaskWeekBounds(weekKey);
  return currentWeeklyTaskWeek(new Date(startsAt.getTime() - 12 * 60 * 60 * 1000)).weekKey;
};

/** GET /weekly-tasks */
export async function getWeeklyTasks(req, res, next) {
  try {
    const now = new Date();
    const weekKey = req.query.weekKey ?? currentWeeklyTaskWeek(now).weekKey;
    const view = await getWeeklyRewardView({ userId: req.user.id, weekKey, now });
    const owedWeeks = await listOwedWeeklyRewards({ userId: req.user.id });
    return res.status(200).json({
      success: true,
      message: view ? 'Weekly tasks retrieved' : 'No tasks are set for that week',
      data: {
        available: Boolean(view),
        weekKey,
        previousWeekKey: previousWeekKeyOf(weekKey),
        week: view,
        owedWeeks,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/** POST /weekly-tasks/claim */
export async function claimWeeklyTasksReward(req, res, next) {
  try {
    const result = await claimWeeklyReward({ userId: req.user.id, weekKey: req.body.weekKey });
    return res.status(200).json({
      success: true,
      message: result.alreadyClaimed
        ? 'You have already claimed this week’s reward'
        : 'Reward claimed',
      data: { alreadyClaimed: result.alreadyClaimed, week: result.week },
    });
  } catch (error) {
    if (error instanceof WeeklyRewardRefusedError) {
      logger.info(`[weeklyRewardController] claim refused (${error.code}) for user ${req.user.id}`);
      return res
        .status(refusalStatus[error.code] ?? 409)
        .json({ success: false, message: error.message, data: { code: error.code } });
    }
    return next(error);
  }
}
