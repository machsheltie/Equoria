/**
 * What the stable page shows (Equoria-7ho8q.6.13): the horses of the open tab or barn
 * after search and filters, their training answers, the numbers of the name plate, and
 * whether the page is still waiting for any of it.
 *
 * Which horses, in what order and in which view is the page link's (useRosterView).
 */
import { useCallback, useMemo } from 'react';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { useHorses } from '@/hooks/api/useHorses';
import { useRiderAssignments } from '@/hooks/api/useRiders';
import { useStableHome } from '@/hooks/api/useStableHome';
import { useTrainableHorses } from '@/hooks/api/useTraining';
import { useProfile } from '@/hooks/useAuth';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
import type { TrainableHorse } from '@/lib/api/types';
import { careMarks } from '@/lib/careMarks';
import { getHorseCategory, noRosterFilters, sortHorses } from '@/lib/rosterOrder';
import { narrowRoster } from '@/lib/rosterRefine';
import { rosterStateRanks, rosterStates } from '@/lib/rosterStates';
import { stableCardOrder } from './StableTools';
import { useMinuteClock, useStableClock } from './useStableClock';

const noAnswers: TrainableHorse[] = [];

/** Of the horses that can be fed, how many were today. */
function countFed(horses: HorseListItemDto[], now: number) {
  const marks = horses.flatMap((horse) =>
    careMarks(horse, now).filter(({ kind }) => kind === 'fed')
  );
  return { canBeFed: marks.length, fedToday: marks.filter(({ days }) => days === 0).length };
}

export function useStablePage() {
  const horsesRead = useHorses();
  const horses = horsesRead.data;
  const view = useRosterView(horses);
  const user = useProfile().data?.user;
  const training = useTrainableHorses(user?.id ?? '');
  const stableHome = useStableHome();
  const barns = useCustomBarns();
  const riders = useRiderAssignments();

  // After a failed read an old answer may no longer be true: nobody is called ready.
  const trainable = training.isError ? noAnswers : training.data;
  const now = useStableClock(horses, trainable);
  const rows = useMemo(() => new Map((trainable ?? []).map((row) => [row.id, row])), [trainable]);

  const isList = view.mode === 'ledger';
  const isCountingDown =
    isList &&
    (trainable ?? []).some(
      ({ nextEligibleAt }) => !!nextEligibleAt && new Date(nextEligibleAt).getTime() > now
    );
  const listNow = useMinuteClock(now, isCountingDown);
  const statesOf = useCallback(
    (horse: HorseListItemDto) => rosterStates(horse, rows.get(horse.id), listNow),
    [rows, listNow]
  );
  const ranksOf = useCallback(
    (horse: HorseListItemDto) => rosterStateRanks(horse, rows.get(horse.id), listNow),
    [rows, listNow]
  );

  const { barn, ownBarn, filters, search, portraitOrder, riderAssignments } = view;
  const arrived = view.arrival.horses;
  const inBarn = useMemo(() => {
    if (barn === 'all') return arrived;
    const ownIds = ownBarn && new Set(ownBarn.horses.map(({ id }) => id));
    return arrived?.filter((horse) =>
      ownIds ? ownIds.has(horse.id) : getHorseCategory(horse) === barn
    );
  }, [arrived, barn, ownBarn]);
  const shown = useMemo(
    () =>
      sortHorses(
        narrowRoster(inBarn ?? [], { filters, search, order: portraitOrder }, riderAssignments),
        stableCardOrder(portraitOrder)
      ),
    // Needs Care goes by the day, which turns with `now`.
    [inBarn, filters, search, portraitOrder, riderAssignments, now]
  );
  const fed = useMemo(() => horses && countFed(horses, now), [horses, now]);

  // The row of barns stands above the horses: drawn later, it would push them down.
  const awaitsBarns = !barns.data && barns.failureCount === 0 && barns.fetchStatus !== 'paused';

  return {
    view,
    now,
    user,
    horses,
    horsesFailed: horsesRead.isError && !horses,
    mayBeOutOfDate: horsesRead.isError && !!horses,
    retryHorses: () => void horsesRead.refetch(),
    isWaiting: !horses || awaitsBarns || view.isLoading,
    isList,
    fed,
    trainableOf: rows,
    statesOf,
    ranksOf,
    /** The open tab's or barn's horses, before search and filters. */
    inBarn,
    /** After them, in the cards' order. */
    shown,
    shows: stableHome.data?.enteredShows,
    showsFailed: stableHome.isError,
    retryShows: () => void stableHome.refetch(),
    ridersFailed: riders.isError && !riders.data,
    retryRiders: () => void riders.refetch(),
    /** Tonight's Care counts over the whole stable, so its button shows the whole stable. */
    showNeedsCare: () => {
      view.showAll();
      view.setChoices({
        filters: { ...noRosterFilters, health: 'needsCare' },
        search: '',
        order: portraitOrder,
      });
    },
  };
}
