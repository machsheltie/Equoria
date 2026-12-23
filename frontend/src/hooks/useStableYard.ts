/**
 * What the stable yard shows (Equoria-7ho8q.5): last night's standouts and the
 * three Stable Rounds counts, joined from three reads.
 *
 * Each count comes from the same answer as the roster view its line opens
 * (useRosterArrival), so the numbers match. A count that is not known is null,
 * never 0. A read that has data is known, even when a later refresh failed.
 */
import { useHorses } from '@/hooks/api/useHorses';
import { useStableHome } from '@/hooks/api/useStableHome';
import { useTrainableHorses } from '@/hooks/api/useTraining';
import { useProfile } from '@/hooks/useAuth';
import type { RosterView } from '@/hooks/useRosterArrival';
import type { StableHomeOpening } from '@/lib/api/stableHome';
import { userMessageFor } from '@/lib/http/userMessage';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';

export interface YardState {
  /** Null while loading or when they could not be read. */
  openings: StableHomeOpening[] | null;
  standoutsFailed: boolean;
  /** Null: not known yet. */
  counts: Record<RosterView, number | null>;
  /** The horse list or the training read failed. */
  countsFailed: boolean;
  /** What to tell the player; set only when all three reads failed. */
  failure: string | null;
  loading: boolean;
  hasNoHorses: boolean;
  retryStandouts: () => void;
  /** Reads again everything that failed. */
  retryFailed: () => void;
}

/** No answer, and none on its way: an error, or a read paused while offline. */
function hasFailed(read: { status: string; fetchStatus: string }, known: boolean): boolean {
  return !known && (read.status !== 'pending' || read.fetchStatus === 'paused');
}

export function useStableYard(): YardState {
  const stableHome = useStableHome();
  const horses = useHorses();
  const profile = useProfile();
  const userId = profile.data?.user?.id;
  const trainable = useTrainableHorses(userId ? String(userId) : '');

  const openings = stableHome.data?.openings ?? null;
  const trainableHorses = Array.isArray(trainable.data) ? trainable.data : null;
  // Either answer can be older than the other: a horse in one of them counts.
  const known = [openings, horses.data].filter((list) => list != null);
  const hasNoHorses = known.length > 0 && known.every((list) => list.length === 0);

  const stableHomeFailed = hasFailed(stableHome, openings !== null);
  const horsesFailed = hasFailed(horses, horses.data !== undefined);
  // Can Train needs the player's id first.
  const profileFailed = !trainableHorses && hasFailed(profile, Boolean(userId));
  const trainingFailed = profileFailed || hasFailed(trainable, trainableHorses !== null);

  const retryStandouts = () => void stableHome.refetch();
  const retryFailed = () => {
    if (stableHomeFailed) retryStandouts();
    if (horsesFailed) void horses.refetch();
    if (profileFailed) void profile.refetch();
    else if (trainingFailed) void trainable.refetch();
  };

  const allFailed = stableHomeFailed && horsesFailed && trainingFailed;
  const error = stableHome.error ?? horses.error ?? profile.error ?? trainable.error;

  return {
    openings,
    standoutsFailed: stableHomeFailed && !hasNoHorses,
    counts: hasNoHorses
      ? { 'needs-care': 0, 'can-train': 0, 'breedable-mares': 0 }
      : {
          'needs-care': horses.data?.filter((horse) => horseNeedsCare(horse)).length ?? null,
          'can-train': trainableHorses?.filter((horse) => horse.canTrain === true).length ?? null,
          'breedable-mares': stableHome.data?.breedableMareIds.length ?? null,
        },
    countsFailed: (horsesFailed || trainingFailed) && !hasNoHorses,
    // A paused read has no error of its own: the player is offline.
    failure: allFailed ? userMessageFor(error ?? { statusCode: 0 }).message : null,
    loading:
      !hasNoHorses &&
      ((!openings && !stableHomeFailed) ||
        (!horses.data && !horsesFailed) ||
        (!trainableHorses && !trainingFailed)),
    hasNoHorses,
    retryStandouts,
    retryFailed,
  };
}
