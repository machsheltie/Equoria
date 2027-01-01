/**
 * Competitions API client (Equoria-jog8w, Equoria-aodym slice 2).
 *
 * NOTE: distinct from ./api/competitions.ts, which hosts the standalone
 * fetchCompetitions/fetchCompetitionDetails/... function surface used by the
 * competition-entry UI. This module hosts the `competitionsApi` object that
 * the api-client barrel re-exports.
 *
 * Path registry:
 *   GET  /api/v1/competition                        → Competition[]
 *        ?level=N (1-20) lists only the shows open to that level (Equoria-i33ow)
 *   GET  /api/v1/competition/disciplines            → disciplines + details
 *   GET  /api/v1/competition/eligibility/:id/:disc  → eligibility
 *   POST /api/v1/competition/enter                  → entry
 *   GET  /api/v1/competition/show/:showId/entries   → scouting field
 */

import { apiClient } from '../http/apiClient.js';
import type { Competition, EligibilityResult } from './types.js';

/** Scouting field response — GET /api/v1/competition/show/:showId/entries */
export interface ShowFieldEntry {
  entryId: number;
  enteredAt: string;
  horseId: number;
  name: string;
  breed: string | null;
  level: number | null;
  ownerId: string | null;
  ownerName: string | null;
  topStats: Array<{ name: string; value: number }>;
}
export interface ShowFieldResponse {
  success: boolean;
  show: {
    id: number;
    name: string;
    discipline: string;
    entryFee: number;
    status: string;
    closeDate: string | null;
  };
  entryCount: number;
  daysRemaining: number | null;
  entries: ShowFieldEntry[];
}

/**
 * GET /api/v1/competition/show/:showId/entry-options (Equoria-6y89o): the
 * signed-in player's horses judged against one show by the entry
 * transaction's own rules. Parades add the decorations each horse wears and
 * whether its Glitter Spray week covers the run night. No score or breakdown.
 */
export interface ShowEntryOptionHorse {
  horseId: number;
  name: string;
  /** Whether the entry window lists it: while a barn is Active, only the horses in it. */
  offered?: boolean;
  alreadyEntered: boolean;
  eligible: boolean;
  /** The refusal code when not eligible, else null. */
  code: string | null;
  /** The player-facing reason when not eligible, else null. */
  reason: string | null;
  rider: { id: number; name: string } | null;
  groom: { id: number; name: string } | null;
  /** Parades only: the different decorations the horse wears now. */
  decorations?: Array<{ itemId: string; name: string }>;
  /** Parades only: whether Glitter Spray's week covers the run night. */
  glitterSprayOnRunNight?: boolean;
  /** Parades only, sent when true: a spray is on today but gone by the run night. */
  glitterSprayWearsOff?: boolean;
}

export interface ShowEntryOptions {
  show: {
    id: number;
    name: string;
    showType: string;
    discipline: string;
    entryFee: number;
    closeDate: string | null;
    status: string;
    entryOpen: boolean;
    heldBy: 'game' | 'club' | 'player';
    /** Parades only: how many decoration places a horse has (four). */
    decorationPlaces?: number;
    /** Parades only: whether a spray used today would still be on by the run night. */
    glitterSprayTodayLasts?: boolean;
    /** A theme show's material (Q-DESK-981 A), and its pieces for 1st, 2nd and 3rd place. */
    themeMaterial?: { name: string; pieces: number[] };
  };
  horses: ShowEntryOptionHorse[];
}

export interface CompetitionPagination {
  currentPage: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  nextPage: number | null;
  prevPage: number | null;
  startRecord: number;
  endRecord: number;
}

export interface CompetitionListPageParams {
  page?: number;
  limit?: number;
  level?: number;
  discipline?: string;
  dateRange?: string;
  entryFee?: string;
  prize?: string;
  unenteredOnly?: boolean;
  showType?: 'ridden' | 'conformation' | 'parade';
}

export interface CompetitionListPageResult {
  competitions: Competition[];
  pagination: CompetitionPagination;
  /** True when the response carried server pagination metadata (false for bare mock arrays). */
  hasServerPagination: boolean;
}

interface CompetitionListEnvelope {
  success?: boolean;
  data?: Competition[];
  pagination?: Partial<CompetitionPagination>;
}

/**
 * The list endpoint pages its open shows (100 at most per page). A page shorter
 * than the page size is the last one, so the list is walked until then and the
 * Arena filters see every open show, not the first twenty (Equoria-fyoca).
 */
const listPageSize = 100;
// A safety stop against a server that never answers a short page; 100 pages is
// 10,000 open shows, far past anything the game can hold open at once.
const listMaxPages = 100;

function normalizeCompetitionPagination(
  raw: Partial<CompetitionPagination> | undefined,
  page: number,
  limit: number,
  itemCount: number
): CompetitionPagination {
  const currentPage =
    typeof raw?.currentPage === 'number' && raw.currentPage >= 1 ? raw.currentPage : page;
  const pageSize = typeof raw?.pageSize === 'number' && raw.pageSize >= 1 ? raw.pageSize : limit;
  const totalRecords =
    typeof raw?.totalRecords === 'number' && raw.totalRecords >= 0 ? raw.totalRecords : itemCount;
  const totalPages =
    typeof raw?.totalPages === 'number' && raw.totalPages >= 0
      ? raw.totalPages
      : Math.ceil(totalRecords / pageSize);
  const hasNextPage =
    typeof raw?.hasNextPage === 'boolean' ? raw.hasNextPage : currentPage < totalPages;
  const hasPrevPage = typeof raw?.hasPrevPage === 'boolean' ? raw.hasPrevPage : currentPage > 1;
  const startRecord =
    typeof raw?.startRecord === 'number'
      ? raw.startRecord
      : totalRecords > 0
        ? (currentPage - 1) * pageSize + 1
        : 0;
  const endRecord =
    typeof raw?.endRecord === 'number'
      ? raw.endRecord
      : Math.min(currentPage * pageSize, totalRecords);

  return {
    currentPage,
    pageSize,
    totalRecords,
    totalPages,
    hasNextPage,
    hasPrevPage,
    nextPage: raw?.nextPage !== undefined ? raw.nextPage : hasNextPage ? currentPage + 1 : null,
    prevPage: raw?.prevPage !== undefined ? raw.prevPage : hasPrevPage ? currentPage - 1 : null,
    startRecord,
    endRecord,
  };
}

function positiveInt(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : fallback;
}

function buildCompetitionListQuery(
  params: CompetitionListPageParams,
  page: number,
  limit: number
): string {
  const search = new URLSearchParams();
  search.set('page', String(page));
  search.set('limit', String(limit));

  if (params.level !== undefined) {
    search.set('level', String(params.level));
  }
  if (params.discipline && params.discipline !== 'all') {
    search.set('discipline', params.discipline);
  }
  if (params.dateRange && params.dateRange !== 'all') {
    search.set('dateRange', params.dateRange);
  }
  if (params.entryFee && params.entryFee !== 'all') {
    search.set('entryFee', params.entryFee);
  }
  if (params.prize && params.prize !== 'all') {
    search.set('prize', params.prize);
  }
  if (params.unenteredOnly) {
    search.set('unenteredOnly', 'true');
  }
  if (params.showType) {
    search.set('showType', params.showType);
  }
  return search.toString();
}

async function listOpenShowsPage(
  params: CompetitionListPageParams = {}
): Promise<CompetitionListPageResult> {
  const page = positiveInt(params.page, 1);
  const limit = positiveInt(params.limit, 20);
  const query = buildCompetitionListQuery(params, page, limit);
  const envelope = await apiClient.getEnvelope<CompetitionListEnvelope | Competition[]>(
    `/api/v1/competition?${query}`
  );

  if (Array.isArray(envelope)) {
    return {
      competitions: envelope,
      pagination: normalizeCompetitionPagination(undefined, page, limit, envelope.length),
      hasServerPagination: false,
    };
  }

  const competitions = Array.isArray(envelope?.data) ? envelope.data : [];
  const hasServerPagination =
    Boolean(envelope?.pagination) && typeof envelope.pagination?.totalRecords === 'number';
  return {
    competitions,
    pagination: normalizeCompetitionPagination(
      envelope?.pagination,
      page,
      limit,
      competitions.length
    ),
    hasServerPagination,
  };
}

async function listAllOpenShows(
  filters: Pick<CompetitionListPageParams, 'level' | 'showType'> = {}
): Promise<Competition[]> {
  const shows: Competition[] = [];
  for (let page = 1; page <= listMaxPages; page += 1) {
    const rows = await apiClient.get<Competition[]>(
      `/api/v1/competition?${buildCompetitionListQuery(filters, page, listPageSize)}`
    );
    shows.push(...rows);
    if (rows.length < listPageSize) break;
  }
  return shows;
}

export const competitionsApi = {
  list: listAllOpenShows,
  listPage: listOpenShowsPage,
  getDisciplines: () =>
    apiClient.get<{ disciplines: string[]; disciplineDetails: Record<string, unknown>[] }>(
      '/api/v1/competition/disciplines'
    ),
  checkEligibility: (horseId: number, discipline: string) =>
    apiClient.get<{
      horseId: number;
      horseName: string;
      discipline: string;
      eligibility: EligibilityResult;
    }>(`/api/v1/competition/eligibility/${horseId}/${encodeURIComponent(discipline)}`),
  /**
   * The discipline types the horse is active in (0-3), by the rule the entry
   * check uses. Equoria-glwx5.
   */
  getActiveDisciplineTypes: (horseId: number) =>
    apiClient.get<{ horseId: number; activeDisciplineTypes: string[] }>(
      `/api/v1/competition/active-types/${horseId}`
    ),
  enter: (data: { horseId: number; competitionId: number }) =>
    apiClient.post<{ entryId: number; horseId: number; showId: number; entryFee: number }>(
      '/api/v1/competition/enter',
      {
        horseId: data.horseId,
        showId: data.competitionId,
      }
    ),
  /**
   * Scouting (Equoria-lfkw1, UX-spec 11.3.5 / Journey 4). Returns the REAL
   * entered field for an open show: per entered horse breed / level /
   * top-3 stats / entrant (`ownerId` and `ownerName` name the player who
   * entered the horse, not its current owner after a sale; q256), plus
   * header (entry count, max, days remaining, status). Used by
   * CompetitionFieldPreview.
   */
  /** The player's horses judged for one show (Equoria-6y89o). */
  entryOptions: (showId: number) =>
    apiClient.get<ShowEntryOptions>(`/api/v1/competition/show/${showId}/entry-options`),
  getShowField: (showId: number) =>
    apiClient.get<ShowFieldResponse>(`/api/v1/competition/show/${showId}/entries`),
};
