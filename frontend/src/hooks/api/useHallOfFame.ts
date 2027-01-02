/**
 * Hall of Fame hooks (Equoria-vb1n0).
 */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import {
  hallOfFameApi,
  type HallOfFameData,
  type HallOfFameVoteRecord,
  type HorseHallOfFameStatus,
} from '@/lib/api/hallOfFame';
import { answerInTime, lostOn408 } from '@/lib/http/answerInTime';

export const hallOfFameKeys = {
  all: ['hall-of-fame'] as const,
  horse: (horseId: number) => ['hall-of-fame', 'horse', horseId] as const,
};

export const useHallOfFame = () =>
  useQuery<HallOfFameData, ApiError>({
    queryKey: hallOfFameKeys.all,
    queryFn: hallOfFameApi.get,
    staleTime: 60 * 1000,
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a): offline ends in an
    // error with Try again, never a paused (endless) loading state.
    networkMode: 'always',
  });

export const useHorseHallOfFameStatus = (horseId: number, enabled: boolean) =>
  useQuery<HorseHallOfFameStatus, ApiError>({
    queryKey: hallOfFameKeys.horse(horseId),
    queryFn: () => hallOfFameApi.horseStatus(horseId),
    enabled: enabled && Boolean(horseId),
    staleTime: 60 * 1000,
  });

export const useNominateHorse = (horseId: number) => {
  const queryClient = useQueryClient();
  return useMutation<unknown, ApiError, void>({
    mutationFn: () => hallOfFameApi.nominate(horseId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: hallOfFameKeys.all }),
  });
};

/**
 * The vote, held by the ballot board (Equoria-r7nhc.4). A vote that counted is written
 * into the held Hall first, so "Your vote" does not depend on the next read.
 */
export const useHallOfFameVote = () => {
  const queryClient = useQueryClient();
  const readAgain = () => queryClient.invalidateQueries({ queryKey: hallOfFameKeys.all });
  return useMutation<HallOfFameVoteRecord, ApiError, number>({
    mutationFn: (candidateId) =>
      answerInTime((signal) => hallOfFameApi.vote(candidateId, signal).catch(lostOn408)),
    // Offline ends in a reason, as the read does, never a paused (endless) wait.
    networkMode: 'always',
    onSuccess: ({ roundId, candidateId }) => {
      queryClient.setQueryData<HallOfFameData>(hallOfFameKeys.all, (held) =>
        held
          ? {
              ...held,
              rounds: held.rounds.map((round) =>
                round.roundId === roundId ? { ...round, myVoteCandidateId: candidateId } : round
              ),
            }
          : held
      );
      void readAgain();
    },
    // A refusal, or a lost answer, reads the Hall again too, and the vote stays
    // pending until that read is back: only then is it known what to say.
    onError: readAgain,
  });
};

const unsureVotesKey = ['hall-of-fame-unsure-votes'] as const;

/**
 * The rounds with a vote nothing has answered for certain: it may have counted. Kept in
 * the query cache, so leaving the page forgets nothing and signing out forgets it all.
 */
export const useUnsureVotes = () => {
  const queryClient = useQueryClient();
  return useMemo(() => {
    queryClient.setQueryDefaults(unsureVotesKey, { gcTime: Infinity });
    const held = () => queryClient.getQueryData<readonly number[]>(unsureVotesKey) ?? [];
    const without = (roundId: number) => held().filter((id) => id !== roundId);
    const keep = (roundIds: readonly number[]) =>
      queryClient.setQueryData<readonly number[]>(unsureVotesKey, roundIds);
    return {
      has: (roundId: number) => held().includes(roundId),
      add: (roundId: number) => void keep([...without(roundId), roundId]),
      remove: (roundId: number) => void keep(without(roundId)),
    };
  }, [queryClient]);
};
