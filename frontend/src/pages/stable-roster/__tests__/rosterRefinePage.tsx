/**
 * The Horse Roster put together around Refine Roster, for its tests
 * (Equoria-1sx3d.8), since no live page holds the new pieces yet. The frame, the
 * board, both collections and the page's memory (useRosterView, with the browser's
 * own history) are the real ones; only the horses and riders are given.
 */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { customBarnKeys } from '@/hooks/api/useCustomBarns';
import { riderKeys } from '@/hooks/api/useRiders';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseCardData, HorseListItemDto } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import { getHorseCategory, ledgerSortWords, sortHorses, type RosterBarn } from '@/lib/rosterOrder';
import {
  clearRosterChoices,
  narrowRoster,
  rosterBarnWords,
  rosterSummaryWords,
} from '@/lib/rosterRefine';
import { rosterStateRanks, rosterStates, type RosterTrainableHorse } from '@/lib/rosterStates';
import { PortraitGallery } from '../PortraitGallery';
import { RefineRoster, type RefineRosterProps } from '../RefineRoster';
import { RosterFrame } from '../RosterFrame';
import { RosterLedger } from '../RosterLedger';
import { RosterNoMatch } from '../RosterNoMatch';

export interface RefineStable {
  horses: HorseListItemDto[];
  /** By horse id; a horse left out has no answer yet, as while it loads. */
  trainable: Record<number, RosterTrainableHorse>;
  assignments: RiderAssignment[];
  /** In place of the riders above, when they are still coming or have failed. */
  riders?: Pick<RefineRosterProps, 'assignments' | 'ridersFailed' | 'onRetryRiders'>;
}

function Roster({ horses, trainable, riders }: RefineStable) {
  const view = useRosterView(horses);
  const refineButton = React.useRef<HTMLButtonElement>(null);
  const refineId = React.useId();

  const inBarn = React.useCallback(
    (barn: string) =>
      barn === 'all' ? horses : horses.filter((horse) => getHorseCategory(horse) === barn),
    [horses]
  );
  const barnHorses = React.useMemo(() => inBarn(view.barn), [inBarn, view.barn]);
  const barn = rosterBarnWords(view.barn);
  const choices = { filters: view.filters, search: view.search, order: view.portraitOrder };
  const assignments = view.riderAssignments;
  const shown = sortHorses(narrowRoster(barnHorses, choices, assignments), choices.order);
  const words = rosterSummaryWords(barn, barnHorses, choices, assignments);

  const statesOf = React.useCallback(
    (horse: HorseCardData) => rosterStates(horse, trainable[horse.id]),
    [trainable]
  );
  const ranksOf = React.useCallback(
    (horse: HorseCardData) => rosterStateRanks(horse, trainable[horse.id]),
    [trainable]
  );
  const count = (name: RosterBarn) => inBarn(name).length;

  return (
    <RosterFrame
      status="ready"
      barn={view.barn}
      onBarnChange={view.setBarn}
      counts={{
        all: count('all'),
        mares: count('mares'),
        stallions: count('stallions'),
        colts: count('colts'),
        fillies: count('fillies'),
        retired: count('retired'),
      }}
      announcement={`${shown.length} ${shown.length === 1 ? 'horse' : 'horses'} found`}
      mode={view.mode}
      onModeChange={view.setMode}
      sortWords={view.mode === 'ledger' ? ledgerSortWords(view.ledgerOrder) : undefined}
      search={{ value: view.search, onChange: view.setSearch }}
      summary={
        words === null
          ? undefined
          : { words, onClear: () => view.setChoices(clearRosterChoices(choices)) }
      }
      refine={{
        open: view.refineOpen,
        onToggle: () => view.setRefineOpen(!view.refineOpen),
        controlsId: refineId,
        buttonRef: refineButton,
      }}
      refineRoster={
        <RefineRoster
          id={refineId}
          open={view.refineOpen}
          onClose={() => view.setRefineOpen(false)}
          refineButton={refineButton}
          barn={barn}
          horses={barnHorses}
          stable={horses}
          mode={view.mode}
          choices={choices}
          onChange={view.setChoices}
          assignments={assignments}
          {...riders}
        />
      }
    >
      {shown.length === 0 ? (
        <RosterNoMatch
          barn={barn}
          horses={barnHorses}
          choices={choices}
          onChange={view.setChoices}
          assignments={assignments}
        />
      ) : view.mode === 'ledger' ? (
        <RosterLedger
          horses={shown}
          statesOf={statesOf}
          ranksOf={ranksOf}
          order={view.ledgerOrder}
          onOrderChange={view.setLedgerOrder}
        />
      ) : (
        <PortraitGallery horses={shown} statesOf={statesOf} />
      )}
    </RosterFrame>
  );
}

export function RefinePage(stable: RefineStable) {
  const [client] = React.useState(() => {
    const queries = new QueryClient();
    queries.setQueryData(customBarnKeys.all, { slots: 0, horses: [], barns: [] });
    queries.setQueryData(riderKeys.assignments(), stable.assignments);
    return queries;
  });
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Roster {...stable} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
