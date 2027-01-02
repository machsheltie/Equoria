/**
 * Hall of Fame hooks (Equoria-vb1n0).
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import {
  hallOfFameApi,
  type HallOfFameData,
  type HallOfFameVoteRecord,
  type HorseHallOfFameStatus,
} from '@/lib/api/hallOfFame';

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
 * The vote. The live page keeps its vote inside each round, so it reads the Hall
 * again only after a vote that counted: a read after a refusal could take the
 * round, and its message, off the page. The ballot board holds the vote itself
 * and asks for the rest with `forBallot` (Equoria-r7nhc.4).
 */
export const useHallOfFameVote = ({ forBallot = false }: { forBallot?: boolean } = {}) => {
  const queryClient = useQueryClient();
  const readAgain = () => queryClient.invalidateQueries({ queryKey: hallOfFameKeys.all });
  const ballot: UseMutationOptions<HallOfFameVoteRecord, ApiError, number> = {
    // Offline ends in a reason, as the read does, never a paused (endless) wait.
    networkMode: 'always',
    // Write the vote into the held Hall first, so "Your vote" does not depend on the
    // next read getting through (design review point 3).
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
  };
  return useMutation<HallOfFameVoteRecord, ApiError, number>({
    mutationFn: (candidateId) => hallOfFameApi.vote(candidateId),
    onSuccess: readAgain,
    ...(forBallot ? ballot : null),
  });
};
