/**
 * Crest badges for other players' names (Equoria-e31ko.2; owner ruling Q-DESK-566; design
 * draft CR-14).
 *
 * GET /api/v1/crest-badges/players?userIds=a,b,c
 *   `{ crests: { [userId]: crest | null } }` for ids the calling page already holds (a
 *   leaderboard's owner ids). The answer is `toPublicCrest` output only, and `null` alike
 *   for "no crest" and "no such player".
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
import { queryRateLimiter } from '../../middleware/rateLimiting.mjs';
import { getPublicCrests } from '../../modules/users/index.mjs';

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
