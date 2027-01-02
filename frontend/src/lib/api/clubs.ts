/**
 * Clubs API client (Equoria-rfsml).
 *
 *   GET    /api/v1/clubs                               → { clubs: Club[] }
 *   GET    /api/v1/clubs/mine                          → { memberships: ClubMembership[] }
 *   GET    /api/v1/clubs/:id                           → { club: Club & members }, a page of members
 *   POST   /api/v1/clubs/:id/join                      → { membership: ClubMembership }
 *   DELETE /api/v1/clubs/:id/leave                     → void
 *   GET    /api/v1/clubs/:id/elections                 → { elections: ClubElection[] }
 *   GET    /api/v1/clubs/elections/open-count          → { count: number }
 *   POST   /api/v1/clubs/elections/:id/nominate        → void
 *   POST   /api/v1/clubs/elections/:id/vote            → void
 *   GET    /api/v1/clubs/elections/:id/results         → { election, candidates, viewer }
 *   GET    /api/v1/clubs/:id/vote-results              → { results: PresidentVoteResult[] }
 *   PATCH  /api/v1/clubs/:id/transfer-leadership       → { success: true }
 *   POST   /api/v1/shows/club                          → { show } (a club president opens a Parade)
 */

import { apiClient } from '../http/apiClient.js';

export type ClubType = 'discipline' | 'breed';
export type ClubRole = 'member' | 'president';
export type ElectionStatus = 'upcoming' | 'open' | 'closed';

export interface Club {
  id: number;
  name: string;
  type: ClubType;
  category: string;
  description: string;
  /** The president; null until the first vote of a club the Owner created is won. */
  leader: { id: string; username: string } | null;
  memberCount: number;
  createdAt: string;
}

export interface ClubMembership {
  id: number;
  club: Club;
  role: ClubRole;
  joinedAt: string;
}

/** Shape of a single member entry inside a club's member list (GET /api/v1/clubs/:id). */
export interface ClubMember {
  id: number;
  user: { id: string; username: string };
  role: ClubRole;
  joinedAt: string;
}

/** What a club president sets when the club opens a Parade (Equoria-ni6lx). */
export interface ClubParadeInput {
  clubId: number;
  name: string;
  discipline: string;
  entryFee: number;
}

export interface ClubParade {
  id: number;
  name: string;
  discipline: string;
  entryFee: number;
  runDate: string;
}

export interface ClubElection {
  id: number;
  clubId: number;
  position: string;
  status: ElectionStatus;
  startsAt: string;
  endsAt: string;
  /** The tied round this one decides; null for a monthly vote. */
  runoffOfId: number | null;
}

/** The reader's own part in one vote (Equoria-wy2jn). */
export interface ElectionViewer {
  votedCandidateId: number | null;
  standing: boolean;
}

/** A finished monthly President vote: no winner when nobody was elected. */
export interface PresidentVoteResult {
  electionId: number;
  /** 'YYYY-MM', the Eastern month the vote opened in. */
  month: string;
  winnerName: string | null;
  votes: number | null;
  runoff: boolean;
  /** Nobody was elected and the president kept the post; false when the club had none yet. */
  presidentStayed: boolean;
}

export interface ElectionCandidate {
  id: number;
  user: { id: string; username: string };
  statement: string;
  voteCount: number;
}

/**
 * The lists answer at most 100 at a time (Equoria-cmw85.22). `nextCursor` is the
 * server's own cursor for the following page, null on the last one.
 */
export interface ClubPageInfo {
  nextCursor: string | null;
  hasMore: boolean;
}

const withCursor = (params: URLSearchParams, cursor?: string) => {
  if (cursor) params.set('cursor', cursor);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};

export const clubsApi = {
  getClubs: (type?: ClubType, category?: string, cursor?: string) => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (category) params.set('category', category);
    return apiClient.get<{ clubs: Club[]; pageInfo?: ClubPageInfo }>(
      `/api/v1/clubs${withCursor(params, cursor)}`
    );
  },
  getMyClubs: (cursor?: string) =>
    apiClient.get<{ memberships: ClubMembership[]; pageInfo?: ClubPageInfo }>(
      `/api/v1/clubs/mine${withCursor(new URLSearchParams(), cursor)}`
    ),
  getClub: (id: number, cursor?: string) =>
    apiClient.get<{ club: Club & { members: ClubMember[] }; pageInfo?: ClubPageInfo }>(
      `/api/v1/clubs/${id}${withCursor(new URLSearchParams(), cursor)}`
    ),
  joinClub: (id: number) =>
    apiClient.post<{ membership: ClubMembership }>(`/api/v1/clubs/${id}/join`, {}),
  leaveClub: (id: number) => apiClient.delete<void>(`/api/v1/clubs/${id}/leave`),
  getElections: (clubId: number, cursor?: string) =>
    apiClient.get<{ elections: ClubElection[]; pageInfo?: ClubPageInfo }>(
      `/api/v1/clubs/${clubId}/elections${withCursor(new URLSearchParams(), cursor)}`
    ),
  /** Count of open elections across the caller's clubs — Equoria-r4cyk. */
  getOpenElectionsCount: () =>
    apiClient.get<{ count: number }>('/api/v1/clubs/elections/open-count'),
  nominate: (electionId: number, statement: string) =>
    apiClient.post<void>(`/api/v1/clubs/elections/${electionId}/nominate`, { statement }),
  vote: (electionId: number, candidateId: number) =>
    apiClient.post<void>(`/api/v1/clubs/elections/${electionId}/vote`, { candidateId }),
  getResults: (electionId: number) =>
    apiClient.get<{
      election: ClubElection;
      candidates: ElectionCandidate[];
      viewer: ElectionViewer;
    }>(`/api/v1/clubs/elections/${electionId}/results`),
  getVoteResults: (clubId: number, cursor?: string) =>
    apiClient.get<{ results: PresidentVoteResult[]; pageInfo?: ClubPageInfo }>(
      `/api/v1/clubs/${clubId}/vote-results${withCursor(new URLSearchParams(), cursor)}`
    ),
  /** The club pays the Parade's prize from its treasury; fee and prize cannot change afterwards. */
  createClubParade: (payload: ClubParadeInput) =>
    apiClient.post<{ show: ClubParade }>('/api/v1/shows/club', { ...payload, showType: 'parade' }),
  transferLeadership: (clubId: number, newPresidentId: string) =>
    apiClient.patch<{ success: true }>(`/api/v1/clubs/${clubId}/transfer-leadership`, {
      newPresidentId,
    }),
};
