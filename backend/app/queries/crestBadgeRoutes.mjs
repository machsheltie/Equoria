/**
 * Crest badges for other players' names (Equoria-e31ko.2; owner ruling Q-DESK-566; design
 * draft CR-14).
 *
 * GET /api/v1/crest-badges/players?userIds=a,b,c
 *   `{ crests: { [userId]: crest | null } }` for ids the calling page already holds (a
 *   leaderboard's owner ids). The answer is `toPublicCrest` output only, and `null` alike
 *   for "no crest" and "no such player".
 *
 * GET /api/v1/crest-badges/show/:showId
 *   `{ crests: { [resultId]: { entrantName, crest } } }` beside a settled show's results
 *   (CR-13). The browser sends no result ids; any query key is refused.
 * GET /api/v1/crest-badges/horse/:horseId?page&limit
 *   `{ crests: { [showId]: { entrantName, crest } } }` for one page of her own horse's
 *   show history (CR-13); owner-only, 404 for anyone else.
 * GET /api/v1/crest-badges/hall-of-fame
 *   `{ crests: { [horseId]: { ownerName, crest } } }` for the Hall of Fame page's own
 *   horses (CR-15); any query key is refused.
 *
 * Mounted by backend/app/routers.mjs on the authRouter (session + CSRF) under its own
 * literal prefix, so it never collides with `/crest`. The `users` module never learns
 * which screen asks. Every refusal is a 400 with an authored message and a camelCase
 * code, and reads nothing. Input is checked in this order, before any read:
 *   1. raw query string at most 8,192 characters   (badgeQueryTooLong)
 *   2. exactly one own key, `userIds`, a string     (badgeQueryShape)
 *   3. decoded string at most 3,699 characters and 99 commas (badgeTooManyIds)
 *   4. each entry a canonical lowercase UUID        (badgeIdInvalid)
 * Step 2 runs before anything splits the value, because the extended query parser turns
 * repeated keys, `userIds[]=` and `userIds[x]=` into arrays and objects.
 */

import express from 'express';
import { queryRateLimiter } from '../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { requireOwnership } from '../../middleware/ownership.mjs';
import { maxPostgresInt } from '../../constants/postgresInt.mjs';
import logger from '../../utils/logger.mjs';
import { parsePaginationParams } from '../../utils/paginationHelper.mjs';
import { getPublicCrests } from '../../modules/users/index.mjs';
import { getHallOfFameCrests } from './crestHallOfFameBadgesQuery.mjs';
import { getHorseHistoryCrests, getShowResultCrests } from './crestResultBadgesQuery.mjs';

const router = express.Router();
router.use(queryRateLimiter);

const rawQueryMaxLength = 8192;
const decodedMaxLength = 3699; // 100 x 36 + 99 commas
const decodedMaxCommas = 99;
const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const refusals = Object.freeze({
  badgeQueryTooLong: 'That request is too long',
  badgeQueryShape: "That request can't be read",
  badgeTooManyIds: 'Too many players in one request',
  badgeIdInvalid: "That request names a player in a way we can't read",
  badgeScopeInvalid: "That request names a page we can't read",
});

const refuse = (res, code) =>
  res.status(400).json({ success: false, message: refusals[code], code });

/** @returns {{ids: string[]}|{code: string}} */
export function readBadgeUserIds(req) {
  const original = req.originalUrl ?? '';
  const questionMark = original.indexOf('?');
  const rawQuery = questionMark === -1 ? '' : original.slice(questionMark + 1);
  if (rawQuery.length > rawQueryMaxLength) {
    return { code: 'badgeQueryTooLong' };
  }
  const keys = Object.keys(req.query);
  if (keys.length !== 1 || keys[0] !== 'userIds' || typeof req.query.userIds !== 'string') {
    return { code: 'badgeQueryShape' };
  }
  const joined = req.query.userIds;
  if (joined.length > decodedMaxLength || joined.split(',').length - 1 > decodedMaxCommas) {
    return { code: 'badgeTooManyIds' };
  }
  const ids = joined.split(',');
  if (!ids.every(id => canonicalUuid.test(id))) {
    return { code: 'badgeIdInvalid' };
  }
  return { ids };
}

/** Every own query key must be one of `allowed`, each a plain string (no arrays/objects). */
const queryKeysAllowed = (req, allowed) =>
  Object.entries(req.query).every(
    ([key, value]) => allowed.includes(key) && typeof value === 'string',
  );

const positiveInt = text => {
  const id = /^[1-9][0-9]{0,9}$/.test(text) ? Number(text) : NaN;
  return Number.isSafeInteger(id) && id <= maxPostgresInt ? id : null;
};

const answerCrests = (label, read) => async (req, res, next) => {
  try {
    const crests = await read(req, res);
    if (res.headersSent) {
      return undefined; // the read already answered with a refusal
    }
    return res.status(200).json({ success: true, message: 'Crests retrieved', data: { crests } });
  } catch (error) {
    logger.error(`[crestBadgeRoutes.${label}] ${error.message}`);
    return next(error);
  }
};

router.get(
  '/show/:showId',
  answerCrests('show', async (req, res) => {
    const showId = positiveInt(req.params.showId);
    if (showId === null) {
      return refuse(res, 'badgeScopeInvalid');
    }
    if (!queryKeysAllowed(req, [])) {
      return refuse(res, 'badgeQueryShape');
    }
    return getShowResultCrests(showId, req.user.id);
  }),
);

router.get(
  '/horse/:horseId',
  (req, res, next) => {
    const horseId = positiveInt(req.params.horseId);
    if (horseId === null) {
      return refuse(res, 'badgeScopeInvalid');
    }
    if (!queryKeysAllowed(req, ['page', 'limit'])) {
      return refuse(res, 'badgeQueryShape');
    }
    return next();
  },
  requireOwnership('horse', { idParam: 'horseId' }),
  answerCrests('horse', async req => {
    const { limit, skip } = parsePaginationParams(req, { defaultLimit: 50, maxLimit: 100 });
    return getHorseHistoryCrests(Number(req.params.horseId), { skip, take: limit });
  }),
);

router.get(
  '/hall-of-fame',
  answerCrests('hallOfFame', async (req, res) => {
    if (!queryKeysAllowed(req, [])) {
      return refuse(res, 'badgeQueryShape');
    }
    return getHallOfFameCrests(req.user.id);
  }),
);

router.get('/players', async (req, res, next) => {
  try {
    const read = readBadgeUserIds(req);
    if (read.code) {
      return refuse(res, read.code);
    }
    const crests = await getPublicCrests(read.ids);
    return res.status(200).json({ success: true, message: 'Crests retrieved', data: { crests } });
  } catch (error) {
    return next(error);
  }
});

export default router;
