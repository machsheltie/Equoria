/**
 * Arriving on the Horse Roster from a Stable Rounds line (Equoria-7ho8q.4,
 * Q-DESK-848 A). `?show=` in the page link holds the view, so refresh and Back
 * keep it; an unknown value is ignored.
 *
 * Each view counts from the same answer as its slate line: Requires Care from
 * horseNeedsCare over the horse list, Can Train from the server's `canTrain`,
 * Breedable Mares from the Stable Home read. A view is not a filter: the roster's
 * tabs, search, order and five filters work inside it.
 */
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { useStableHome } from '@/hooks/api/useStableHome';
import { useTrainableHorses } from '@/hooks/api/useTraining';
import { useProfile } from '@/hooks/useAuth';
import type { HorseListItemDto } from '@/lib/api-client';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';

export const rosterViews = ['needs-care', 'can-train', 'breedable-mares'] as const;
export type RosterView = (typeof rosterViews)[number];

/** The slate's own words for each line. */
export const rosterViewNames: Record<RosterView, string> = {
  'needs-care': 'Requires Care',
  'can-train': 'Can Train',
  'breedable-mares': 'Breedable Mares',
};

/** What an empty view says: nothing is left for the slate line to count. */
export const rosterViewSpent: Record<RosterView, string> = {
  'needs-care': 'Everyone is looked after for now.',
  'can-train': 'No horse is ready to train right now.',
  'breedable-mares': 'No mare is ready to breed right now.',
};

/**
 * `show` is what this player may see of the address (useRosterView): until the page has
 * written over it, the address itself can still be another player's. Left out, the
 * address is read. `now` is the moment a page with a clock of its own counts care
 * from; left out, this moment.
 */
export function useRosterArrival(
  horses: HorseListItemDto[] | undefined,
  show?: string | null,
  now?: number
) {
  const [params, setParams] = useSearchParams();
  const asked = show === undefined ? params.get('show') : show;
  const view = rosterViews.find((v) => v === asked) ?? null;

  const profile = useProfile();
  // Each read runs only for the view that counts from it.
  const userId = view === 'can-train' ? profile.data?.user?.id : undefined;
  const trainable = useTrainableHorses(userId ? String(userId) : '');
  const stableHome = useStableHome({ enabled: view === 'breedable-mares' });

  // The horses the view holds; undefined until every read it counts from is in.
  let ids: Set<number> | undefined;
  let failure: unknown = null;
  // Cached eligibility is no longer known if the latest server read failed.
  if (view === 'can-train') {
    if (Array.isArray(trainable.data) && !trainable.isError) {
      ids = new Set(trainable.data.filter((h) => h.canTrain === true).map((h) => h.id));
    } else {
      failure = trainable.error ?? (profile.data ? null : profile.error);
    }
  } else if (view === 'breedable-mares') {
    if (stableHome.data && !stableHome.isError) ids = new Set(stableHome.data.breedableMareIds);
    else failure = stableHome.error;
  }

  let inView: HorseListItemDto[] | undefined;
  if (view === 'needs-care') inView = horses?.filter((horse) => horseNeedsCare(horse, now));
  else if (view) inView = ids && horses?.filter((h) => ids.has(h.id));
  else inView = horses;

  const retry = () => {
    if (view === 'breedable-mares') void stableHome.refetch();
    else if (profile.data) void trainable.refetch();
    else void profile.refetch();
  };

  const showAll = useCallback(() => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.delete('show');
        return updated;
      },
      // Replace, so Back still returns to wherever the slate line was pressed.
      { replace: true }
    );
  }, [setParams]);

  return {
    view,
    /** The whole stable with no view; the view's horses with one. */
    horses: inView,
    isLoading: !!view && !ids && !failure && view !== 'needs-care',
    error: failure,
    retry,
    showAll,
  };
}
