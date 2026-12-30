/**
 * The Training Grounds reads (Equoria-dcpyc.10, Q-DESK-1215 A). Read only.
 *
 *   GET /api/v1/training-grounds            one page of the player's horses in one group
 *       ?group=ready|trained|noTrainer|ineligible &find= &entered=true|false &page=
 *   GET /api/v1/training-grounds/:horseId   one horse's training sheet
 *
 * Mounted by backend/app/routers.mjs on the authRouter (session + CSRF) under its own prefix.
 * The player is always the session's. Another player's horse answers 404. A session itself is
 * POST /training/train; the fee is on its button (useTrainAtShownFee), so none is sent here.
 */
import express from 'express';
import { requireOwnership } from '../../middleware/ownership.mjs';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import logger from '../../utils/logger.mjs';
import { getTrainingGrounds, getTrainingSheet, trainingGroups } from './trainingGroundsQuery.mjs';

const router = express.Router();
const longestSearch = 100;
const largestId = 2147483647;

const isWholeNumber = text =>
  typeof text === 'string' && /^[1-9]\d{0,9}$/.test(text) && Number(text) <= largestId;

/** The list's query, or null when it cannot be read. */
function readListQuery({ group = 'ready', find = '', entered = 'false', page = '1' }) {
  const readable =
    trainingGroups.includes(group) &&
    typeof find === 'string' &&
    find.length <= longestSearch &&
    ['true', 'false'].includes(entered) &&
    isWholeNumber(page);
  return readable ? { group, find, entered: entered === 'true', page: Number(page) } : null;
}

/** Answers with `read`'s data; null is a horse this player does not own. */
const answer = (name, read) => async (req, res) => {
  try {
    const data = await read(req);
    if (data === null) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, data });
  } catch (error) {
    logger.error(`[trainingGroundsRoutes GET ${name}] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

router.get(
  '/',
  queryRateLimiter,
  (req, res, next) => {
    req.trainingGroundsQuery = readListQuery(req.query);
    return req.trainingGroundsQuery
      ? next()
      : res.status(400).json({ success: false, message: 'Invalid search' });
  },
  answer('/', req => getTrainingGrounds(req.user.id, req.trainingGroundsQuery)),
);

router.get(
  '/:horseId',
  queryRateLimiter,
  (req, res, next) =>
    isWholeNumber(req.params.horseId)
      ? next()
      : res.status(400).json({ success: false, message: 'Invalid horse ID' }),
  requireOwnership('horse', { idParam: 'horseId' }),
  answer('/:horseId', req => getTrainingSheet(req.user.id, Number(req.params.horseId))),
);

export default router;
