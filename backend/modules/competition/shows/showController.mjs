/**
 * ShowController (Epic BACKEND-A)
 *
 * Handles player-created shows with 7-day entry windows and overnight execution.
 *
 * BA-2: POST /api/v1/shows/create
 * BA-3: GET  /api/v1/shows        — browse open shows (paginated)
 * Entering a show is POST /api/v1/competition/enter
 *       (controllers/competitionEntryController.mjs); the duplicate
 *       POST /api/v1/shows/:id/enter was removed (owner ruling Q-DESK-511 A,
 *       Equoria-xfzxz).
 * BA-4: overnight execution is executeClosedShows in ./showExecutionService.mjs
 *       (Equoria-q4uem.4); its admin route POST /api/v1/shows/execute was retired
 *       (owner ruling q158, Equoria-s6cd0).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { maxHorseLevel } from '../rules/competitionLevels.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
// Equoria-si69u: show money now routes through a named system-account escrow
// so creator account deletion can never sink entry fees mid-flight. See the
// si69u close note for the full design + the money-conservation sentinel.
import {
  systemAccountShowEscrow,
  creditSystemAccount,
  readPremiumStatus,
} from '../../economy/index.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';
// The 24 competition disciplines, from the one bible table (Equoria-576c0 B3 review).
import { isKnownDiscipline } from '../rules/disciplineRules.mjs';
// Equoria-whfj4 / Equoria-aaycn: a player hosts at most weeklyShowCreationLimit shows per
// game-time week; Premium raises it.
import { startOfShowWeek, weeklyShowCreationLimit } from '../rules/showHostingLimits.mjs';
import { showTextProblem } from '../../../constants/showTextRules.mjs';
// Equoria-54vp8: the only fields a player is sent about a show.
import {
  browsableShowStatuses,
  browseShowsWhere,
  isRefusedShowStatus,
  listBrowseShows,
  toCreatedShow,
} from '../services/playerShowView.mjs';

// What a create or the hosting status answers (503 serviceBusy) when its transaction runs
// out of time waiting, as it can behind a show cancellation that holds the host's row.
const showServiceBusyMessage = 'Show service is busy right now, please retry in a moment.';

// ── BA-2 / Equoria-nx8t1: Create a 7-day deferred-window show ──────────────────
//
// User spec (2026-05-18): the creating player chooses discipline + level, sets
// the entryFee, and is debited the FULL prize at creation. The prize is not
// chosen: owner ruling 2026-10-23 (Equoria-v0ys3) is 'the prize money should be
// 10 times the entry fee', so the server derives it. A prize sent by the client
// is ignored (not refused) so an older client that still sends one keeps
// working, and the 201 response carries the derived prize it was charged. The show
// auto-runs exactly 7 days after createdAt (the nightly cron picks up
// closeDate <= now AND status='open'). Entries are UNLIMITED (no cap). Entry
// fees flow to the creator's balance as horses are entered (POST /competition/enter).
//
// Constraints enforced here:
//   - prize = 10 * entryFee exactly (e.g. entryFee 10 → prize 100)
//   - creator must be able to afford the full prize (else 400, no debit)

// Equoria-whfj4 / Equoria-aaycn: the host's row lock. A create and the hosting status both
// take it before they read the clock, the week's count or the Premium status, so those agree.
// FOR NO KEY UPDATE, as every other action takes it (Equoria-m1wpx): FOR UPDATE also holds up
// the key-share a referencing insert takes (a progress row, a notification), which deadlocked
// with the weekly task recorder.
const lockShowHost = (tx, userId) =>
  tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

export async function createShow(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { name, discipline, level, entryFee = 0, description, showType } = req.body;

    // Equoria-3s28k (Q-DESK-487): only the game's seasonal events and clubs create Parades.
    // A player's show is never one, so a request for one is refused, not quietly turned into
    // a ridden show.
    if (typeof showType === 'string' && showType.trim().toLowerCase() === 'parade') {
      return res.status(403).json({
        success: false,
        code: 'paradesNotPlayerHosted',
        message: 'Parades are held by the seasonal events and by clubs, not by players.',
      });
    }

    const textProblem = showTextProblem({ name, description });
    if (textProblem) {
      return res.status(400).json({ success: false, message: textProblem });
    }
    if (!discipline || !isKnownDiscipline(discipline)) {
      return res.status(400).json({ success: false, message: 'Invalid discipline' });
    }
    if (
      typeof entryFee !== 'number' ||
      !Number.isInteger(entryFee) ||
      entryFee < 0 ||
      entryFee > 100_000
    ) {
      return res.status(400).json({ success: false, message: 'Entry fee must be 0–100,000 EQ' });
    }
    // Owner ruling 2026-10-23: the prize is exactly 10x the entry fee. entryFee is
    // capped at 100,000 above, so the prize is at most 1,000,000, an Int.
    const prize = 10 * entryFee;

    // Equoria-nx8t1 R1: the creator chooses a competition level. We persist it
    // as a single-level bracket (levelMin == levelMax == chosen level). When no
    // level is supplied we keep the legacy open bracket so older clients still
    // work without a breaking change.
    let levelMin = 1;
    let levelMax = 999;
    if (level !== undefined && level !== null) {
      const lvl = Number(level);
      if (!Number.isInteger(lvl) || lvl < 1 || lvl > maxHorseLevel) {
        return res
          .status(400)
          .json({ success: false, message: 'Level must be an integer between 1 and 20' });
      }
      levelMin = lvl;
      levelMax = lvl;
    }

    // Equoria-nx8t1 R5 + Equoria-si69u: charge the FULL prize to the creator
    // atomically with the show row, AND route it through SystemAccount[showEscrow]
    // so the prize money has a real counterparty for the lifetime of the show.
    // Pre-si69u the prize was just deducted from User.money with no credit
    // anywhere — the system implicitly minted the prize at payout time.
    // Post-si69u: creator → SystemAccount[showEscrow] at creation; on
    // execute we move escrow → winner. Money is conserved end-to-end and the
    // show.prizeEscrow column holds the per-show accounting view.
    let show;
    try {
      show = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          // Equoria-whfj4: the weekly hosting limit. The host's row lock is taken
          // first (lock order: User before anything else), so two parallel
          // creates by one host queue here and the second one counts the first.
          await lockShowHost(tx, userId);
          // Equoria-aaycn: the clock is read after the lock, so a create that waited is
          // judged by the Premium status and the week of the moment it runs. This one
          // moment is also the show's creation time, so it is counted in the same week.
          const openDate = new Date();
          const closeDate = new Date(openDate.getTime() + msPerWeek);
          const hosted = await tx.show.count({
            where: {
              createdByUserId: userId,
              status: { not: 'cancelled' },
              createdAt: { gte: startOfShowWeek(openDate) },
            },
          });
          const limit = weeklyShowCreationLimit(await readPremiumStatus(tx, userId, openDate));
          if (hosted >= limit) {
            throw Object.assign(new Error('weeklyShowLimitReached'), { limit });
          }
          if (prize > 0) {
            const debited = await tx.user.updateMany({
              where: { id: userId, money: { gte: prize } },
              data: { money: { decrement: prize } },
            });
            if (debited.count === 0) {
              throw new Error('insufficientFunds');
            }
            // Credit the escrow account by the same amount in the same tx.
            await creditSystemAccount(tx, systemAccountShowEscrow, prize, {
              category: 'showCreatePrizeEscrow',
              description: `Prize escrow for show "${name.trim()}"`,
              linkedUserId: userId,
            });
          }
          const created = await tx.show.create({
            data: {
              name: name.trim(),
              discipline,
              entryFee,
              description: description ?? null,
              levelMin,
              levelMax,
              prize,
              runDate: closeDate,
              status: 'open',
              openDate,
              closeDate,
              createdAt: openDate,
              createdByUserId: userId,
              // Equoria-si69u: per-show accounting view of the escrow.
              // SystemAccount[showEscrow].balance always reconciles against
              // SUM(prizeEscrow + feeEscrow) for open shows.
              prizeEscrow: prize,
              feeEscrow: 0,
            },
          });
          // Equoria-m1wpx: the weekly "host a show" task counts this show for its host.
          await recordWeeklyTaskProgressTx(tx, {
            userId,
            kind: 'hostShow',
            showId: created.id,
            at: created.createdAt,
          });
          return created;
        }),
        { message: showServiceBusyMessage },
      );
    } catch (txError) {
      if (txError.message === 'weeklyShowLimitReached') {
        return res.status(409).json({
          success: false,
          code: 'weeklyShowLimitReached',
          message: `You can host up to ${txError.limit} shows a week. Try again next week.`,
        });
      }
      if (txError.message === 'insufficientFunds') {
        return res.status(400).json({
          success: false,
          code: 'insufficientFunds',
          message: 'Insufficient funds to fund the prize pool',
        });
      }
      throw txError;
    }

    logger.info(
      `Show created: ${show.name} (id=${show.id}) by user ${userId} — prize ${prize} debited, executes ${show.closeDate.toISOString()}`,
    );
    return res.status(201).json({ success: true, data: { show: toCreatedShow(show) } });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, code: 'serviceBusy', message: error.message });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        code: 'showNameTaken',
        message: 'A show with that name already exists',
      });
    }
    logger.error('showController.createShow error:', error);
    return res
      .status(500)
      .json({ success: false, code: 'internalError', message: 'Failed to create show' });
  }
}

// ── Equoria-oey96.13: how many shows this host has made this game-time week ────

export async function getHostingStatus(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    // Equoria-aaycn: the lock a create takes, then the clock, so a read that starts as
    // Premium begins or the week turns never mixes the count of one moment with the limit
    // or the week of another. Held for these reads only.
    const read = prisma.$transaction(async tx => {
      await lockShowHost(tx, userId);
      const now = new Date();
      const weekStartedAt = startOfShowWeek(now);
      const hostedThisWeek = await tx.show.count({
        where: {
          createdByUserId: userId,
          status: { not: 'cancelled' },
          createdAt: { gte: weekStartedAt },
        },
      });
      return {
        hostedThisWeek,
        weeklyLimit: weeklyShowCreationLimit(await readPremiumStatus(tx, userId, now)),
        weekStartedAt: weekStartedAt.toISOString(),
      };
    });
    const data = await withRetryableTxMapping(read, { message: showServiceBusyMessage });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, code: 'serviceBusy', message: error.message });
    }
    logger.error('showController.getHostingStatus error:', error);
    return res.status(500).json({
      success: false,
      code: 'hostingStatusUnavailable',
      message: 'Failed to load hosting status',
    });
  }
}

// ── BA-3: Browse shows ─────────────────────────────────────────────────────────

export async function getShows(req, res) {
  try {
    const { status = 'open', discipline, page = '1', limit = '20' } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    if (isRefusedShowStatus(status)) {
      return res.status(400).json({
        success: false,
        code: 'invalidShowStatus',
        message: `Status must be one of: ${browsableShowStatuses.join(', ')}`,
      });
    }
    if (discipline !== undefined && typeof discipline !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'invalidShowDiscipline',
        message: 'Discipline must be a single value',
      });
    }

    // P-25m: a player never sees a cancelled show, so asking for them lists nothing.
    const where =
      status === 'cancelled' ? { id: { in: [] } } : browseShowsWhere({ status, discipline });

    const { shows, total } = await listBrowseShows(where, { skip, take: limitNum });

    return res.status(200).json({
      success: true,
      data: {
        shows,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error) {
    logger.error('showController.getShows error:', error);
    return res
      .status(500)
      .json({ success: false, code: 'internalError', message: 'Failed to fetch shows' });
  }
}
