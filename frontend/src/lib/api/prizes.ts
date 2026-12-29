/**
 * Prizes API Functions
 *
 * Provides API functions for the prize system:
 * - Fetching user prize transaction history
 * - Fetching horse prize summaries
 *
 * Uses the centralized apiClient for authentication and error handling.
 *
 * NOTE (Equoria-o3try): the frontend prize-claim concept was removed. Prizes
 * auto-credit at competition settlement — there is no claimed/claimedAt/xpGained
 * backing in the CompetitionResult data model, so a "Claim" affordance would
 * lie about system state (Constitution §2). `claimCompetitionPrizes` and its
 * `PrizeClaimResult` type were deleted here; prize history is display-only.
 * The now-unused backend `POST /api/v1/competition/:id/claim-prizes` route was
 * subsequently removed under Equoria-m1jmb.
 */

import { apiClient } from '@/lib/api-client';

/**
 * Filter options for prize transaction history
 */
export interface TransactionFilters {
  dateRange?: 'all' | '7days' | '30days' | '90days';
  horseId?: number;
  discipline?: string;
}

/**
 * One page of the history: the filters, which rows, and in what order
 * (Equoria-qwq3t). The server does all three; left out, it answers with the
 * newest 20.
 */
export interface PrizeHistoryQuery extends TransactionFilters {
  limit?: number;
  offset?: number;
  sortBy?: 'date' | 'prize' | 'placement';
  sortDirection?: 'asc' | 'desc';
}

/**
 * Individual prize transaction record (UI shape consumed by the page/components).
 *
 * NOTE (Equoria-i3l23): this is the FRONTEND-facing shape. The real backend
 * `GET /api/v1/users/:userId/prize-history` does NOT emit this shape directly —
 * it returns an object `{ prizeHistory: BackendPrizeHistoryRow[], pagination }`
 * whose rows use different field names (`competitionResultId`, `runDate`) and a
 * STRING `placement` ("1st"/"2nd"/null), and which has no XP or claim-state
 * columns in the data model. `fetchPrizeHistory` unwraps + maps that real shape
 * into this UI shape via `mapBackendRowToTransaction`. The mock/MSW handlers
 * MUST emit the real backend shape so unit tests exercise the real mapper.
 */
export interface PrizeTransaction {
  transactionId: string;
  date: string;
  competitionId: number;
  competitionName: string;
  horseId: number;
  horseName: string;
  discipline: string;
  placement: number;
  prizeMoney: number;
  claimed: boolean;
  claimedAt?: string;
}

/**
 * Raw per-row shape emitted by the real backend
 * `GET /api/v1/users/:userId/prize-history` (see
 * backend/modules/users/routes/userRoutes.mjs — the `formatted` map). The
 * backend serializes raw `CompetitionResult` rows, so:
 * - `competitionResultId` is the result PK (there is no separate competitionId);
 * - `placement` is the integer rank or null (Equoria-f46tb; it used to be a
 *   string, "1st" or "1");
 * - `runDate` is the date (there is no `date`);
 * - there is NO `xpGained`, `claimed`, or `claimedAt` — the data model
 *   (CompetitionResult) has no XP or claim-state columns.
 */
export interface BackendPrizeHistoryRow {
  competitionResultId: number;
  competitionName: string;
  horseName: string;
  horseId: number;
  placement: number | null;
  prizeMoney: number;
  discipline: string;
  runDate: string;
  // Tolerated-if-present (a future backend may add these). The current backend
  // omits them; the mapper defaults them honestly when absent.
  claimed?: boolean;
  claimedAt?: string;
}

/** The player's whole career, the same figures Profile shows. No filter changes it. */
export interface PrizeHistorySummary {
  totalCompetitions: number;
  totalWins: number;
  /** Percent, 0 to 100. */
  winRate: number;
  totalPrizeMoney: number;
}

/**
 * Object shape the real backend wraps the rows in (after the api-client
 * unwraps the outer `{ success, data }` envelope). `pagination.total` counts the
 * results the filters match; `summary` and `filterOptions` cover the whole
 * career (Equoria-qwq3t).
 */
export interface BackendPrizeHistoryResponse {
  prizeHistory: BackendPrizeHistoryRow[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
  summary: PrizeHistorySummary;
  filterOptions: {
    horses: Array<{ id: number; name: string }>;
    disciplines: string[];
  };
}

/** One page of prize history, as the page consumes it. */
export interface PrizeHistory {
  transactions: PrizeTransaction[];
  /** How many results the filters match; null while a new filter is loading. */
  total: number | null;
  summary: PrizeHistorySummary;
  /** Every horse and discipline of the career, for the drop-downs. */
  horses: Array<{ id: number; name: string }>;
  disciplines: string[];
}

/**
 * The numeric placement the UI components compare/sort on. A null placement
 * (placeholder results) maps to 0, which the row renderer displays honestly as
 * "-" (no medal), rather than fabricating a rank.
 */
export function parsePlacement(placement: number | null | undefined): number {
  return typeof placement === 'number' && Number.isFinite(placement) ? placement : 0;
}

/**
 * Map one real backend prize-history row to the UI `PrizeTransaction` shape.
 *
 * Field reconciliation (Equoria-i3l23):
 * - transactionId  ← String(competitionResultId)  (UI needs a stable key)
 * - competitionId  ← competitionResultId           (the CompetitionResult id is
 *                    the stable identity the UI keys rows off; the former
 *                    claim endpoint that also used it was removed under
 *                    Equoria-m1jmb)
 * - date           ← runDate
 * - placement      ← parsePlacement(placement)
 * - no Horse Points figure: the backend records none per row, and an unrecorded
 *   value is never a fake zero (Equoria-q4uem.15; horse XP is Horse Points,
 *   owner ruling 2026-10-07)
 * - claimed        ← row.claimed ?? true  (history rows are settled records;
 *                    the data model has no claim-state column, so there is no
 *                    honest per-row "unclaimed" status to surface)
 * - claimedAt      ← row.claimedAt ?? runDate
 */
export function mapBackendRowToTransaction(row: BackendPrizeHistoryRow): PrizeTransaction {
  return {
    transactionId: String(row.competitionResultId),
    date: row.runDate,
    competitionId: row.competitionResultId,
    competitionName: row.competitionName,
    horseId: row.horseId,
    horseName: row.horseName,
    discipline: row.discipline,
    placement: parsePlacement(row.placement),
    prizeMoney: Number(row.prizeMoney) || 0,
    claimed: row.claimed ?? true,
    claimedAt: row.claimedAt ?? row.runDate,
  };
}

/**
 * API Error structure for prize operations
 */
export interface PrizeApiError {
  message: string;
  status: string;
  statusCode: number;
}

/**
 * Fetch one page of a user's prize history, with the count, the career's figures
 * and the drop-down lists that go with it.
 *
 * @example
 * const { transactions, total } = await fetchPrizeHistory('user-uuid', {
 *   dateRange: '30days',
 *   offset: 20,
 * });
 */
export async function fetchPrizeHistory(
  userId: string,
  query: PrizeHistoryQuery = {}
): Promise<PrizeHistory> {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') {
      params.append(name, String(value));
    }
  }
  const queryString = params.toString() ? `?${params.toString()}` : '';

  // The api-client unwraps the outer `{ success, data }` envelope, so this
  // resolves to the backend's inner `data` object, whose rows are mapped into
  // the UI `PrizeTransaction` shape (Equoria-i3l23).
  const { prizeHistory, pagination, summary, filterOptions } =
    await apiClient.get<BackendPrizeHistoryResponse>(
      `/api/v1/users/${userId}/prize-history${queryString}`
    );

  return {
    transactions: prizeHistory.map(mapBackendRowToTransaction),
    total: pagination.total,
    summary,
    horses: filterOptions.horses,
    disciplines: filterOptions.disciplines,
  };
}

// fetchHorsePrizeSummary went with GET /horses/:id/prize-summary (owner ruling q151,
// Equoria-s6cd0): no screen called it; GET /horses/:id/competition-history has the same facts.
