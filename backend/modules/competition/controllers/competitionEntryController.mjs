/**
 * POST /api/v1/competition/enter, the game's show-entry door (the Shows page and
 * the show entry modal call it through competitionsApi.enter).
 *
 * Moved out of routes/competitionRoutes.mjs unchanged (Equoria-xfzxz) when the
 * duplicate POST /shows/:id/enter door was removed (owner ruling Q-DESK-511 A),
 * so the settlement suites that fund shows by calling the entry handler directly
 * now enter through this one. The route keeps its validators and the horse
 * ownership check (requireOwnership) in front of it.
 *
 * Request body: { horseId, showId }.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { teamShowType } from '../../../constants/teamEvents.mjs';
import logger from '../../../utils/logger.mjs';
import { entryWindowRefusal } from '../rules/showEntryWindow.mjs';
import { EntryRefusalError, sendEntryRefusal } from '../services/entryEligibility.mjs';
import {
  getShowForEntry,
  conformationEntryOnlyMessage,
  enterShowDeferredTx,
  hasExistingShowEntry,
  teamEntryOnlyMessage,
} from '../services/competitionRouteQueries.mjs';

export async function enterCompetitionShow(req, res) {
  try {
    const { horseId, showId } = req.body;
    const userId = req.user.id;

    logger.info(
      `[competitionRoutes.POST /enter] User ${userId} entering horse ${horseId} in show ${showId}`,
    );

    // Ownership validated by requireOwnership middleware (Equoria-8ug7); the
    // entry rules read the horse inside the entry transaction (B9).

    // ── Equoria-kacla: DEFERRED ENTRY ONLY ──────────────────────────────
    // This endpoint used to write a pre-scored row into competitionResult
    // (score 0, placement null) — a parallel, NON-canonical entry record
    // the nightly cron never reads, AND it never credited the show creator
    // (violating nx8t1 R7). The frontend `competitionsApi.enter` still
    // calls this route, so per the 21R doctrine it must keep working — but
    // on the CORRECT semantics. We now perform the exact canonical
    // deferred-entry transaction (showEntryTx.enterShowTx): open +
    // window guards, ShowEntry row (the table the cron executes), entrant
    // debited, creator credited. NO instant execution, NO results returned.
    const show = await getShowForEntry(showId);

    if (!show) {
      return res
        .status(404)
        .json({ success: false, code: 'showNotFound', message: 'Show not found' });
    }
    if (show.showType === 'conformation') {
      return res.status(400).json({
        success: false,
        code: 'conformationEntryOnly',
        message: conformationEntryOnlyMessage,
      });
    }
    if (show.showType === teamShowType) {
      return res.status(400).json({
        success: false,
        code: 'teamEntryOnly',
        message: teamEntryOnlyMessage,
      });
    }

    // 7-day window guards (nx8t1): only an open show inside its entry
    // window accepts entries; scoring is exclusively the cron's job.
    // The one window rule gives the reason (Equoria-z3xhx); the entry
    // transaction decides again. getShowForEntry does not carry openDate.
    const opening = await prisma.show.findUnique({
      where: { id: showId },
      select: { openDate: true },
    });
    const notTakingEntries = entryWindowRefusal({ ...show, openDate: opening?.openDate ?? null });
    if (notTakingEntries) {
      // A horse already in this show is told that first, as in the show list, on the
      // entry screen and, for a show that takes entries, in the transaction below.
      if (await hasExistingShowEntry(showId, horseId)) {
        sendEntryRefusal(res, new EntryRefusalError('alreadyEntered'));
        return res;
      }
      return res.status(409).json({ success: false, ...notTakingEntries });
    }

    // Equoria-576c0 B9: the horse's entry rules (age 3-20, rider, Gaited,
    // double entry, health) run inside enterShowDeferredTx through the
    // shared checkEntryEligibility, the same check as the conformation entry.

    // Equoria-nx8t1 R7: atomically debit the entrant the entryFee, CREDIT
    // the show creator the same amount, and create the canonical ShowEntry
    // — all in one transaction. The conditional updateMany (money >=
    // entryFee) is the atomic insufficient-funds guard and closes a
    // concurrent-spend race.

    let entry;
    try {
      // Service-layer atomic deferred-entry transaction (Equoria-becrm)
      entry = await enterShowDeferredTx({ show, showId, horseId, userId });
    } catch (txError) {
      // A refused entry rolled back in full (the rules run first in the tx).
      if (sendEntryRefusal(res, txError)) {
        return res;
      }
      if (txError.message === 'insufficientFunds') {
        return res.status(402).json({
          success: false,
          code: 'insufficientFunds',
          message: 'Insufficient funds for entry fee',
        });
      }
      // Equoria-8pb6w: the show was claimed by the executor between the
      // pre-tx guard and the tx-internal status recheck — reject the late
      // entry rather than let a fee land on an already-scoring show.
      if (txError.message === 'entryClosed') {
        return res.status(409).json({
          success: false,
          code: 'showNotOpen',
          message: 'This show is no longer accepting entries',
        });
      }
      if (txError.code === 'P2002') {
        return res.status(409).json({
          success: false,
          code: 'alreadyEntered',
          message: 'Horse is already entered in this show',
        });
      }
      throw txError;
    }

    logger.info(
      `[competitionRoutes.POST /enter] Horse ${horseId} entered show ${showId} by user ${userId} (deferred — cron will score at closeDate)`,
    );

    // Same response shape the frontend `competitionsApi.enter` expects:
    // { entryId, horseId, showId, entryFee }. Crucially NO results /
    // placement / score — the cron produces those at day 7.
    res.status(201).json({
      success: true,
      message: 'Horse entered. The show runs 7 days after it was created.',
      data: {
        entryId: entry.id,
        horseId,
        showId,
        entryFee: show.entryFee,
      },
    });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, code: 'serviceBusy', message: error.message });
    }
    logger.error(`[competitionRoutes.POST /enter] Error: ${error.message}`);
    // Stable codes on server errors (Equoria-576c0 B9), carried over from the
    // removed duplicate door POST /shows/:id/enter (Equoria-xfzxz).
    res.status(500).json({
      success: false,
      code: 'internalError',
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong',
    });
  }
}
