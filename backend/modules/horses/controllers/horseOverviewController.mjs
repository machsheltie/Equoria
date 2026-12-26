/**
 * Horse Overview Controller
 *
 * Equoria-xod8b (child A of Equoria-mh937): extracted from horseController.mjs.
 * Owns the competition-history endpoint. (getHorsePersonalityImpact went with
 * GET /horses/:id/personality-impact: q151, Equoria-s6cd0.)
 * No behavior changes — functions moved verbatim.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  InvalidCursorError,
  findKeysetPage,
  readKeysetParams,
} from '../../../utils/paginationHelper.mjs';
import { computeHorsePrestige, getHorsePrestigeRecord } from '../services/horsePrestige.mjs';

/**
 * GET /api/horses/:horseId/competition-history
 *
 * Returns per-horse competition history + aggregated statistics in the
 * `CompetitionHistoryData` shape consumed by the
 * `useHorseCompetitionHistory` frontend hook. Powers the /my-stable Hall of
 * Fame career display.
 *
 * Story 21S-4: closes the missing endpoint.
 */
export async function getHorseCompetitionHistory(req, res, next) {
  try {
    const { horseId: horseIdParam } = req.params;
    const horseId = parseInt(horseIdParam, 10);

    if (isNaN(horseId) || horseId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid horse ID' });
    }

    const horse = await prisma.horse.findUnique({
      where: { id: horseId },
      select: { id: true, name: true, userId: true },
    });

    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }

    // Equoria-r54u9: ownership guard. Competition history (prizeWon, entrant
    // counts, score progression) is PII-equivalent — it reconstructs another
    // user's full earnings + stalking-grade show targeting. Return 404 (same
    // envelope as missing horse, CWE-639) on any non-owner access.
    if (horse.userId !== req.user.id) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }

    // The career statistics cover EVERY result, read as one grouped aggregate over
    // the placements rather than every row; the list below is one keyset page
    // (Equoria-cmw85.22), newest first, ties on the run date broken by id.
    const placementGroups = await prisma.competitionResult.groupBy({
      by: ['placement'],
      where: { horseId },
      _count: { _all: true },
      _sum: { prizeWon: true },
    });

    const totalCompetitions = placementGroups.reduce((sum, g) => sum + g._count._all, 0);

    if (totalCompetitions === 0) {
      return res.json({
        horseId,
        horseName: horse.name,
        statistics: {
          totalCompetitions: 0,
          wins: 0,
          secondPlaces: 0,
          thirdPlaces: 0,
          top3Finishes: 0,
          winRate: 0,
          totalPrizeMoney: 0,
          averagePlacement: 0,
          bestPlacement: 0,
          prestige: 0,
        },
        competitions: [],
        pageInfo: { nextCursor: null, hasMore: false },
      });
    }

    let wins = 0;
    // 2nd and 3rd place counts for the horse page's Wins / Places / Shows
    // (Equoria-b4msy, owner request 2026-10-28).
    let secondPlaces = 0;
    let thirdPlaces = 0;
    let top3Finishes = 0;
    let totalPrizeMoney = 0;
    let placementSum = 0;
    let placementCount = 0;
    let bestPlacement = Number.POSITIVE_INFINITY;

    for (const g of placementGroups) {
      const p = parseCompetitionPlacement(g.placement);
      const n = g._count._all;
      if (p === 1) {
        wins += n;
      }
      if (p === 2) {
        secondPlaces += n;
      }
      if (p === 3) {
        thirdPlaces += n;
      }
      if (p > 0 && p <= 3) {
        top3Finishes += n;
      }
      if (p > 0) {
        placementSum += p * n;
        placementCount += n;
        if (p < bestPlacement) {
          bestPlacement = p;
        }
      }
      totalPrizeMoney += Number(g._sum.prizeWon ?? 0);
    }

    if (bestPlacement === Number.POSITIVE_INFINITY) {
      bestPlacement = 0;
    }

    const winRate = totalCompetitions > 0 ? (wins / totalCompetitions) * 100 : 0;
    const averagePlacement = placementCount > 0 ? placementSum / placementCount : 0;

    const { limit, cursor, skip } = readKeysetParams(req.query, { def: 100, max: 100 });
    const { items: results, pageInfo } = await findKeysetPage(
      args => prisma.competitionResult.findMany(args),
      {
        where: { horseId },
        sort: [
          { key: 'runDate', dir: 'desc', type: 'date' },
          { key: 'id', dir: 'desc', type: 'int' },
        ],
        limit,
        cursor,
        skip,
        extra: {
          select: {
            id: true,
            score: true,
            placement: true,
            discipline: true,
            runDate: true,
            showName: true,
            prizeWon: true,
            showId: true,
            show: {
              select: {
                id: true,
                name: true,
                // Equoria-r54u9: dropped _count.competitionResults — entrant count
                // leaks competitive intel across all show participants. Frontend
                // hook does not display it; remove from public projection.
              },
            },
          },
        },
      },
    );

    const competitions = results.map(r => ({
      competitionId: r.showId,
      competitionName: r.show?.name ?? r.showName,
      discipline: r.discipline,
      date: r.runDate,
      placement: parseCompetitionPlacement(r.placement),
      // Equoria-r54u9: totalParticipants previously derived from
      // r.show._count.competitionResults — that aggregate count leaks
      // competitive intel about ALL show participants when the endpoint
      // returns data for a single horse. The _count projection has been
      // dropped above; this field stays 0 by design. If a future UX needs
      // a per-show participant count for the OWNER's own results, fetch it
      // via an authenticated /shows/:id/participants endpoint that enforces
      // its own ownership / event-attendance check.
      totalParticipants: 0,
      finalScore: Number(r.score),
      prizeMoney: Number(r.prizeWon ?? 0),
      // xpGained: omitted — not stored in CompetitionResult and cannot be reliably
      // derived without a schema change (Equoria-aenc). Remove the misleading zero.
    }));

    return res.json({
      horseId,
      horseName: horse.name,
      statistics: {
        totalCompetitions,
        wins,
        secondPlaces,
        thirdPlaces,
        top3Finishes,
        winRate: Math.round(winRate * 100) / 100,
        totalPrizeMoney,
        averagePlacement: Math.round(averagePlacement * 100) / 100,
        bestPlacement,
        // Equoria-jyf8c (Q-3F-3, Q-3F-3-FINAL): the placing Prestige of the horse's Prestige Event
        // Ledger rows plus its title awards (Equoria-jyf8c.8).
        prestige: await computeHorsePrestige(horseId),
      },
      competitions,
      pageInfo,
    });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[horseController.getHorseCompetitionHistory] Error: ${error.message}`);
    return next ? next(error) : res.status(500).json({ success: false, message: 'Internal error' });
  }
}

/**
 * Parse a placement string like "1st", "3rd", "5th", or "4" into its
 * numeric rank. Returns 0 when no numeric prefix is found.
 *
 * Duplicated locally for locality — shared util can be extracted if a
 * third consumer shows up.
 */
function parseCompetitionPlacement(placement) {
  if (placement === null || placement === undefined) {
    return 0;
  }
  if (typeof placement === 'number') {
    return placement;
  }
  const str = String(placement).trim();
  const match = str.match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * GET /api/v1/horses/:horseId/prestige (Equoria-2eylq, owner ruling Q-DESK-850 A)
 *
 * The horse page's Prestige record: overall total, total per competition type
 * and the shows that earned it, from the Prestige Event Ledger, plus the titles
 * the horse has won and their Prestige (award rows, Equoria-jyf8c.8), which the
 * totals include, and its Prestige ranks (Equoria-jyf8c.6). Any signed-in player
 * may read it (owner ruling Q-DESK-918 B, Equoria-2pptw), like Show Results; a
 * missing horse answers 404. The body holds no owner or breeder data (Q-DESK-852 C)
 * and nothing about how a rank was reached. Read-only.
 */
export async function getHorsePrestige(req, res, next) {
  try {
    const horseId = parseInt(req.params.horseId, 10);
    if (!Number.isInteger(horseId) || horseId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid horse ID' });
    }
    const horse = await prisma.horse.findUnique({
      where: { id: horseId },
      select: { id: true, userId: true },
    });
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }
    const viewerId = req.user?.id;
    const record = await getHorsePrestigeRecord(horseId, prisma, {
      includeUnsettled: Boolean(viewerId) && horse.userId === viewerId,
    });
    return res.json({ success: true, horseId, ...record });
  } catch (error) {
    logger.error(`[horseOverviewController.getHorsePrestige] Error: ${error.message}`);
    return next ? next(error) : res.status(500).json({ success: false, message: 'Internal error' });
  }
}
