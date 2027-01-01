/**
 * WhileYouWereGoneController (Task 24-1)
 *
 * GET /api/v1/while-you-were-gone?since=<ISO-timestamp>
 * Returns prioritized list of events that occurred since the user was last active.
 *
 * Response shape:
 *   { items: WYAGItem[], since: string, hasMore: boolean }
 *
 * Priority:
 *   1 = competition results
 *   2 = foal milestones
 *   3 = messages
 *   4 = club activity
 *   5 = training completions
 *   6 = market sales
 *
 * Max 8 items returned.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { startOfText } from '../../community/index.mjs';
import { resultsOfPlayer } from '../rules/playerResults.mjs';
import { revealNewsLine, traitRevealedType, traitWindowEndedType } from '../../traits/index.mjs';
import { staffItemRevealedType, staffNewsLine, staffStarGainedType } from '../../staff/index.mjs';

const maxItems = 8;
// A foal is a horse under game age 3.
const foalAgeLimit = 3;

/**
 * @param {object} req
 * @param {object} res
 * @param {{ trainingRefusalReason: Function, horseIdsWithTrainer: Function }} training -
 *   the training module's refusals (Equoria-k219j), handed in by the app layer
 *   because this module cannot import it.
 */
export async function getWhileYouWereGone(
  req,
  res,
  { trainingRefusalReason, horseIdsWithTrainer },
) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const sinceParam = req.query.since;
    const since = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 4 * 60 * 60 * 1000);

    if (isNaN(since.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid since timestamp' });
    }

    // Single clock source for the window's upper bound — used by the
    // training-complete + club-election blocks, which need "expired/concluded
    // WITHIN [since, now]" semantics (not just ">= since").
    const now = new Date();

    const items = [];
    const dataWarnings = [];

    // 1. Competition results since last visit
    try {
      const competitionResults = await prisma.competitionResult.findMany({
        where: {
          ...resultsOfPlayer(userId), // Equoria-r9q06 + Q-DESK-537 A: entered, or no entrant and the horse is theirs
          createdAt: { gte: since },
        },
        omit: { scoreInputs: true }, // Equoria-4q02c: staff only, never a player surface
        include: { horse: { select: { name: true } }, show: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 3,
      });

      for (const result of competitionResults) {
        // CompetitionResult.prizeWon is a Decimal (Equoria-oey96.70); the game
        // pays in EQ, never dollars.
        const prizeWon = Number(result.prizeWon ?? 0);
        items.push({
          type: 'competition-result',
          priority: 1,
          title: `${result.horse?.name ?? 'Your horse'} competed in ${result.show?.name ?? 'a show'}`,
          // Nothing won is left unsaid, never "Prize: 0 EQ" (Equoria-aw2wp).
          description:
            prizeWon > 0
              ? `Placed ${result.placement ?? '?'} — Prize: ${prizeWon.toLocaleString('en-US')} EQ`
              : `Placed ${result.placement ?? '?'}`,
          timestamp: result.createdAt.toISOString(),
          // Equoria-jrgw9: open this show's results, not the list of shows to enter.
          actionUrl: `/competition-results/${result.showId}`,
          metadata: { resultId: result.id, placement: result.placement, prize: prizeWon },
        });
      }
    } catch (err) {
      // WYAG is a low-priority dashboard surface; CompetitionResult is a real
      // model in the Prisma schema. A defensive catch here keeps the
      // dashboard usable when transient query errors occur (FK traversal of
      // soft-deleted horses, etc.) instead of failing the whole response.
      // Surface the failure to the caller via dataWarnings so the UI can
      // signal "data unavailable" instead of crashing.
      logger.warn('WYAGController: competitionResult query failed', {
        error: err.message,
      });
      dataWarnings.push('competitionResultsUnavailable');
    }

    // 2. Unread messages
    try {
      const messages = await prisma.directMessage.findMany({
        // Equoria-10fyr: a message a block withheld never reaches its recipient.
        where: {
          recipientId: userId,
          withheldFromRecipient: false,
          isRead: false,
          createdAt: { gte: since },
        },
        include: { sender: { select: { username: true } } },
        orderBy: { createdAt: 'desc' },
        take: 2,
      });

      for (const msg of messages) {
        items.push({
          type: 'message',
          priority: 3,
          title: `New message from ${msg.sender?.username ?? 'someone'}`,
          description: startOfText(msg.content, 80),
          timestamp: msg.createdAt.toISOString(),
          actionUrl: '/messages',
          metadata: { messageId: msg.id },
        });
      }
    } catch (err) {
      // DirectMessage is a real model in the Prisma schema. Catching here
      // keeps the WYAG dashboard usable if a message query fails (e.g.
      // soft-deleted sender FK). Surfaced to caller via dataWarnings.
      logger.warn('WYAGController: directMessage query failed', {
        error: err.message,
      });
      dataWarnings.push('messagesUnavailable');
    }

    // 3. Foal development milestones (bond level increases)
    try {
      // Equoria-fr2kg (owner rulings Q11/Q16, 2026-10-22): a foal is a horse under
      // game age 3 (the legacy FoalDevelopment.isActive flag never turns false),
      // and the bond shown is the horse's own Horse.bondScore.
      // Game age under 3 = born fewer than 21 game days ago (a game week is a game
      // year), read from the birth date so it never depends on the cached age column.
      const foalCutoff = gameCalendarDate(new Date(), -foalAgeLimit * 7);
      const foals = await prisma.foalDevelopment.findMany({
        where: {
          foal: { userId, dateOfBirth: { gt: foalCutoff } },
          lastInteractionAt: { gte: since },
        },
        select: {
          foalId: true,
          lastInteractionAt: true,
          foal: { select: { name: true, bondScore: true } },
        },
        take: 2,
      });

      for (const foal of foals) {
        items.push({
          type: 'foal-milestone',
          priority: 2,
          title: `${foal.foal?.name ?? 'Your foal'} is developing`,
          description: `Bond level: ${foal.foal?.bondScore ?? 0}`,
          timestamp: foal.lastInteractionAt?.toISOString() ?? new Date().toISOString(),
          actionUrl: '/grooms',
          metadata: { foalId: foal.foalId },
        });
      }
    } catch (err) {
      // FoalDevelopment is a real model in the Prisma schema. The defensive
      // catch covers transient FK errors during foal-relation traversal
      // (parallel to the issue tracked in Equoria-j8s2 for nextActionsController).
      // Surfaced to caller via dataWarnings.
      logger.warn('WYAGController: foalDevelopment query failed', {
        error: err.message,
      });
      dataWarnings.push('foalMilestonesUnavailable');
    }

    // 3b. Trait news (Q-DESK-863 A, Equoria-m4rej): a foal's trait came to light, or its
    //     first 21 days ended. The nightly reveal wrote these Notification rows; they
    //     name only a revealed trait.
    try {
      const traitNews = await prisma.notification.findMany({
        where: {
          userId,
          type: { in: [traitRevealedType, traitWindowEndedType] },
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'desc' },
        take: 3,
      });
      for (const note of traitNews) {
        const payload = note.payload ?? {};
        items.push({
          type: 'foal-milestone',
          priority: 2,
          title: revealNewsLine(note.type, payload),
          description: '',
          timestamp: note.createdAt.toISOString(),
          actionUrl: Number.isInteger(payload.horseId) ? `/horses/${payload.horseId}` : '/messages',
          metadata: { notificationId: note.id, foalId: payload.horseId },
        });
      }
    } catch (err) {
      logger.warn('WYAGController: trait news query failed', { error: err.message });
      dataWarnings.push('traitNewsUnavailable');
    }

    // 3c. Staff news (Equoria-dkqdz): a rider or groom earned a star (the weekly price rises
    //     from the next payday), or a like or dislike came to light. The settlement wrote these
    //     Notification rows; they name only what was revealed.
    try {
      // A star is the headline, so each kind has its own few lines (one pass writes both
      // in a single transaction, with the same timestamp).
      const [stars, reveals] = await Promise.all(
        [staffStarGainedType, staffItemRevealedType].map(type =>
          prisma.notification.findMany({
            where: { userId, type, createdAt: { gte: since } },
            orderBy: { createdAt: 'desc' },
            take: 3,
          }),
        ),
      );
      const staffNews = [...stars, ...reveals];
      for (const note of staffNews) {
        const payload = note.payload ?? {};
        items.push({
          type: 'staff-news',
          priority: 2,
          title: staffNewsLine(note.type, payload),
          description: '',
          timestamp: note.createdAt.toISOString(),
          actionUrl: payload.staffType === 'rider' ? '/riders' : '/grooms',
          metadata: { notificationId: note.id, staffId: payload.staffId },
        });
      }
    } catch (err) {
      logger.warn('WYAGController: staff news query failed', { error: err.message });
      dataWarnings.push('staffNewsUnavailable');
    }

    // 4. Club activity — new members joining the player's clubs + club
    //    elections that concluded, both within the window. Sourced from real
    //    ClubMembership.joinedAt / ClubElection.endsAt rows, scoped to clubs the
    //    player belongs to (the same `club: { members: { some: { userId } } }`
    //    membership scoping the community controller uses for CWE-639).
    try {
      const newMembers = await prisma.clubMembership.findMany({
        where: {
          joinedAt: { gte: since },
          userId: { not: userId },
          club: { members: { some: { userId } } },
        },
        include: { club: { select: { name: true } }, user: { select: { username: true } } },
        orderBy: { joinedAt: 'desc' },
        take: 2,
      });

      for (const m of newMembers) {
        items.push({
          type: 'club-activity',
          priority: 4,
          title: `${m.user?.username ?? 'A new member'} joined ${m.club?.name ?? 'your club'}`,
          description: 'New club member',
          timestamp: m.joinedAt.toISOString(),
          actionUrl: '/clubs',
          metadata: { clubId: m.clubId, membershipId: m.id },
        });
      }

      // Elections that concluded (endsAt) during the window. ClubElection has no
      // `closedAt`; endsAt is the natural "results available" timestamp. A
      // future endsAt means the election is still open — excluded by `lte: now`.
      const concludedElections = await prisma.clubElection.findMany({
        where: {
          endsAt: { gte: since, lte: now },
          club: { members: { some: { userId } } },
        },
        include: { club: { select: { name: true } } },
        orderBy: { endsAt: 'desc' },
        take: 2,
      });

      for (const e of concludedElections) {
        items.push({
          type: 'club-activity',
          priority: 4,
          title: `Election for ${e.position ?? 'a position'} concluded in ${e.club?.name ?? 'your club'}`,
          description: 'Election results are available',
          timestamp: e.endsAt.toISOString(),
          actionUrl: '/clubs',
          metadata: { electionId: e.id, clubId: e.clubId },
        });
      }
    } catch (err) {
      // Club/ClubMembership/ClubElection are real models in the Prisma schema.
      // Defensive catch keeps the WYAG dashboard usable on a transient club-query
      // failure; surfaced to the caller via dataWarnings.
      logger.warn('WYAGController: club activity query failed', {
        error: err.message,
      });
      dataWarnings.push('clubActivityUnavailable');
    }

    // 5. Training completions — the player's horses whose training cooldown
    //    EXPIRED during the window (became ready to train while away). NOT
    //    "training happened": a freshly-trained horse has a FUTURE cooldown and
    //    is excluded by `lte: now`. trainingCooldown is the cooldown-end
    //    timestamp (backend/utils/trainingCooldown.mjs#setCooldown).
    //    A horse the train call refuses is left out: too young or retired, Bad
    //    health (Equoria-c1pq1) or no trainer (Equoria-k219j).
    try {
      const restedHorses = await prisma.horse.findMany({
        where: {
          userId,
          trainingCooldown: { gte: since, lte: now },
        },
        select: {
          id: true,
          name: true,
          trainingCooldown: true,
          // What the refusals read.
          age: true,
          dateOfBirth: true,
          healthStatus: true,
          lastFedDate: true,
          hungerSince: true,
          lastVettedDate: true,
        },
        orderBy: { trainingCooldown: 'desc' },
      });
      const withTrainer = await horseIdsWithTrainer(restedHorses.map(h => h.id));
      const readyHorses = restedHorses
        .filter(
          h =>
            withTrainer.has(h.id) && trainingRefusalReason(h, liveHorseAgeYears(h, now)) === null,
        )
        .slice(0, 2);

      for (const h of readyHorses) {
        items.push({
          type: 'training-complete',
          priority: 5,
          title: `${h.name ?? 'Your horse'} is ready to train again`,
          description: 'Training cooldown has expired',
          timestamp: h.trainingCooldown.toISOString(),
          actionUrl: '/training',
          metadata: { horseId: h.id },
        });
      }
    } catch (err) {
      // Horse.trainingCooldown is a real column in the Prisma schema.
      // Defensive catch keeps the dashboard usable on a transient failure;
      // surfaced to the caller via dataWarnings.
      logger.warn('WYAGController: training completions query failed', {
        error: err.message,
      });
      dataWarnings.push('trainingCompletionsUnavailable');
    }

    // 6. Market sales — horses the player SOLD while away (HorseSale rows where
    //    the player is the seller, sold within the window). Seller-side is the
    //    passive "happened while you were gone" event; a purchase is an action
    //    the returning player initiated, not away-summary news.
    try {
      const sales = await prisma.horseSale.findMany({
        where: { sellerId: userId, soldAt: { gte: since } },
        include: { buyer: { select: { username: true } } },
        orderBy: { soldAt: 'desc' },
        take: 2,
      });

      for (const s of sales) {
        items.push({
          type: 'market-sale',
          priority: 6,
          title: `${s.horseName ?? 'Your horse'} sold for ${(s.salePrice ?? 0).toLocaleString('en-US')} EQ`,
          description: `Purchased by ${s.buyer?.username ?? 'a buyer'}`,
          timestamp: s.soldAt.toISOString(),
          actionUrl: '/marketplace',
          metadata: { saleId: s.id, salePrice: s.salePrice, horseId: s.horseId },
        });
      }
    } catch (err) {
      // HorseSale is a real model in the Prisma schema. Defensive catch keeps
      // the dashboard usable on a transient failure; surfaced via dataWarnings.
      logger.warn('WYAGController: market sales query failed', {
        error: err.message,
      });
      dataWarnings.push('marketSalesUnavailable');
    }

    // Sort by priority then by timestamp (newest first within same priority)
    items.sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority - b.priority;
      }
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

    const limited = items.slice(0, maxItems);

    return res.status(200).json({
      success: true,
      data: {
        items: limited,
        since: since.toISOString(),
        hasMore: items.length > maxItems,
        ...(dataWarnings.length > 0 && { dataWarnings }),
      },
    });
  } catch (error) {
    logger.error('WYAGController.getWhileYouWereGone error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch activity summary' });
  }
}
