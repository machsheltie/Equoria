/**
 * useFeedHorse hook (feed-system redesign 2026-04-29, Equoria-tt1x).
 *
 * Mutation wrapping POST /api/v1/horses/:id/feed — the daily feed action.
 * Decrements the equipped feed tier from the user's pooled inventory by
 * 1 unit, sets lastFedDate, optionally rolls a stat boost (per-tier
 * statRollPct), and (when inventory hits 0) auto-clears the horse's
 * equippedFeedType.
 *
 * Equoria-28cj follow-up: onSuccess writes lastFedDate and equippedFeedType
 * directly into ['horses', horseId] via setQueryData using the values from
 * the POST response — same pattern as useEquipFeed — so the action-feed
 * button disables immediately without racing a background GET against the
 * Prisma commit window. onSettled marks all affected queries stale with
 * refetchType:'none' so they refetch on next remount/focus. The horse list alone
 * is also read again at once when it is on screen (Equoria-7ho8q.6.9).
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { refreshWhoCanTrain } from './useTraining';
import { useReadOnceGone } from './useReadOnceGone';
import { isBeingRead, readAgain } from './readAgain';
import { isRefusalToReadNow } from '@/lib/http/conflict';
import { horseFeedApi, ApiError, FeedHorseResponse, HorseSummary } from '@/lib/api-client';

export function useFeedHorse(horseId: number) {
  const queryClient = useQueryClient();
  const readOnceGone = useReadOnceGone();

  return useMutation<FeedHorseResponse, ApiError, void>({
    mutationFn: () => horseFeedApi.feed(horseId),
    onSuccess: (data) => {
      if (!data.skipped) {
        queryClient.setQueryData<HorseSummary>(['horses', data.horse.id], (prev) =>
          prev
            ? {
                ...prev,
                lastFedDate: data.horse.lastFedDate,
                // A day takes one feed for her foal, and this was it (Equoria-xrbw9).
                feedingDayOpen: false,
                equippedFeedType: data.horse.equippedFeedType,
                // Hunger is a fill bar: the feeding's new level comes from the server.
                ...(data.horse.feedHealth && { feedHealth: data.horse.feedHealth }),
                ...(data.horse.displayedHealth && { displayedHealth: data.horse.displayedHealth }),
              }
            : prev
        );
        // A stat roll changes numbers the POST response does not carry, so
        // refetch the horse now (the POST has committed) instead of leaving it
        // stale until the page is reopened (Equoria-du3ye). A read under way may
        // be older than the feed, so it is replaced.
        const horse = ['horses', data.horse.id];
        if (data.statBoost || isBeingRead(queryClient, horse)) readAgain(queryClient, horse);
        // Hunger counts toward the Bad health that stops training.
        refreshWhoCanTrain(queryClient);
      }
    },
    // A refusal can mean she was fed elsewhere, which lifts hunger's hold on training
    // and turns Feed off.
    // After any other failure she may have been fed, and a 429 limits a read too: ask once
    // the player has left.
    onError: (error) => {
      if (isRefusalToReadNow(error)) {
        readAgain(queryClient, ['horses', horseId]);
        refreshWhoCanTrain(queryClient);
      } else readOnceGone((when) => refreshWhoCanTrain(queryClient, when));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['horses', horseId], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['horses'], refetchType: 'none' });
      // The player can be back on the stable page before the answer: read the list
      // that is on screen. Exact, so the horse's own read is still left alone.
      queryClient.invalidateQueries({ queryKey: ['horses'], exact: true });
      queryClient.invalidateQueries({ queryKey: ['equippable', horseId], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['game-notifications'] });
    },
  });
}
