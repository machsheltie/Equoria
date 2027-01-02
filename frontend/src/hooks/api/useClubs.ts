/**
 * useClubs hooks (Epic 19B-3)
 *
 * React Query hooks for the clubs and elections system.
 *   - useClubs()          → { data: { clubs: Club[] }, isLoading, error }
 *   - useMyClubs()        → { data: { memberships: ClubMembership[] }, isLoading }
 *   - useClub(id)         → { data: { club: Club & members }, isLoading }
 *   - useJoinClub()       → mutation(clubId)
 *   - useLeaveClub()      → mutation(clubId)
 *   - useCreateClubParade() → mutation(payload) (club president opens a Parade)
 *   - useClubElections()  → { data: { elections }, isLoading }
 *   - useOpenElectionsCount() → { data: { count }, isLoading }
 *   - useElectionResults()→ { data: { election, candidates, viewer }, isLoading }
 *   - useClubVoteResults()→ { data: { results }, isLoading }
 */

import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clubsApi, ClubType } from '@/lib/api-client';
import type { ClubMember, ClubPageInfo, ClubParadeInput } from '@/lib/api/clubs';
import type { ApiError } from '@/lib/http/types';
import { dropPages } from './pagedReads';

/**
 * The club lists come 100 at a time. Each list hook reads the server's cursor
 * (pageInfo.nextCursor) and joins the pages loaded so far into the one list the
 * screens already read; `hasNextPage` / `fetchNextPage` bring in the next page.
 */
const nextCursorOf = <T extends { pageInfo?: ClubPageInfo }>(last: T) =>
  last.pageInfo?.nextCursor ?? undefined;

export function useClubs(type?: ClubType, category?: string) {
  return useInfiniteQuery({
    queryKey: ['clubs', 'list', type, category],
    queryFn: ({ pageParam }) => clubsApi.getClubs(type, category, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    select: (data) => ({
      clubs: data.pages.flatMap((p) => p.clubs),
      idsByPage: data.pages.map((p) => p.clubs.map((c) => c.id)),
    }),
    staleTime: 5 * 60_000,
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a): the community hub shows
    // an honest error with Try again when this cannot load. The default
    // networkMode 'online' pauses an offline query (no data, no error) instead.
    networkMode: 'always',
  });
}

export function useMyClubs() {
  return useInfiniteQuery({
    queryKey: ['clubs', 'mine'],
    queryFn: ({ pageParam }) => clubsApi.getMyClubs(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    select: (data) => ({
      memberships: data.pages.flatMap((p) => p.memberships),
      idsByPage: data.pages.map((p) => p.memberships.map((m) => m.id)),
    }),
    staleTime: 2 * 60_000,
  });
}

export const clubKey = (id: number) => ['clubs', id] as const;

/** Each player once: who left and came back between two pages is where they joined last. */
function oncePerPlayer(members: ClubMember[]) {
  const last = new Map(members.map((member) => [member.user.id, member]));
  return members.filter((member) => last.get(member.user.id) === member);
}

/** One club with its members loaded so far, in the order they joined (Equoria-1g867). */
export function useClub(id: number) {
  return useInfiniteQuery({
    queryKey: clubKey(id),
    queryFn: async ({ pageParam, client, queryKey }) => {
      try {
        return await clubsApi.getClub(id, pageParam);
      } catch (error) {
        // The club is gone: its members go too, and only a read that succeeds brings them back.
        if ((error as Partial<ApiError> | null)?.statusCode === 404) {
          dropPages(client, { queryKey, exact: true }, error as Error);
        }
        throw error;
      }
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    select: ({ pages }) => ({
      club: { ...pages[0].club, members: oncePerPlayer(pages.flatMap((p) => p.club.members)) },
      idsByPage: pages.map((p) => p.club.members.map((m) => m.id)),
    }),
    enabled: !!id,
    staleTime: 2 * 60_000,
    // Offline, a read says what happened instead of waiting without a word.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

export function useJoinClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => clubsApi.joinClub(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}

export function useLeaveClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => clubsApi.leaveClub(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}

/** A club president opens a club Parade (Equoria-ni6lx); the shows lists then include it. */
export function useCreateClubParade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ClubParadeInput) => clubsApi.createClubParade(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['competitions'] });
    },
  });
}

export function useClubElections(clubId: number) {
  return useInfiniteQuery({
    queryKey: ['clubs', clubId, 'elections'],
    queryFn: ({ pageParam }) => clubsApi.getElections(clubId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    select: (data) => ({ elections: data.pages.flatMap((p) => p.elections) }),
    enabled: !!clubId,
    staleTime: 2 * 60_000,
  });
}

/** A club's finished monthly President votes, newest first (Equoria-wy2jn). */
export function useClubVoteResults(clubId: number) {
  return useInfiniteQuery({
    queryKey: ['clubs', clubId, 'vote-results'],
    queryFn: ({ pageParam }) => clubsApi.getVoteResults(clubId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    select: (data) => ({
      results: data.pages.flatMap((p) => p.results),
      idsByPage: data.pages.map((p) => p.results.map((r) => r.electionId)),
    }),
    staleTime: 30_000,
  });
}

/**
 * Count of elections currently open across the caller's clubs
 * (Equoria-r4cyk: gates the community-hub "Elections open" badge on real
 * election state — the badge renders only when this count is > 0).
 */
export function useOpenElectionsCount() {
  return useQuery({
    queryKey: ['clubs', 'elections', 'open-count'],
    queryFn: () => clubsApi.getOpenElectionsCount(),
    staleTime: 60_000,
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a): the community hub shows
    // an honest error with Try again when this cannot load. The default
    // networkMode 'online' pauses an offline query (no data, no error) instead.
    networkMode: 'always',
  });
}

export function useNominate(electionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (statement: string) => clubsApi.nominate(electionId, statement),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['elections', electionId, 'results'] });
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}

export function useVote(electionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidateId: number) => clubsApi.vote(electionId, candidateId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['elections', electionId, 'results'] });
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}

export function useElectionResults(electionId: number) {
  return useQuery({
    queryKey: ['elections', electionId, 'results'],
    queryFn: () => clubsApi.getResults(electionId),
    enabled: !!electionId,
    staleTime: 60_000,
  });
}

export function useTransferLeadership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clubId, newPresidentId }: { clubId: number; newPresidentId: string }) =>
      clubsApi.transferLeadership(clubId, newPresidentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}
