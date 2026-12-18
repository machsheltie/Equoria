/**
 * Club Controller (19B-3)
 * Handles clubs, membership, and elections with voting.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  InvalidCursorError,
  clampLimit,
  findKeysetPage,
  readKeysetParams,
} from '../../../utils/paginationHelper.mjs';
import { leadershipChanged, transferPresidency } from '../services/clubLeadership.mjs';
// Equoria-pwwuz (ADR-011): the leadership-transfer producer notifies the
// promoted member. createNotification writes the durable Notification DB row
// (source of truth, surfaced by useGameNotifications) AND emits the matching
// SSE frame, mirroring every other createNotification producer. Club elections
// and join/leave remain intentionally poll-only (see transferLeadership note).
import { createNotification } from '../../../utils/notificationService.mjs';

const userSelect = { id: true, username: true };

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
      extra: {
        include: {
          leader: { select: userSelect },
          _count: { select: { members: true } },
        },
      },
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
            club: {
              include: { leader: { select: userSelect }, _count: { select: { members: true } } },
            },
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

/** GET /api/clubs/:id */
export async function getClub(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const club = await prisma.club.findUnique({
      where: { id },
      include: {
        leader: { select: userSelect },
        members: { include: { user: { select: userSelect } }, orderBy: { joinedAt: 'asc' } },
      },
    });
    if (!club) {
      return res.status(404).json({ success: false, message: 'Club not found' });
    }
    return res.json({ success: true, data: { club } });
  } catch (error) {
    logger.error(`[clubController.getClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch club' });
  }
}

/** POST /api/clubs */
export async function createClub(req, res) {
  const { name, type, category, description } = req.body;
  const leaderId = req.user.id;
  try {
    const existing = await prisma.club.findUnique({ where: { name } });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Club name already taken' });
    }

    // Equoria-7x9po: transient P2028 tx-timeout -> retryable 503 (catch honours error.status).
    const club = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const c = await tx.club.create({ data: { name, type, category, description, leaderId } });
        await tx.clubMembership.create({
          data: { clubId: c.id, userId: leaderId, role: 'president' },
        });
        return c;
      }),
      { message: 'Club service is busy right now, please retry in a moment.' },
    );

    logger.info(`[clubController.createClub] User ${leaderId} created club ${club.id}`);
    return res.status(201).json({ success: true, data: { club } });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[clubController.createClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to create club' });
  }
}

/** POST /api/clubs/:id/join */
export async function joinClub(req, res) {
  const clubId = parseInt(req.params.id, 10);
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
    logger.error(`[clubController.joinClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to join club' });
  }
}

/** DELETE /api/clubs/:id/leave */
export async function leaveClub(req, res) {
  const clubId = parseInt(req.params.id, 10);
  const userId = req.user.id;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const membership = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
    });
    if (!membership) {
      return res.status(404).json({ success: false, message: 'Not a member' });
    }
    if (membership.role === 'president') {
      return res
        .status(400)
        .json({ success: false, message: 'President cannot leave — transfer leadership first' });
    }
    await prisma.clubMembership.delete({ where: { clubIdUserId: { clubId, userId } } });
    return res.json({ success: true });
  } catch (error) {
    logger.error(`[clubController.leaveClub] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to leave club' });
  }
}

/** GET /api/clubs/:id/elections */
export async function getElections(req, res) {
  const clubId = parseInt(req.params.id, 10);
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
 * Derives effective election status from startsAt/endsAt at read-time without writing to the DB.
 * A manually-closed election is always closed regardless of dates.
 */
function resolveElectionStatus(election) {
  if (election.status === 'closed') {
    return 'closed';
  }
  const now = new Date();
  if (election.endsAt <= now) {
    return 'closed';
  }
  if (election.startsAt <= now) {
    return 'open';
  }
  return 'upcoming';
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

/** POST /api/clubs/:id/elections — officer/president only */
export async function createElection(req, res) {
  const clubId = parseInt(req.params.id, 10);
  const userId = req.user.id;
  const { position, startsAt, endsAt } = req.body;
  if (!clubId || clubId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid club ID' });
  }
  try {
    const membership = await prisma.clubMembership.findUnique({
      where: { clubIdUserId: { clubId, userId } },
    });
    if (!membership || !['officer', 'president'].includes(membership.role)) {
      return res
        .status(403)
        .json({ success: false, message: 'Only officers and presidents can create elections' });
    }
    const startDate = new Date(startsAt);
    const endDate = new Date(endsAt);
    if (endDate <= startDate) {
      return res.status(400).json({ success: false, message: 'endsAt must be after startsAt' });
    }
    const now = new Date();
    const status = startDate <= now ? 'open' : 'upcoming';
    const election = await prisma.clubElection.create({
      data: { clubId, position, startsAt: startDate, endsAt: endDate, status },
    });
    return res.status(201).json({ success: true, data: { election } });
  } catch (error) {
    logger.error(`[clubController.createElection] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to create election' });
  }
}

/** POST /api/clubs/elections/:id/nominate */
export async function nominate(req, res) {
  const electionId = parseInt(req.params.id, 10);
  const userId = req.user.id;
  const { statement = '' } = req.body;
  if (!electionId || electionId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid election ID' });
  }
  try {
    // CWE-639 (Equoria-w386): scope election lookup by club membership so a
    // non-member of the election's club is indistinguishable from not-found.
    // Status-based 400 ('Election is closed') comes AFTER the scoped lookup,
    // so it can't leak existence either.
    const election = await prisma.clubElection.findFirst({
      where: {
        id: electionId,
        club: { members: { some: { userId } } },
      },
    });
    if (!election) {
      return res.status(404).json({ success: false, message: 'Election not found' });
    }
    if (resolveElectionStatus(election) !== 'open') {
      return res
        .status(400)
        .json({ success: false, message: 'Election is not open for nominations' });
    }
    // Equoria-bvddn.22: a run-off is between the tied candidates only.
    if (election.runoffOfId !== null) {
      return res
        .status(400)
        .json({ success: false, message: 'A run-off is between the tied candidates only' });
    }

    const existing = await prisma.clubCandidate.findUnique({
      where: { electionIdUserId: { electionId, userId } },
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Already nominated' });
    }

    const candidate = await prisma.clubCandidate.create({
      data: { electionId, userId, statement },
    });
    return res.status(201).json({ success: true, data: { candidate } });
  } catch (error) {
    logger.error(`[clubController.nominate] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to nominate' });
  }
}

/** POST /api/clubs/elections/:id/vote */
export async function vote(req, res) {
  const electionId = parseInt(req.params.id, 10);
  const voterId = req.user.id;
  const { candidateId } = req.body;
  if (!electionId || electionId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid election ID' });
  }
  try {
    // CWE-639 (Equoria-c1cv): scope election lookup by club membership so a
    // non-member of the election's club is indistinguishable from not-found.
    // Status-based 400 ('Election is not open') comes AFTER the scoped lookup,
    // so it can't leak existence either.
    const election = await prisma.clubElection.findFirst({
      where: {
        id: electionId,
        club: { members: { some: { userId: voterId } } },
      },
    });
    if (!election) {
      return res.status(404).json({ success: false, message: 'Election not found' });
    }
    if (resolveElectionStatus(election) !== 'open') {
      return res.status(400).json({ success: false, message: 'Election is not open' });
    }

    const candidate = await prisma.clubCandidate.findUnique({ where: { id: candidateId } });
    if (!candidate || candidate.electionId !== electionId) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid candidate for this election' });
    }

    try {
      const ballot = await prisma.clubBallot.create({ data: { electionId, candidateId, voterId } });
      return res.status(201).json({ success: true, data: { ballot } });
    } catch (uniqueError) {
      if (uniqueError.code === 'P2002') {
        return res.status(409).json({ success: false, message: 'Already voted in this election' });
      }
      throw uniqueError;
    }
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
  const electionId = parseInt(req.params.id, 10);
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

    return res.json({
      success: true,
      data: {
        election: { ...election, status: resolveElectionStatus(election) },
        candidates: shaped,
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
  const clubId = parseInt(req.params.id, 10);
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
