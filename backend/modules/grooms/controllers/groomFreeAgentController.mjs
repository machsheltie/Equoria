/**
 * Groom Free Agents — the grooms-for-hire pool.
 *
 * Equoria-ypb7d.2, implementing the owner's ruling of 2026-09-09 (Equoria-m0w8n):
 * "they are free agents ... If they fail to pay for a groom for a week, the groom
 * goes back to the Grooms for hire section of the marketplace and can be hired by
 * other players."
 *
 * WHY THIS EXISTS AT ALL — the thing the ruling needed that did not exist.
 *   `groom-marketplace` was NOT a pool. `generateMarketplace()` invents twelve
 *   procedural offers, stores them as JSON in that one player's
 *   `staffMarketplaceState.offers`, and `hireFromMarketplace` CREATES a brand-new
 *   `Groom` row from the chosen offer. Nobody else could ever see or hire that
 *   groom, and a released groom had nowhere to go: there was no shared pool for
 *   them to return to. So "released to the marketplace" needed a real pool of real
 *   groom rows, and re-engaging one needed a hire path that does NOT create a
 *   groom. That is these two handlers. The procedural offer generator is untouched
 *   and still works exactly as before — a player sees both: invented offers and
 *   real grooms other players have let go.
 *
 * NOT A PLAYER-FACING SURFACE. Equoria-ypb7d.5 owns the surfaces (grace warning,
 * release notice, fee visibility) and the PRODUCT.md visual-change gate. These are
 * the API the pool needs in order to exist; no frontend calls them yet, and this
 * story deliberately does not decide how the pool should look.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { groomRosterFullMessage, readGroomRosterStanding } from '../services/groomRosterLimit.mjs';
import { CapExceededError } from '../groomErrors.mjs';
import { parsePaginationParams } from '../../../utils/paginationHelper.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { staffHireRefusal } from '../../../errors/staffHireRefusalCodes.mjs';
import {
  groomBioWithoutLegacySpecialty,
  publicStaffRow,
  staffLabels,
} from '../../../utils/staffPublicView.mjs';
import {
  freeAgentWhere,
  listFreeAgents,
  openEngagementTx,
} from '../services/groomEngagementService.mjs';
import { groomDebtOnHireTx } from '../services/groomLetGoPay.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { tellGroomHiredBackTx } from '../services/groomFeeArrearsService.mjs';
// Fix round 3: the interleaving seam that makes the guarded claim's 409 refusal provable
// without racing. No-op unless a test has armed it, and arming throws outside
// NODE_ENV === 'test'. See groomHireRaceBarrier.mjs for why the pause sits OUTSIDE the
// transaction, and scripts/doctrine-checks/check-no-test-only-imports.mjs for the
// allow-list entry that keeps this import visible.
import { __TESTING_ONLY_awaitGroomHireRaceBarrier as awaitHireRaceBarrier } from '../services/groomHireRaceBarrier.mjs';

const notAvailableMessage = 'That groom is not available for hire';

/**
 * Thrown when the guarded claim did not win. 409: another player has the groom now. 404: it
 * left the pool for any other reason, answered exactly as a groom that does not exist, so the
 * answer never says why (Equoria-qct4l). A separate type so it cannot be confused with the cap
 * or funds rejections.
 */
class FreeAgentUnavailableError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'FreeAgentUnavailableError';
    this.status = status;
  }
}

/**
 * GET /api/v1/groom-marketplace/free-agents
 * The grooms-for-hire pool: grooms a player has released, available to anyone.
 */
export async function listFreeAgentGrooms(req, res) {
  try {
    const { limit, skip } = parsePaginationParams(req, { defaultLimit: 20, maxLimit: 100 });
    const { grooms, total } = await listFreeAgents(prisma, { limit, skip });

    res.status(200).json({
      success: true,
      message: `Retrieved ${grooms.length} grooms available for hire`,
      data: {
        // Owner ruling 2026-10-28 (q228): each groom's weekly fee is their star level's
        // price; it is also what hiring them charges (one week).
        grooms: grooms.map(groom => ({
          ...groom,
          bio: groomBioWithoutLegacySpecialty(groom.bio),
          sessionRate: Number(groom.sessionRate),
          weeklyFee: hiredStaffFee(groom),
          ...staffLabels('groom', groom),
        })),
        total,
        pagination: { total, limit, offset: skip, hasMore: skip + limit < total },
      },
    });
  } catch (error) {
    logger.error(`[groomFreeAgentController] Error listing free agents: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve grooms available for hire',
      data: null,
    });
  }
}

/**
 * POST /api/v1/groom-marketplace/free-agents/hire
 * Engage an existing free-agent groom. Body: { groomId }.
 *
 * This does NOT create a groom — that is the whole point. The groom already
 * exists, with their accumulated experience, star level, bond history and interaction
 * record intact, and this opens a NEW engagement on them.
 *
 * ONE PREDICATE, USED BY BOTH PATHS (Equoria-ypb7d.3 fix round 1, finding F1).
 *   `freeAgentWhere` — imported from groomEngagementService, the same frozen object
 *   `listFreeAgents` filters the pool with — is spread into BOTH the 404 pre-read and
 *   the guarded claim below. It is deliberately not restated, because the first
 *   version restated it and the two copies drifted: the listing required a closed
 *   engagement while the hire required only `userId: null, retired: false,
 *   isActive: true`. Measured in the shared development database at the time,
 *   **65 grooms satisfied the hire predicate and 0 satisfied the pool predicate** —
 *   leftover fixtures and legacy rows no player ever hired, engageable by anyone who
 *   supplied an id. "Not in any listing" is not an authorization boundary. Two
 *   predicates that must agree will drift; one predicate cannot.
 *
 * ORDER OF WRITES, AND WHY:
 *   1. `debitMoneyOrThrow` — the User row first, per the campaign's lock-ordering
 *      rule (User rows, then Horse rows, then staff rows). It also serializes
 *      concurrent same-user hires, which is what makes step 3's re-count
 *      authoritative.
 *   2. The groom's row lock, then, as a SECOND statement, the GUARDED CLAIM. The pool
 *      predicate also reads other tables, and a claim that waited for the groom inside its
 *      own statement would still see those as they were before the wait (Equoria-qct4l).
 *      The claim: `updateMany` whose `where` carries the whole
 *      pool predicate and whose affected-row count must be 1. This is the only thing
 *      standing between two players and the same groom, and it is sufficient: the
 *      loser's `where` no longer matches, it sees count 0, throws, and its debit
 *      rolls back with it. The WHERE clause includes a relation clause, which Prisma 6.8.2
 *      genuinely APPLIES in
 *      `updateMany` rather than ignoring. That is worth stating precisely, because fix
 *      round 1 asserted it from an observation that could not establish it (`count: 0`
 *      against a non-existent id, which is what you get whether or not the filter is
 *      applied — consistent with the conclusion, but not evidence for it). The
 *      discriminating probe needs rows differing ONLY in the relation clause: inside a
 *      rolled-back transaction, three free agents gave never-engaged 0, closed
 *      engagement 1, open-engagement-only 0, and the pre-fix narrow predicate 1 against
 *      the never-engaged groom — the hole itself, at the SQL level. The
 *      closed-engagement half is monotone anyway: engagement rows are never deleted, so
 *      it cannot become false under a race.
 *   3. The authoritative roster-cap re-count, mirroring `hireGroom` and
 *      `hireFromMarketplace` (Equoria-n4m5j / hduc5). The claim ran first, so the
 *      count INCLUDES this hire.
 *   4. The engagement row, what this player still owes the groom from an earlier time on
 *      their staff (Equoria-c7zy5, Q-DESK-1049: hiring back brings a missed week back), and
 *      the ledger row.
 *
 * ONE HIRE INSTANT, `hiredAt`: `hiredDate`, the engagement's start and the pay week the fee
 * covers all come from it. It is taken after the debit and the groom's lock, which can wait for
 * a payday across Sunday midnight, and before the claim.
 */
export async function hireFreeAgent(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const groomId = Number.parseInt(req.body?.groomId, 10);
    if (!Number.isInteger(groomId) || groomId < 1) {
      return res.status(400).json({
        success: false,
        message: 'groomId is required and must be a positive integer',
        data: null,
      });
    }

    // Read the offer to price it and to 404 early. TOCTOU on its own — the
    // authoritative check is the guarded claim inside the transaction — so it is
    // only a friendly pre-reject, exactly like the sibling hire paths' cap
    // fast-path. The PREDICATE, however, is the pool's own and not a restatement
    // of it (F1).
    const offer = await prisma.groom.findFirst({
      where: { id: groomId, ...freeAgentWhere },
      select: { id: true, name: true, starLevel: true },
    });
    if (!offer) {
      return res.status(404).json({
        success: false,
        message: notAvailableMessage,
        data: null,
      });
    }

    // Same price as the procedural marketplace hire: one week at the groom's star
    // level's price, upfront (owner rulings 2026-10-28, q226/q228). What a free agent
    // costs to engage is deliberately the same question as what a marketplace groom
    // costs.
    const hiringCost = hiredStaffFee(offer);

    // Fast-path cap reject, mirroring the marketplace hire. TOCTOU on its own; the
    // in-transaction check below is the authoritative one.
    const existing = await readGroomRosterStanding(prisma, userId);
    if (existing.currentCount >= existing.maxAllowed) {
      return res.status(400).json({
        success: false,
        // Equoria-266h7: the hiring page tells a full roster from a short balance by code.
        code: staffHireRefusal.rosterCapReached,
        message: groomRosterFullMessage(existing.maxAllowed),
        data: existing,
      });
    }

    // THE SEAM (fix round 3). Between the pre-read that found the groom in the pool and
    // the transaction whose guarded claim decides whether this request gets them. A test
    // arms it, lets this request reach here, hands the groom to someone else, then
    // releases — so `claimed.count !== 1` is reached deterministically and the 409 is
    // asserted every run instead of three times in five. Outside the transaction, so a
    // suspended request holds no row lock and no pooled connection. Unarmed in
    // production, where it returns before touching anything.
    await awaitHireRaceBarrier('hireFreeAgent:afterPoolPreRead', { groomId, userId });

    let result;
    try {
      result = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          const moneyAfter = await debitMoneyOrThrow(tx, {
            userId,
            amount: hiringCost,
            systemAccount: systemAccountBurn,
            category: 'groomHireBurn',
            description: `Groom hire fee — ${offer.name}`,
            metadata: { groomId, freeAgent: true },
          });

          // After the User row and the burn account, the order every groom pay path takes.
          const [locked] = await tx.$queryRaw`
            SELECT "userId" FROM "grooms" WHERE "id" = ${groomId} FOR NO KEY UPDATE`;
          const hiredAt = new Date();
          const claimed = await tx.groom.updateMany({
            // The SAME predicate the pool lists with, spread from the same frozen
            // object (F1). Do not restate it here.
            where: { id: groomId, ...freeAgentWhere },
            data: {
              userId,
              // Paid up, unless groomDebtOnHireTx below finds a week this player owes.
              feeUnpaidSince: null,
              // `hiredDate` means the start of the CURRENT engagement. The previous
              // engagement's start survives on its own closed GroomEngagement row,
              // so nothing is lost by moving it.
              hiredDate: hiredAt,
            },
          });
          if (claimed.count !== 1) {
            throw locked?.userId
              ? new FreeAgentUnavailableError(
                  409,
                  'That groom was hired by someone else a moment ago.',
                )
              : new FreeAgentUnavailableError(404, notAvailableMessage);
          }

          const standing = await readGroomRosterStanding(tx, userId);
          if (standing.currentCount > standing.maxAllowed) {
            throw new CapExceededError(
              groomRosterFullMessage(standing.maxAllowed),
              standing.maxAllowed,
            );
          }

          await openEngagementTx(tx, groomId, userId, hiredAt);

          const { starLevel } = await tx.groom.findUnique({
            where: { id: groomId },
            select: { starLevel: true },
          });
          const owedSince = await groomDebtOnHireTx(tx, {
            groom: { id: groomId, starLevel },
            userId,
            hiredAt,
          });
          let unpaidNotice = null;
          if (owedSince) {
            await tx.groom.update({ where: { id: groomId }, data: { feeUnpaidSince: owedSince } });
            const owed = { groom: { id: groomId, starLevel }, userId, unpaidSince: owedSince };
            unpaidNotice = await tellGroomHiredBackTx(tx, owed);
          }

          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: hiringCost,
            category: 'groomHire',
            description: `Hired groom ${offer.name}`,
            metadata: { groomId, freeAgent: true },
          });

          const groom = await tx.groom.findUnique({
            where: { id: groomId },
            // Explicit projection: this response is player-facing, and an explicit
            // select is what keeps a future column out of it by default.
            select: {
              id: true,
              name: true,
              starLevel: true,
              personality: true,
              experience: true,
              sessionRate: true,
              bio: true,
              imageUrl: true,
              hiredDate: true,
              userId: true,
            },
          });

          return { groom, hiringCost, moneyAfter, unpaidNotice };
        }),
        { message: 'The marketplace is busy right now, please retry in a moment.' },
      );
    } catch (txErr) {
      if (txErr instanceof FreeAgentUnavailableError) {
        return res
          .status(txErr.status)
          .json({ success: false, message: txErr.message, data: null });
      }
      if (txErr instanceof CapExceededError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.rosterCapReached,
          message: txErr.message,
          data: { currentCount: txErr.maxAllowed, maxAllowed: txErr.maxAllowed },
        });
      }
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.insufficientFunds,
          message: `Insufficient funds. Hiring costs ${hiringCost.toLocaleString('en-US')} EQ (one week upfront)`,
          data: { required: hiringCost },
        });
      }
      throw txErr;
    }

    if (result.unpaidNotice) {
      const { type, payload } = result.unpaidNotice;
      finalizeNotificationAfterCommit(userId, type, payload);
    }
    logger.info(
      `[groomFreeAgentController] User ${userId} hired free agent ${groomId} for $${hiringCost}`,
    );

    return res.status(201).json({
      success: true,
      message: `Successfully hired ${result.groom.name}`,
      data: {
        groom: publicStaffRow('groom', {
          ...result.groom,
          sessionRate: Number(result.groom.sessionRate),
        }),
        cost: result.hiringCost,
        remainingMoney: result.moneyAfter,
      },
    });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[groomFreeAgentController] Error hiring free agent: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Failed to hire groom',
      data: null,
    });
  }
}

export default { listFreeAgentGrooms, hireFreeAgent };
