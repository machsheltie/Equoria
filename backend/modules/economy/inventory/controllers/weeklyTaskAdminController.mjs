/**
 * Weekly task publishing for the Head Admin (Equoria-m1wpx, slice 5): the HTTP layer over
 * weeklyTaskPublishing.mjs. Every handler acts as the verified token subject; refusals
 * keep their authored message and a stable code.
 */
import logger from '../../../../utils/logger.mjs';
import {
  publishTheme,
  publishThemeWithWeeks,
  saveTheme,
  saveWeekSet,
  WeeklyTaskPublishingError,
} from '../services/weeklyTaskPublishing.mjs';
import { openParadesOfPublishedTheme } from '../services/themeParadePort.mjs';
import { readOptions, readTheme, readWeek } from '../services/weeklyTaskPublishingReads.mjs';

const actorOf = req => ({ id: req.user.id, role: req.user.role });

function answer(res, message, data) {
  return res.status(200).json({ success: true, message, data });
}

function handle(work) {
  return async (req, res, next) => {
    try {
      return await work(req, res);
    } catch (error) {
      if (error instanceof WeeklyTaskPublishingError) {
        logger.info(`[weeklyTaskAdmin] refused (${error.code}) for ${req.user?.id}`);
        return res
          .status(error.status)
          .json({ success: false, message: error.message, data: { code: error.code } });
      }
      return next(error);
    }
  };
}

export const getOptions = handle(async (req, res) =>
  answer(res, 'Options retrieved', readOptions()),
);

export const getTheme = handle(async (req, res) =>
  answer(res, 'Theme retrieved', await readTheme(req.params.monthKey)),
);

export const putTheme = handle(async (req, res) =>
  answer(
    res,
    'Theme saved',
    await openParadesOfPublishedTheme(
      await saveTheme({
        actor: actorOf(req),
        monthKey: req.params.monthKey,
        name: req.body.name,
        story: req.body.story,
        itemIds: req.body.itemIds,
        parades: req.body.parades,
        crafts: req.body.crafts,
      }),
    ),
  ),
);

export const postPublishTheme = handle(async (req, res) =>
  answer(
    res,
    'Theme published',
    await openParadesOfPublishedTheme(
      await publishTheme({ actor: actorOf(req), monthKey: req.params.monthKey }),
    ),
  ),
);

export const postPublishThemeWithWeeks = handle(async (req, res) =>
  answer(
    res,
    'Theme published with its weeks',
    await openParadesOfPublishedTheme(
      await publishThemeWithWeeks({
        actor: actorOf(req),
        monthKey: req.params.monthKey,
        weeks: req.body.weeks,
      }),
    ),
  ),
);

export const getWeek = handle(async (req, res) =>
  answer(res, 'Week retrieved', await readWeek(req.params.weekKey)),
);

export const putWeek = handle(async (req, res) =>
  answer(
    res,
    'Week saved',
    await saveWeekSet({
      actor: actorOf(req),
      weekKey: req.params.weekKey,
      rewardItemId: req.body.rewardItemId,
      tasks: req.body.tasks,
    }),
  ),
);
