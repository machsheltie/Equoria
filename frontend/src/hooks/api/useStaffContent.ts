/**
 * Steward's Office content-moderation hooks (Equoria-puj1e.3, owner rulings q375/q376).
 *
 * Every change refreshes the ledger; post changes also refresh the forum caches so
 * the thread a steward is reading shows the change at once.
 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  staffContentApi,
  type ForumReportDecision,
  type ForumWordList,
  type NewClubInput,
} from '@/lib/api/staffContent';
import type { ThreadDetailResponse } from '@/lib/api/forum';
import { answerInTime } from '@/lib/http/answerInTime';
import { staffKeys } from './useStaff';

export const heldPostsKey = ['staff', 'forum-held'] as const;
export const forumWordsKey = ['staff', 'forum-words'] as const;
export const forumReportsKey = ['staff', 'forum-reports'] as const;
const forumKey = ['forum'] as const;

/** Returns the new read of the forum, when it is read. */
function useRefresh() {
  const queryClient = useQueryClient();
  return (alsoForum: boolean) => {
    queryClient.invalidateQueries({ queryKey: staffKeys.log });
    if (!alsoForum) return undefined;
    queryClient.invalidateQueries({ queryKey: heldPostsKey });
    queryClient.invalidateQueries({ queryKey: forumReportsKey });
    return queryClient.invalidateQueries({ queryKey: forumKey });
  };
}

export function useLookupHorseName() {
  return useMutation({
    mutationKey: [...staffKeys.all, 'horse-name'],
    mutationFn: (horseId: number) => staffContentApi.horse(horseId),
  });
}

export function useLookupShowName() {
  return useMutation({
    mutationKey: [...staffKeys.all, 'show-name'],
    mutationFn: (showId: number) => staffContentApi.show(showId),
  });
}

export function useRenameHorse() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { horseId: number; name: string; reason: string }) =>
      staffContentApi.renameHorse(args.horseId, args.name, args.reason),
    onSuccess: () => refresh(false),
  });
}

export function useRenameShow() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { showId: number; name: string; reason: string }) =>
      staffContentApi.renameShow(args.showId, args.name, args.reason),
    onSuccess: () => refresh(false),
  });
}

export function useRenamePlayer() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { username: string; newUsername: string; reason: string }) =>
      staffContentApi.renamePlayer(args.username, args.newUsername, args.reason),
    onSuccess: () => refresh(false),
  });
}

export function useEditForumPost() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { postId: number; content: string; reason: string }) =>
      staffContentApi.editPost(args.postId, args.content, args.reason),
    onSuccess: () => void refresh(true),
  });
}

/**
 * A removal stays pending until the thread is read again: until then the post and its button
 * are still there to be pressed (Equoria-r4j5y). A read that never answers is waited for no
 * longer than any other answer. A removed thread is left at once.
 */
export function useRemoveForumPost() {
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { postId: number; reason: string }) =>
      staffContentApi.removePost(args.postId, args.reason),
    onSuccess: async ({ removed }, { postId }) => {
      const read = refresh(true);
      if (removed === 'thread') return;
      const [thread] = await Promise.allSettled([answerInTime(async () => read)]);
      if (thread.status === 'fulfilled') return;
      // The server has answered the removal, so the thread held here no longer has the post.
      queryClient.setQueriesData<ThreadDetailResponse>(
        { queryKey: [...forumKey, 'thread'] },
        (held) => held && { ...held, posts: held.posts?.filter((post) => post.id !== postId) }
      );
    },
  });
}

export function useHeldPosts() {
  return useInfiniteQuery({
    queryKey: heldPostsKey,
    queryFn: ({ pageParam }) => staffContentApi.heldPosts(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextAfter ?? undefined,
  });
}

export function useDecideHeldPost() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (args: { postId: number; decision: 'accept' | 'reject'; reason?: string }) =>
      args.decision === 'accept'
        ? staffContentApi.acceptPost(args.postId)
        : staffContentApi.rejectPost(args.postId, args.reason ?? ''),
    onSuccess: () => void refresh(true),
  });
}

/** q381: the forum's word lists (the Owner and Admins). */
export function useForumWords() {
  return useQuery({ queryKey: forumWordsKey, queryFn: () => staffContentApi.forumWords() });
}

function useWordsRefresh() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: staffKeys.log });
    queryClient.invalidateQueries({ queryKey: forumWordsKey });
  };
}

export function useAddForumWord() {
  const refresh = useWordsRefresh();
  return useMutation({
    mutationFn: (args: { list: ForumWordList; word: string }) =>
      staffContentApi.addForumWord(args.list, args.word),
    onSuccess: refresh,
  });
}

export function useRemoveForumWord() {
  const refresh = useWordsRefresh();
  return useMutation({
    mutationFn: (wordId: number) => staffContentApi.removeForumWord(wordId),
    onSuccess: refresh,
  });
}

/** q382: players' open reports of forum posts, oldest first. */
export function useForumReports() {
  return useInfiniteQuery({
    queryKey: forumReportsKey,
    queryFn: ({ pageParam }) => staffContentApi.forumReports(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextAfter ?? undefined,
  });
}

export function useDecideForumReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: { reportId: number; decision: ForumReportDecision; reason?: string }) =>
      staffContentApi.decideForumReport(args.reportId, args.decision, args.reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffKeys.log });
      queryClient.invalidateQueries({ queryKey: forumReportsKey });
    },
  });
}

/** The Owner creates a club (Equoria-nsgsk); the club lists then include it. */
export function useCreateStaffClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewClubInput) => staffContentApi.createClub(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffKeys.log });
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
    },
  });
}
