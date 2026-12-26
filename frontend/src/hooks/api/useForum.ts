/**
 * useForum hooks (Epic 19B-1)
 *
 * React Query hooks for the community message board.
 *   - useThreads(section?, page?)   → { threads, total, page, isLoading, error }
 *   - useThread(id)                 → { thread, posts, horseCard, isLoading, error }
 *   - useCreateThread()             → mutation(CreateThreadRequest)
 *   - useCreatePost()               → mutation({ threadId, content })
 *   - useIncrementView()            → mutation(threadId)
 *   - useReportPost()               → mutation({ threadId, postId, reason, note? })
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { forumApi, ForumSection, CreateThreadRequest } from '@/lib/api-client';
import type { ForumReportReason } from '@/lib/api/forum';

/** Threads stay fresh for 60 s — active board, but no need to hammer the API */
const threadsStaleTime = 60_000;
/** Thread detail stays fresh for 30 s so new replies appear quickly */
const threadStaleTime = 30_000;

export function useThreads(section?: ForumSection, page = 1) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['forum', 'threads', section, page],
    queryFn: () => forumApi.getThreads(section, page),
    staleTime: threadsStaleTime,
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a): the community hub shows
    // an honest error with Try again when this cannot load. The default
    // networkMode 'online' pauses an offline query (no data, no error) instead.
    networkMode: 'always',
  });

  return {
    threads: data?.threads ?? [],
    total: data?.total ?? 0,
    page: data?.page ?? 1,
    isLoading,
    error,
    // Equoria-r4cyk: expose refetch so consumers can wire a real retry
    // affordance to the error state (FRONTEND_ASYNC_STATE_DOCTRINE §1).
    refetch,
  };
}

export function useThread(id: number | null) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['forum', 'thread', id],
    queryFn: () => forumApi.getThread(id!),
    staleTime: threadStaleTime,
    enabled: id != null,
  });

  return {
    thread: data?.thread ?? null,
    posts: data?.posts ?? [],
    hiddenPostCount: data?.hiddenPostCount ?? 0,
    threadHidden: data?.threadHidden === true,
    horseCard: data?.horseCard ?? null,
    isLoading,
    error,
  };
}

export function useCreateThread() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (req: CreateThreadRequest) => forumApi.createThread(req),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['forum', 'threads', variables.section] });
    },
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ threadId, content }: { threadId: number; content: string }) =>
      forumApi.createPost(threadId, content),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['forum', 'thread', variables.threadId] });
    },
  });
}

/** q382: report a post; the thread refetches so the post shows it was reported. */
export function useReportPost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (args: {
      threadId: number;
      postId: number;
      reason: ForumReportReason;
      note?: string;
    }) => forumApi.reportPost(args.postId, args.reason, args.note),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['forum', 'thread', variables.threadId] });
    },
  });
}

export function useIncrementView() {
  return useMutation({
    mutationFn: (threadId: number) => forumApi.incrementView(threadId),
  });
}
