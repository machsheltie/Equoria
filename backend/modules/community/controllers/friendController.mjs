/**
 * The friends endpoints (Equoria-korit.1). The rules, and why the asker is never told of a no, are
 * in services/friendships.mjs; this file gives each refusal its status and words.
 */

import { gameTimeZone } from '../../../utils/gameTime.mjs';
import logger from '../../../utils/logger.mjs';
import {
  FriendRefusal,
  acceptFriendRequest,
  askToBeFriends,
  declineFriendRequest,
  friendListsOf,
  removeFriend,
  withdrawFriendRequest,
} from '../services/friendships.mjs';

const dayInWords = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  month: 'long',
  day: 'numeric',
});

const refusals = Object.freeze({
  friendPlayer: [404, () => 'That player could not be found.'],
  friendSelf: [400, () => 'You cannot add yourself.'],
  friendBlockedByOther: [403, () => "This player isn't taking your friend requests."],
  friendYouBlocked: [403, () => 'You have blocked this player. Unblock them to ask.'],
  friendAlready: [409, () => 'You are already friends.'],
  friendAskWait: [
    409,
    canAskAt => `You can ask this player again on ${dayInWords.format(canAskAt)}.`,
  ],
  friendRequestGone: [409, () => 'That request is no longer waiting.'],
  friendAsksFull: [409, () => 'You have 20 requests waiting. Withdraw one, or wait for an answer.'],
  friendListFull: [409, () => 'Your friends list is full.'],
  friendOtherListFull: [409, () => "This player's friends list is full."],
});

/** Answers with what `run` returns, its refusal, 503 when the database was busy, or 500. */
const answer = (label, failure, run) => async (req, res) => {
  try {
    return res.json({ success: true, data: await run(req) });
  } catch (error) {
    if (error instanceof FriendRefusal) {
      const { code, canAskAt } = error;
      const [status, words] = refusals[code];
      return res
        .status(status)
        .json({ success: false, code, message: words(canAskAt), ...(canAskAt && { canAskAt }) });
    }
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[friends.${label}] ${error.message}`);
    return res.status(500).json({ success: false, message: failure });
  }
};

const change = (label, action) =>
  answer(label, 'Failed to update your friends', req => action(req.user.id, req.params.username));

/** GET /api/v1/friends */
export const listFriends = answer('list', 'Failed to load your friends', req =>
  friendListsOf(req.user.id),
);
/** POST /api/v1/friends/:username/ask */
export const askFriend = change('ask', askToBeFriends);
/** POST /api/v1/friends/:username/accept */
export const acceptFriend = change('accept', acceptFriendRequest);
/** POST /api/v1/friends/:username/decline */
export const declineFriend = change('decline', declineFriendRequest);
/** POST /api/v1/friends/:username/withdraw */
export const withdrawFriend = change('withdraw', withdrawFriendRequest);
/** DELETE /api/v1/friends/:username */
export const deleteFriend = change('remove', removeFriend);
