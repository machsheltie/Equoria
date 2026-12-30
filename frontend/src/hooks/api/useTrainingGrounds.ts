/**
 * The Training Grounds reads (Equoria-dcpyc.11). Both sit under ['training'], so a training
 * session and everything that calls refreshWhoCanTrain reads them again.
 */

import { queryOptions, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import {
  trainingGroundsApi,
  type TrainingListData,
  type TrainingSearch,
  type TrainingSheetData,
} from '@/lib/api/trainingGrounds';

const listKey = ['training', 'grounds', 'list'] as const;

export const useTrainingHorses = (search: TrainingSearch) =>
  useInfiniteQuery({
    queryKey: [...listKey, search],
    queryFn: ({ pageParam }): Promise<TrainingListData> =>
      trainingGroundsApi.list(search, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    // While a search is being typed its group's rows stay; another group's never show.
    placeholderData: (previous, previousQuery) =>
      (previousQuery?.queryKey[3] as TrainingSearch | undefined)?.group === search.group
        ? previous
        : undefined,
    // Care and show entries change elsewhere: read again each time the page opens.
    staleTime: 0,
    // As useHorses: an offline read fails with Try Again instead of pausing.
    networkMode: 'always',
  });

export const trainingSheetOptions = (horseId: number) =>
  queryOptions<TrainingSheetData, ApiError>({
    queryKey: ['training', 'grounds', 'sheet', horseId],
    queryFn: () => trainingGroundsApi.sheet(horseId),
    staleTime: 0,
    networkMode: 'always',
  });

export const useTrainingSheet = (horseId: number) => useQuery(trainingSheetOptions(horseId));
