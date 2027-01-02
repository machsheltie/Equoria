/**
 * useForum hooks (Epic 19B-1)
 *
 * React Query hooks for the community message board.
 *   - useThreads(section?, page?)   → { threads, total, page, isLoading, error }
 *   - useThread(id, view?, visit?)  → { thread, posts, horseCard, isLoading, error, reread, pages both ways }
 *   - useCreateThread()             → mutation(CreateThreadRequest)
 *   - useCreatePost()               → mutation({ threadId, content })
 *   - useIncrementView()            → mutation(threadId)
 *   - useReportPost()               → mutation({ threadId, postId, reason, note? })
 */

import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { forumApi, ForumSection, CreateThreadRequest } from '@/lib/api-client';
import type { ForumReportReason, ThreadPageStart, ThreadView } from '@/lib/api/forum';
import type { ApiError } from '@/lib/http/types';
import { dropPages, usePagedReads } from './pagedReads';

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

/**
 * A thread from where `view` opens it, and its pages loaded so far either way (Equoria-1g867).
 * Each `visit` to the newest replies starts anew: pages kept from an earlier one are read again
 * from the oldest of them, and would end before the newest.
 *
 * Posts once loaded stay, and anything being written among them, until the thread is gone.
 * `error` is why there is nothing to show; `reread.failure` why the posts shown may be old;
 * `later.error` and `earlier.error` why the button that reads on brought nothing.
 */
export function useThread(id: number | null, view: ThreadView = {}, visit?: string) {
  const queryKey = ['forum', 'thread', id, view, view.at ? visit : undefined];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam, client }) => {
      try {
        return await forumApi.getThread(id!, pageParam);
      } catch (error) {
        if ((error as Partial<ApiError> | null)?.statusCode === 404) {
          // Its posts go too, in every view of it.
          dropPages(client, { queryKey: ['forum', 'thread', id] }, error as Error);
        }
        throw error;
      }
    },
    initialPageParam: view as ThreadPageStart,
    getNextPageParam: ({ pageInfo }): ThreadPageStart | undefined =>
      pageInfo?.nextCursor ? { cursor: pageInfo.nextCursor } : undefined,
    getPreviousPageParam: ({ pageInfo }): ThreadPageStart | undefined =>
      pageInfo?.previousCursor ? { before: pageInfo.previousCursor } : undefined,
    staleTime: threadStaleTime,
    enabled: id != null,
    // Offline, a button that reads on says what happened instead of waiting without a word.
    networkMode: 'always',
    refetchOnReconnect: true,
  });

  const { rereadFailure, waiting, readOn } = usePagedReads(query, queryKey);

  const loaded = query.data?.pages ?? [];
  const threadHidden = loaded.some((page) => page.threadHidden === true);
  const pages = threadHidden ? [] : loaded;
  const [first] = pages;
  const posts = pages.flatMap((page) => page.posts ?? []);
  const { error, isFetchNextPageError, isFetchPreviousPageError } = query;
  // The query keeps the last error while it loads again; a button says only how its own load ended.
  const idle = query.fetchStatus === 'idle';

  return {
    thread: first?.thread ?? null,
    posts,
    idsByPage: pages.map((page) => (page.posts ?? []).map((post) => post.id)),
    postCount: first?.postCount ?? posts.length,
    hiddenPostCount: first?.hiddenPostCount ?? 0,
    threadHidden,
    horseCard: first?.horseCard ?? null,
    isLoading: query.isLoading,
    isFetching: !idle,
    error: loaded.length > 0 ? null : error,
    reread: {
      failure: loaded.length > 0 ? rereadFailure : null,
      /** Reads the posts shown again; true when that worked. */
      again: async () => !(await query.refetch()).isError,
    },
    later: {
      hasMore: query.hasNextPage,
      error: idle && isFetchNextPageError ? error : null,
      pending: query.isFetchingNextPage || waiting === 'later',
      onMore: readOn('later', query.fetchNextPage),
    },
    earlier: {
      hasMore: query.hasPreviousPage,
      error: idle && isFetchPreviousPageError ? error : null,
      pending: query.isFetchingPreviousPage || waiting === 'earlier',
      onMore: readOn('earlier', query.fetchPreviousPage),
    },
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
