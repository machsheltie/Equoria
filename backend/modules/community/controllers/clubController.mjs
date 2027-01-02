/**
 * Club Controller (19B-3)
 * Handles clubs, membership, and elections with voting.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  InvalidCursorError,
  clampLimit,
  findKeysetPage,
  readKeysetParams,
} from '../../../utils/paginationHelper.mjs';
import {
  leadershipChanged,
  leadershipTargetLeft,
  leadershipTargetBanned,
  transferPresidency,
} from '../services/clubLeadership.mjs';
import { bannedUserIds } from '../../staff/index.mjs';
import {
  alreadyStanding,
  alreadyVoted,
  candidateNotInVote,
  castBallot,
  resolveElectionStatus,
  standForPresident,
  voteIsRunoff,
  voteNotFound,
  voteNotOpen,
  votingDone,
} from '../services/clubVoting.mjs';
import { viewerInVote } from '../services/clubVoteResults.mjs';
// Equoria-x7ty9: leaving lives in its own file (this one is at the size cap).
export { leaveClub } from './clubLeaveController.mjs';
// Equoria-pwwuz (ADR-011): the leadership-transfer producer notifies the
// promoted member. createNotification writes the durable Notification DB row
// (source of truth, surfaced by useGameNotifications) AND emits the matching
// SSE frame, mirroring every other createNotification producer. Club elections
// and join/leave remain intentionally poll-only (see transferLeadership note).
import { createNotification } from '../../../utils/notificationService.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

const userSelect = { id: true, username: true };

// Equoria-5zfaw: the club columns an answer lists. A new column is sent only when
// it is added here; the treasury columns are read by the services that need them.
const clubSelect = {
  id: true,
  name: true,
  type: true,
  category: true,
  description: true,
  leaderId: true,
  createdAt: true,
};
const clubWithLeaderSelect = { ...clubSelect, leader: { select: userSelect } };

// The club lists answer one page, newest first with the id as the final key
// (Equoria-cmw85.22). The default and maximum are both 100: the screens read the whole
// list in one request today, and `pageInfo` tells a client when there is more.
const clubListLimits = { def: 100, max: 100 };

const newestFirst = (key = 'createdAt', type = 'date') => [
  { key, dir: 'desc', type },
  { key: 'id', dir: 'desc', type: 'int' },
];

/** The 400 for a cursor the server did not issue; false when the error is something else. */
function sendInvalidCursor(res, error) {
  if (!(error instanceof InvalidCursorError)) {
    return false;
  }
  res.status(400).json({ success: false, message: error.message });
  return true;
}

/** GET /api/clubs?type=&category= */
export async function getClubs(req, res) {
  const { type, category } = req.query;
  const where = {};
  if (type) {
    where.type = type;
  }
  if (category) {
    where.category = category;
  }

  try {
    const { limit, cursor, skip } = readKeysetParams(req.query, clubListLimits);
    const { items: clubs, pageInfo } = await findKeysetPage(args => prisma.club.findMany(args), {
      where,
      sort: newestFirst(),
      limit,
      cursor,
      skip,
      extra: { select: { ...clubWithLeaderSelect, _count: { select: { members: true } } } },
    });
    const shaped = clubs.map(c => ({ ...c, memberCount: c._count.members, _count: undefined }));
    return res.json({ success: true, data: { clubs: shaped, pageInfo } });
  } catch (error) {
    if (sendInvalidCursor(res, error)) {
      return undefined;
    }
    logger.error(`[clubController.getClubs] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch clubs' });
  }
}

/** GET /api/clubs/mine */
export async function getMyClubs(req, res) {
  const userId = req.user.id;
  try {
    const { limit, cursor, skip } = readKeysetParams(req.query, clubListLimits);
    const { items: memberships, pageInfo } = await findKeysetPage(
      args => prisma.clubMembership.findMany(args),
      {
        where: { userId },
        sort: newestFirst('joinedAt'),
        limit,
        cursor,
        skip,
        extra: {
          include: {
            club: { select: { ...clubWithLeaderSelect, _count: { select: { members: true } } } },
          },
        },
      },
    );
    return res.json({ success: true, data: { memberships, pageInfo } });
  } catch (error) {
    if (sendInvalidCursor(res, error)) {
      return undefined;
    }
    logger.error(`[clubController.getMyClubs] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch clubs' });
  }
}

/** GET /api/clubs/:id: the club, and its members a page at a time in the order they joined. */
export async function getClub(req, res) {
  const id = positiveIdFrom(req.params.id);
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const club = await prisma.club.findUnique({
      where: { id },
      select: clubWithLeaderSelect,
    });
    if (!club) {
      return res.status(404).json({ success: false, message: 'Club not found' });
    }
    const { limit, cursor, skip } = readKeysetParams(req.query, clubListLimits);
    const { items: members, pageInfo } = await findKeysetPage(
      args => prisma.clubMembership.findMany(args),
      {
        where: { clubId: id },
        sort: [
          { key: 'joinedAt', dir: 'asc', type: 'date' },
          { key: 'id', dir: 'asc', type: 'int' },
        ],
        limit,
        cursor,
        skip,
        extra: { include: { user: { select: userSelect } } },
      },
    );
    // Equoria-qay8x: the President hands the club over from this list, so it leaves out whom the
    // vote does. Other readers' lists are as they were.
    let listed = members;
    if (req.user?.id && req.user.id === club.leaderId) {
      const banned = await bannedUserIds(
        prisma,
        members.map(m => m.userId),
      );
      listed = members.filter(m => !banned.has(m.userId));
    }
    return res.json({ success: true, data: { club: { ...club, members: listed }, pageInfo } });
  } catch (error) {
    if (sendInvalidCursor(res, error)) {
      return undefined;
    }
    logger.error(`[clubController.getClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch club' });
  }
}

/** POST /api/clubs/:id/join */
export async function joinClub(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const club = await prisma.club.findUnique({ where: { id: clubId } });
    if (!club) {
      return res.status(404).json({ success: false, message: 'Club not found' });
    }

    const existing = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Already a member' });
    }

    const membership = await prisma.clubMembership.create({
      data: { clubId, userId, role: 'member' },
    });
    return res.status(201).json({ success: true, data: { membership } });
  } catch (error) {
    // Two joins at once both pass the check above; the one-membership constraint stops the second.
    if (error.code === 'P2002') {
      return res.status(409).json({ success: false, message: 'Already a member' });
    }
    logger.error(`[clubController.joinClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to join club' });
  }
}

/** GET /api/clubs/:id/elections */
export async function getElections(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const membership = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
    });
    if (!membership) {
      return res.status(403).json({ success: false, message: 'Not a club member' });
    }
    const { limit, cursor, skip } = readKeysetParams(req.query, clubListLimits);
    const { items: elections, pageInfo } = await findKeysetPage(
      args => prisma.clubElection.findMany(args),
      {
        where: { clubId },
        sort: newestFirst('startsAt'),
        limit,
        cursor,
        skip,
        extra: { include: { _count: { select: { candidates: true } } } },
      },
    );
    const shaped = elections.map(e => ({
      ...e,
      candidateCount: e._count.candidates,
      _count: undefined,
      status: resolveElectionStatus(e),
    }));
    return res.json({ success: true, data: { elections: shaped, pageInfo } });
  } catch (error) {
    if (sendInvalidCursor(res, error)) {
      return undefined;
    }
    logger.error(`[clubController.getElections] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch elections' });
  }
}

/**
 * GET /api/clubs/elections/open-count
 *
 * Count of elections currently OPEN across the clubs the caller belongs to
 * (Equoria-r4cyk: gates the community-hub "Elections open" badge on real
 * election state instead of rendering it unconditionally).
 *
 * "Open" mirrors resolveElectionStatus() exactly, expressed as a single DB
 * predicate so no rows need shaping:
 *   - NOT manually closed  (status != 'closed')
 *   - startsAt <= now      (started)
 *   - endsAt   >  now      (not yet date-expired; endsAt <= now is closed)
 * Membership scoping matches the per-club getElections guard: only elections
 * in clubs where the caller has a ClubMembership row are counted.
 */
export async function getOpenElectionsCount(req, res) {
  const userId = req.user.id;
  try {
    const now = new Date();
    const count = await prisma.clubElection.count({
      where: {
        club: { members: { some: { userId } } },
        status: { not: 'closed' },
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
    });
    return res.json({ success: true, data: { count } });
  } catch (error) {
    logger.error(`[clubController.getOpenElectionsCount] ${error.message}`);
    return res
      .status(500)
      .json({ success: false, message: 'Failed to fetch open elections count' });
  }
}

const standRefusals = {
  [voteNotFound]: [404, 'Election not found'],
  [voteNotOpen]: [400, 'Election is not open for nominations'],
  [voteIsRunoff]: [400, 'A run-off is between the tied candidates only'],
  [alreadyStanding]: [409, 'Already nominated'],
};
const voteRefusals = {
  [voteNotFound]: [404, 'Election not found'],
  [voteNotOpen]: [400, 'Election is not open'],
  [candidateNotInVote]: [400, 'Invalid candidate for this election'],
  [alreadyVoted]: [409, 'Already voted in this election'],
};
const sendRefusal = (res, [status, message]) =>
  res.status(status).json({ success: false, message });

/** POST /api/clubs/elections/:id/nominate */
export async function nominate(req, res) {
  const electionId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  const { statement = '' } = req.body;
  if (!electionId || electionId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid election ID' });
  }
  try {
    const { outcome, candidate } = await standForPresident({ electionId, userId, statement });
    if (outcome !== votingDone) {
      return sendRefusal(res, standRefusals[outcome]);
    }
    return res.status(201).json({ success: true, data: { candidate } });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[clubController.nominate] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to nominate' });
  }
}

/** POST /api/clubs/elections/:id/vote */
export async function vote(req, res) {
  const electionId = positiveIdFrom(req.params.id);
  const voterId = req.user.id;
  const { candidateId } = req.body;
  if (!electionId || electionId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid election ID' });
  }
  try {
    const { outcome, ballot } = await castBallot({ electionId, voterId, candidateId });
    if (outcome !== votingDone) {
      return sendRefusal(res, voteRefusals[outcome]);
    }
    return res.status(201).json({ success: true, data: { ballot } });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    logger.error(`[clubController.vote] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to cast vote' });
  }
}

/** GET /api/clubs/elections/:id/results */
export async function getElectionResults(req, res) {
  const electionId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!electionId || electionId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid election ID' });
  }
  try {
    // CWE-639: scope by club membership so non-members get 404, not full results.
    const election = await prisma.clubElection.findFirst({
      where: {
        id: electionId,
        club: { members: { some: { userId } } },
      },
    });
    if (!election) {
      return res.status(404).json({ success: false, message: 'Election not found' });
    }

    const candidates = await prisma.clubCandidate.findMany({
      where: { electionId },
      include: {
        user: { select: userSelect },
        _count: { select: { ballots: true } },
      },
      // Most votes first; ties by id so equal tallies keep their places (Equoria-cmw85.22).
      orderBy: [{ ballots: { _count: 'desc' } }, { id: 'asc' }],
      take: clampLimit(req.query.limit, clubListLimits),
    });

    const shaped = candidates.map(c => ({
      id: c.id,
      user: c.user,
      statement: c.statement,
      voteCount: c._count.ballots,
    }));
    const viewer = await viewerInVote(electionId, userId);

    return res.json({
      success: true,
      data: {
        election: { ...election, status: resolveElectionStatus(election) },
        candidates: shaped,
        viewer,
      },
    });
  } catch (error) {
    logger.error(`[clubController.getElectionResults] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch results' });
  }
}

/**
 * PATCH /api/clubs/:id/transfer-leadership
 * Body: { newPresidentId: string }
 *
 * Transfers president role to another member. Requester must be current president.
 * After transfer: requester becomes 'member', newPresident becomes 'president',
 * and club.leaderId is updated.
 */
export async function transferLeadership(req, res) {
  const clubId = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  const { newPresidentId } = req.body;

  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  if (!newPresidentId) {
    return res.status(400).json({ success: false, message: 'newPresidentId is required' });
  }
  if (userId === newPresidentId) {
    return res
      .status(400)
      .json({ success: false, message: 'Cannot transfer leadership to yourself' });
  }

  try {
    const [currentMembership, targetMembership] = await Promise.all([
      prisma.clubMembership.findUnique({ where: { clubIdUserId: { clubId, userId } } }),
      prisma.clubMembership.findUnique({
        where: { clubIdUserId: { clubId, userId: newPresidentId } },
      }),
    ]);

    if (!currentMembership || currentMembership.role !== 'president') {
      return res
        .status(403)
        .json({ success: false, message: 'Only the club president can transfer leadership' });
    }
    if (!targetMembership) {
      return res.status(404).json({ success: false, message: 'Target user is not a club member' });
    }

    // Equoria-17hnd: re-checked under a row lock inside the transaction.
    const outcome = await transferPresidency({ clubId, userId, newPresidentId });
    if (outcome === leadershipChanged) {
      return res.status(409).json({
        success: false,
        message:
          'Club leadership changed while this transfer was in progress. Reload and try again.',
      });
    }

    if (outcome === leadershipTargetBanned) {
      // The reason is not told: the President learns only that this member is not on the list.
      return res.status(409).json({
        success: false,
        message: 'Failed to transfer leadership',
        code: 'memberNotListed',
      });
    }

    if (outcome === leadershipTargetLeft) {
      return res.status(409).json({
        success: false,
        message:
          'That member left the club while you were handing over leadership. Choose another member.',
      });
    }

    logger.info(
      `[clubController.transferLeadership] Club ${clubId}: ${userId} → ${newPresidentId}`,
    );

    // Equoria-pwwuz (ADR-011): real-time + durable receipt to the member who
    // was just promoted to president by ANOTHER user's action — the one club
    // event with a single, well-defined recipient (analogous to a forum reply
    // on your thread / a DM to you). Fired AFTER the transaction committed so
    // the notification reflects persisted state. No self-notify is possible:
    // userId === newPresidentId is already rejected with 400 above. createNotification
    // is fire-and-forget (never throws) and writes the durable Notification row
    // before emitting the SSE nudge, so a bus miss degrades latency, not
    // correctness. Guarded anyway so a future refactor cannot couple the
    // leadership write to bus delivery.
    try {
      await createNotification(newPresidentId, 'clubLeadershipTransferred', {
        clubId,
        previousPresidentId: userId,
      });
    } catch (notifyError) {
      logger.error(
        `[clubController.transferLeadership] notification publish failed: ${notifyError.message}`,
      );
    }

    return res.json({ success: true });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[clubController.transferLeadership] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to transfer leadership' });
  }
}
