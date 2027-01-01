/**
 * useEquipFeed / useUnequipFeed hooks (feed-system redesign 2026-04-29, Equoria-tt1x).
 *
 * Mutations wrapping:
 *   POST /api/v1/horses/:id/equip-feed   — set Horse.equippedFeedType
 *   POST /api/v1/horses/:id/unequip-feed — clear it
 *
 * Equip is a preference flag, not an inventory reservation: 1 unit lets a
 * user equip a tier on N horses; the actual unit is decremented at feed-time.
 *
 * Optimistic update pattern (onMutate): the UI flips the instant the user
 * clicks, before the POST round-trip starts; on error the star goes back.
 * This gives "click → equipped that second" UX.
 *
 * Equoria-28cj fix (2026-05-06): the root cause was that onSettled called
 * invalidateQueries(['horses', horseId]) which triggered an immediate
 * background GET. Under the Vite dev proxy that GET raced the Prisma commit
 * visibility window and returned the PRE-equip equippedFeedType=null,
 * overwriting the optimistic cache. HorseDetailPage then saw the stale
 * (null) value within its 60s staleTime and never re-fetched.
 * Fix: the answer writes equippedFeedType directly into ['horses', horseId]
 * via setQueryData (no DB round-trip needed), then marks all affected queries
 * stale with refetchType:'none' so the next remount/focus refetches without
 * racing the commit.
 *
 * Equoria-kf1bx: a read that may be older than the change is replaced, and two
 * changes that cross are followed by a read (crossingChanges.ts).
 */

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  horseFeedApi,
  ApiError,
  FeedItem,
  EquippableResponse,
  HorseSummary,
} from '@/lib/api-client';
import { isLastAnswer, pressed, type Press } from './crossingChanges';
import { isBeingRead, readAgain } from './readAgain';

function patchEquippableFeed(
  prev: EquippableResponse | undefined,
  newEquippedType: string | null
): EquippableResponse | undefined {
  if (!prev) return prev;
  return {
    ...prev,
    feed: prev.feed.map((f) => ({
      ...f,
      isCurrentlyEquippedToThisHorse: newEquippedType !== null && f.feedType === newEquippedType,
    })),
  };
}

interface FeedChoice {
  /** `null` puts the feed away. */
  feedType: string | null;
  /** The tier starred before the press; undefined when the list is not held. */
  before?: string | null;
  /** The press stopped a read of the list, so one is owed. */
  hasStoppedRead: boolean;
}

/** What choosing a feed and putting it away have in common. */
function feedChange(queryClient: QueryClient, horseId: number) {
  const horse = ['horses', horseId];
  const equippable = ['equippable', horseId];
  const mutationKey = ['equippedFeed', horseId];
  const star = (feedType: string | null) =>
    queryClient.setQueryData<EquippableResponse>(equippable, (prev) =>
      patchEquippableFeed(prev, feedType)
    );

  return {
    mutationKey,

    press: async (feedType: string | null) => {
      const press = pressed<FeedChoice>(queryClient, mutationKey, {
        feedType,
        hasStoppedRead: isBeingRead(queryClient, equippable),
      });
      // Cancel in-flight refetches so they can't overwrite the optimistic state.
      await queryClient.cancelQueries({ queryKey: equippable });
      const list = queryClient.getQueryData<EquippableResponse>(equippable);
      press.choice.before =
        list && (list.feed.find((f) => f.isCurrentlyEquippedToThisHorse)?.feedType ?? null);
      star(feedType);
      return press;
    },

    answered: (error: unknown, press: Press<FeedChoice> | undefined) => {
      if (!press) return;
      const isLast = isLastAnswer(press, error);
      const { all, choice } = press;
      // The latest choice not refused, else what was starred before them all.
      const latest = all.filter(({ state }) => state !== 'failed').at(-1)?.choice.feedType;
      const shown = latest === undefined ? all[0].choice.before : latest;
      if (shown !== undefined) star(shown);
      if (latest !== undefined && all.some(({ state }) => state === 'done')) {
        // No refetch needed, so no race between Prisma commit visibility and the
        // next read (Equoria-28cj).
        queryClient.setQueryData<HorseSummary>(horse, (prev) =>
          prev ? { ...prev, equippedFeedType: latest } : prev
        );
      }

      // A read under way may be older than the change. Until the last answer it is
      // stopped; then it is replaced, and after changes that crossed both are read.
      for (const queryKey of [horse, equippable]) {
        const isOwed = all.length > 1 || (queryKey === equippable && choice.hasStoppedRead);
        if (isLast) {
          if (isOwed || isBeingRead(queryClient, queryKey)) readAgain(queryClient, queryKey);
        } else if (queryClient.getQueryData(queryKey)) {
          void queryClient.cancelQueries({ queryKey, exact: true });
        }
      }
      if (!isLast) return;

      // Mark everything else stale for next remount/focus — DO NOT trigger
      // immediate refetches; they race the Prisma commit under the Vite
      // dev proxy (Equoria-28cj).
      queryClient.invalidateQueries({ queryKey: ['horses'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: equippable, refetchType: 'none' });
    },
  };
}

export function useEquipFeed(horseId: number) {
  const { mutationKey, press, answered } = feedChange(useQueryClient(), horseId);

  return useMutation<
    { horseId: number; equippedFeedType: string },
    ApiError,
    FeedItem['id'],
    Press<FeedChoice>
  >({
    mutationKey,
    mutationFn: (feedType) => horseFeedApi.equipFeed(horseId, feedType),
    onMutate: press,
    onSettled: (_data, error, _feedType, context) => answered(error, context),
  });
}

export function useUnequipFeed(horseId: number) {
  const { mutationKey, press, answered } = feedChange(useQueryClient(), horseId);

  return useMutation<
    { horseId: number; equippedFeedType: null },
    ApiError,
    void,
    Press<FeedChoice>
  >({
    mutationKey,
    mutationFn: () => horseFeedApi.unequipFeed(horseId),
    onMutate: () => press(null),
    onSettled: (_data, error, _variables, context) => answered(error, context),
  });
}
