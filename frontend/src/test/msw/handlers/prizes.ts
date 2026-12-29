import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

interface CareerRow {
  horseId: number;
  horseName: string;
  discipline: string;
  placement: number | null;
  prizeMoney: number;
}

/**
 * What the prize-history route sends beside the rows (Equoria-qwq3t): the whole
 * career's figures and the drop-down lists, neither changed by the filters.
 * `career` is every result of the player, not only the page being answered.
 */
export function careerFields(career: CareerRow[]) {
  const totalWins = career.filter((row) => row.placement === 1).length;
  return {
    summary: {
      totalCompetitions: career.length,
      totalWins,
      winRate: career.length > 0 ? Math.round((totalWins / career.length) * 10000) / 100 : 0,
      totalPrizeMoney: career.reduce((sum, row) => sum + row.prizeMoney, 0),
    },
    filterOptions: {
      horses: [...new Map(career.map((row) => [row.horseId, row.horseName]))].map(([id, name]) => ({
        id,
        name,
      })),
      disciplines: [...new Set(career.map((row) => row.discipline))].sort(),
    },
  };
}

/**
 * Prize history / XP history handlers. (The horse prize-summary handler went with
 * its route: q151, Equoria-s6cd0.)
 * Registered after the competition-results block, before leaderboards.
 * First-match-wins order preserved.
 *
 * (Equoria-o3try) The claim-prizes POST handler was removed: the frontend
 * prize-claim concept was deleted (prizes auto-credit; no claim/XP backing in
 * the data model). No production code or test posts to
 * /competition/:id/claim-prizes any more. The now-unused backend route was
 * subsequently removed under Equoria-m1jmb.
 */
export const prizeHandlers = [
  // Prize System - User Prize History
  http.get(`${base}/api/v1/users/:userId/prize-history`, ({ params, request }) => {
    const userId = params.userId as string;
    const url = new URL(request.url);
    const dateRange = url.searchParams.get('dateRange');
    const horseId = url.searchParams.get('horseId');
    const discipline = url.searchParams.get('discipline');

    // Return 404 for error-user (error test case)
    if (userId === 'error-user') {
      return HttpResponse.json({ status: 'error', message: 'User not found' }, { status: 404 });
    }

    // Return empty for new-user (empty history test case). The real backend
    // wraps rows in `{ prizeHistory, pagination }` (Equoria-i3l23), so empty
    // history is an empty `prizeHistory` array — NOT a bare `data: []`.
    if (userId === 'new-user') {
      return HttpResponse.json({
        success: true,
        data: {
          prizeHistory: [],
          pagination: { total: 0, limit: 20, offset: 0, hasMore: false },
          ...careerFields([]),
        },
      });
    }

    // Full prize history data — REAL backend row shape (Equoria-i3l23):
    // `competitionResultId` (not transactionId/competitionId), integer
    // `placement` (Equoria-f46tb), `runDate` (not date), and NO xpGained/claimed/
    // claimedAt (those columns do not exist in the CompetitionResult model). The
    // frontend `fetchPrizeHistory` maps these rows into the UI `PrizeTransaction`
    // shape; this handler must match what the route really emits so the unit
    // tests exercise the real mapper.
    let prizeHistory = [
      {
        competitionResultId: 1,
        competitionName: 'Spring Dressage Championship',
        horseId: 1,
        horseName: 'Thunder',
        discipline: 'dressage',
        placement: 1,
        prizeMoney: 2500,
        runDate: '2026-03-15T10:00:00Z',
      },
      {
        competitionResultId: 2,
        competitionName: 'Winter Jumping Series',
        horseId: 2,
        horseName: 'Storm',
        discipline: 'jumping',
        placement: 2,
        prizeMoney: 1500,
        runDate: '2026-02-10T14:00:00Z',
      },
      {
        competitionResultId: 3,
        competitionName: 'Regional Eventing Finals',
        horseId: 1,
        horseName: 'Thunder',
        discipline: 'eventing',
        placement: 3,
        prizeMoney: 1000,
        runDate: '2026-01-25T09:00:00Z',
      },
      {
        competitionResultId: 4,
        competitionName: 'Holiday Dressage Cup',
        horseId: 1,
        horseName: 'Thunder',
        discipline: 'dressage',
        placement: 1,
        prizeMoney: 2000,
        runDate: '2025-12-20T10:00:00Z',
      },
    ];

    const career = careerFields(prizeHistory);

    // Apply filters (the real route filters server-side; mirror that here).
    if (horseId) {
      prizeHistory = prizeHistory.filter((p) => p.horseId === Number(horseId));
    }
    if (discipline) {
      prizeHistory = prizeHistory.filter((p) => p.discipline === discipline);
    }
    if (dateRange && dateRange !== 'all') {
      const now = new Date('2026-03-20');
      const days = dateRange === '7days' ? 7 : dateRange === '30days' ? 30 : 90;
      const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      prizeHistory = prizeHistory.filter((p) => new Date(p.runDate) >= cutoff);
    }

    return HttpResponse.json({
      success: true,
      data: {
        prizeHistory,
        pagination: {
          total: prizeHistory.length,
          limit: 20,
          offset: 0,
          hasMore: false,
        },
        ...career,
      },
    });
  }),

  // (Equoria-0fw18) Deleted dead /api/horses/:horseId/level-info handler — no
  // api-client call (horses.ts exposes getXP, not level-info) and
  // no test referenced it.

  // Horse Points status (GET /:id/xp, horseXpController.getHorseXpStatus shape):
  // the horse page's Points bar and Show Record read it (Equoria-a0fim/b4msy).
  http.get(`${base}/api/v1/horses/:horseId/xp`, ({ params }) =>
    HttpResponse.json({
      success: true,
      data: {
        horseId: Number(params.horseId),
        horseName: 'Thunder',
        currentXP: 450,
        availableStatPoints: 0,
        nextStatPointAt: 1000,
        xpToNextStatPoint: 550,
        pointsPerStatPoint: 1000,
      },
    })
  ),

  // (Equoria-0fw18) Deleted dead /api/horses/add-xp handler — no api-client
  // call and no test referenced it (manual XP-add is a backend-only/admin path,
  // not exposed in the frontend client).

  // (Equoria-o3try) Removed the /api/v1/competition/:id/claim-prizes POST
  // handler — the frontend claim concept was deleted (prizes auto-credit; no
  // claim/XP data-model backing). No production code or test references it now.
];
