/**
 * Crest badges for other players' names (Equoria-e31ko.2; owner ruling Q-DESK-566; design
 * draft CR-14).
 *
 * GET /api/v1/crest-badges/players?userIds=a,b,c
 *   `{ crests: { [userId]: crest | null } }` for ids the calling page already holds (a
 *   leaderboard's owner ids). The answer is `toPublicCrest` output only, and `null` alike
 *   for "no crest" and "no such player".
 *
 * GET /api/v1/crest-badges/clubs?clubIds=1,2,3
 *   `{ crests: { [clubId]: crest | null } }` for the clubs a page names (Equoria-0npnn.2;
 *   Q-DESK-914), 1 to 100 of them; `null` alike for "no crest" and "no such club".
 *
 * GET /api/v1/crest-badges/show/:showId
 *   `{ crests: { [resultId]: { entrantName, crest } }, hostClub: { clubName, crest } | null }`
 *   beside a settled show's results (CR-13) and at their head (Equoria-0npnn.2). The browser
 *   sends no result ids; any query key is refused.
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
 * `clubIds` takes the same steps: at most 1,099 characters and 99 commas (badgeTooManyClubs),
 * each entry a positive whole number the database can hold (badgeClubInvalid).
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
import { getPublicClubCrests } from './crestClubBadgesQuery.mjs';
import { getHallOfFameCrests } from './crestHallOfFameBadgesQuery.mjs';
import {
  getHorseHistoryCrests,
  getShowHostClub,
  getShowResultCrests,
} from './crestResultBadgesQuery.mjs';

const router = express.Router();
router.use(queryRateLimiter);

const rawQueryMaxLength = 8192;
const decodedMaxCommas = 99;
const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const refusals = Object.freeze({
  badgeQueryTooLong: 'That request is too long',
  badgeQueryShape: "That request can't be read",
  badgeTooManyIds: 'Too many players in one request',
  badgeIdInvalid: "That request names a player in a way we can't read",
  badgeTooManyClubs: 'Too many clubs in one request',
  badgeClubInvalid: "That request names a club in a way we can't read",
  badgeScopeInvalid: "That request names a page we can't read",
});

const refuse = (res, code) =>
  res.status(400).json({ success: false, message: refusals[code], code });

const positiveInt = text => {
  const id = /^[1-9][0-9]{0,9}$/.test(text) ? Number(text) : NaN;
  return Number.isSafeInteger(id) && id <= maxPostgresInt ? id : null;
};

/** The lists of ids a page may send: how long one may be, and how one id is read (null for no). */
const userIdList = {
  key: 'userIds',
  maxLength: 3699, // 100 x 36 + 99 commas
  tooMany: 'badgeTooManyIds',
  invalid: 'badgeIdInvalid',
  readId: text => (canonicalUuid.test(text) ? text : null),
};
const clubIdList = {
  key: 'clubIds',
  maxLength: 1099, // 100 x 10 + 99 commas
  tooMany: 'badgeTooManyClubs',
  invalid: 'badgeClubInvalid',
  readId: positiveInt,
};

/** @returns {{ids: Array<string|number>}|{code: string}} */
function readIdList(req, list) {
  const original = req.originalUrl ?? '';
  const questionMark = original.indexOf('?');
  const rawQuery = questionMark === -1 ? '' : original.slice(questionMark + 1);
  if (rawQuery.length > rawQueryMaxLength) {
    return { code: 'badgeQueryTooLong' };
  }
  const keys = Object.keys(req.query);
  if (keys.length !== 1 || keys[0] !== list.key || typeof req.query[list.key] !== 'string') {
    return { code: 'badgeQueryShape' };
  }
  const joined = req.query[list.key];
  if (joined.length > list.maxLength || joined.split(',').length - 1 > decodedMaxCommas) {
    return { code: list.tooMany };
  }
  const ids = joined.split(',').map(list.readId);
  return ids.includes(null) ? { code: list.invalid } : { ids };
}

/** Every own query key must be one of `allowed`, each a plain string (no arrays/objects). */
const queryKeysAllowed = (req, allowed) =>
  Object.entries(req.query).every(
    ([key, value]) => allowed.includes(key) && typeof value === 'string',
  );

/** Answer `read`'s data, unless it already answered with a refusal. */
const answer = (label, read) => async (req, res, next) => {
  try {
    const data = await read(req, res);
    if (res.headersSent) {
      return undefined;
    }
    return res.status(200).json({ success: true, message: 'Crests retrieved', data });
  } catch (error) {
    logger.error(`[crestBadgeRoutes.${label}] ${error.message}`);
    return next(error);
  }
};

const answerCrests = (label, read) =>
  answer(label, async (req, res) => ({ crests: await read(req, res) }));

/** The crests of the ids a page sends in one query key. */
const answerIdList = (label, list, readCrests) =>
  answerCrests(label, async (req, res) => {
    const read = readIdList(req, list);
    return read.code ? refuse(res, read.code) : readCrests(read.ids);
  });

router.get(
  '/show/:showId',
  answer('show', async (req, res) => {
    const showId = positiveInt(req.params.showId);
    if (showId === null) {
      return refuse(res, 'badgeScopeInvalid');
    }
    if (!queryKeysAllowed(req, [])) {
      return refuse(res, 'badgeQueryShape');
    }
    const [crests, hostClub] = await Promise.all([
      getShowResultCrests(showId, req.user.id),
      getShowHostClub(showId),
    ]);
    return { crests, hostClub };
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

router.get(
  '/players',
  answerIdList('players', userIdList, ids => getPublicCrests(ids)),
);

router.get(
  '/clubs',
  answerIdList('clubs', clubIdList, ids => getPublicClubCrests(ids)),
);

export default router;
