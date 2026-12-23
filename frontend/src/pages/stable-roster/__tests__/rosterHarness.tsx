/**
 * Puts the Horse Roster's Ledger or Refine Roster on an empty part of a running
 * dev page, for tests/e2e/roster-ledger.spec.ts (Equoria-1sx3d.7) and
 * roster-refine.spec.ts (Equoria-1sx3d.8). They are on no live page yet, and
 * layout can only be checked in a real browser. Nothing in the app imports this
 * file, so it is not in the build and has no route.
 *
 * The frame, the Ledger, its words and its order are the real ones; only the
 * horses are made up.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import type { HorseCardData } from '@/lib/api-client';
import { ledgerSortWords, type LedgerOrder } from '@/lib/rosterOrder';
import { rosterStateRanks, rosterStates, type RosterTrainableHorse } from '@/lib/rosterStates';
import { RosterFrame } from '@/pages/stable-roster/RosterFrame';
import { RosterLedger } from '@/pages/stable-roster/RosterLedger';
import '@/styles/navigation.css';
import { RefinePage, type RefineStable } from './rosterRefinePage';

export interface HarnessStable {
  horses: HorseCardData[];
  /** By horse id; a horse left out has no answer yet, as while it loads. */
  trainable: Record<number, RosterTrainableHorse>;
}

function Ledger({ horses, trainable }: HarnessStable) {
  const [order, setOrder] = React.useState<LedgerOrder>({
    column: 'horse',
    direction: 'ascending',
  });
  const statesOf = React.useCallback(
    (horse: HorseCardData) => rosterStates(horse, trainable[horse.id]),
    [trainable]
  );
  const ranksOf = React.useCallback(
    (horse: HorseCardData) => rosterStateRanks(horse, trainable[horse.id]),
    [trainable]
  );
  const total = horses.length;

  return (
    <RosterFrame
      status="ready"
      barn="all"
      onBarnChange={() => {}}
      counts={{ all: total, mares: total, stallions: 0, colts: 0, fillies: 0, retired: 0 }}
      mode="ledger"
      onModeChange={() => {}}
      sortWords={ledgerSortWords(order)}
    >
      <RosterLedger
        horses={horses}
        statesOf={statesOf}
        ranksOf={ranksOf}
        order={order}
        onOrderChange={setOrder}
      />
    </RosterFrame>
  );
}

const standIn: React.CSSProperties = { zIndex: 1000, background: 'var(--bg-midnight)' };

function mountPage(roster: React.ReactNode, sides: string) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  // Room below for the ribbon.
  page.style.padding = `0 ${sides} calc(var(--bottom-nav-height) + var(--safe-area-bottom))`;
  document.body.append(page);
  createRoot(page).render(
    <>
      {/* Stand-ins the size of the top bar and the ribbon, where they cover. */}
      <div style={{ ...standIn, position: 'sticky', top: 0, height: 'var(--roster-pin-top)' }} />
      {roster}
      <div
        style={{
          ...standIn,
          position: 'fixed',
          right: 0,
          bottom: 0,
          left: 0,
          height: 'calc(var(--bottom-nav-height) + var(--safe-area-bottom))',
        }}
      />
    </>
  );
}

export function mountRosterLedger(stable: HarnessStable) {
  // A margin at each side, so that the Ledger is narrower than the screen: a
  // width in percent of the two is then not the same.
  mountPage(
    <MemoryRouter>
      <Ledger {...stable} />
    </MemoryRouter>,
    '32px'
  );
}

/** Edge to edge, as the page will be, with the page's foot below it. */
export function mountRefineRoster(stable: RefineStable) {
  mountPage(
    <>
      <RefinePage {...stable} />
      <footer style={{ position: 'relative', zIndex: 'var(--z-raised)', height: 120 }}>
        <a href="#foot">The page&apos;s foot</a>
      </footer>
    </>,
    '0px'
  );
}
