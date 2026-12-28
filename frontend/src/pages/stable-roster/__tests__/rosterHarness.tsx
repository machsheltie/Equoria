/**
 * Puts the stable page's list view on an empty part of a running dev page, for
 * tests/e2e/roster-ledger.spec.ts (Equoria-1sx3d.7), focus-clear-of-bars.spec.ts and
 * stable-list.spec.ts, which has the list under the stable page's name plate
 * (Equoria-7ho8q.6.8). Any horses can then be given, and layout can only be checked in
 * a real browser. Nothing in the app imports this file, so it is not in the build.
 *
 * The list, its words and its order are the real ones; only the horses are made up.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { PageBackground } from '@/components/layout/PageBackground';
import type { HorseCardData } from '@/lib/api-client';
import { ledgerSortWords, type LedgerOrder } from '@/lib/rosterOrder';
import { rosterStateRanks, rosterStates, type RosterTrainableHorse } from '@/lib/rosterStates';
import { RosterLedger } from '@/pages/stable-roster/RosterLedger';
import { StablePlate } from '@/pages/stable/StablePlate';
import '@/styles/fullWidthPage.css';
import '@/styles/navigation.css';
import '@/pages/stable/stableTools.css';

export interface HarnessStable {
  horses: HorseCardData[];
  /** By horse id; a horse left out has no answer yet, as while it loads. */
  trainable: Record<number, RosterTrainableHorse>;
}

/** Says how tall the row over the list is, as the page's tools do. */
function useRowHeight() {
  const row = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const height = `${row.current?.offsetHeight ?? 0}px`;
    document.documentElement.style.setProperty('--stable-bar-height', height);
  }, []);
  return row;
}

/** The order pressed, and the real words and ranks of each horse. */
function useLedgerProps({ horses, trainable }: HarnessStable) {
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
  return { horses, statesOf, ranksOf, order, onOrderChange: setOrder };
}

/** The words of the order above the list, under an empty row that stays as the page's does. */
function Ledger(stable: HarnessStable) {
  const props = useLedgerProps(stable);
  const row = useRowHeight();
  return (
    <>
      <div ref={row} className="stable-bar" data-harness-row style={{ height: '3.4375rem' }} />
      <p>{ledgerSortWords(props.order)}</p>
      <RosterLedger {...props} />
    </>
  );
}

const standIn: React.CSSProperties = { zIndex: 1000, background: 'var(--bg-midnight)' };

function mountPage(roster: React.ReactNode) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  // Room below for the ribbon. A margin at each side, so that the list is narrower
  // than the screen: a width in percent of the two is then not the same.
  page.style.padding = '0 32px calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  document.body.append(page);
  createRoot(page).render(
    <>
      {/* Stand-ins the size of the top bar and the ribbon, where they cover. */}
      <div
        data-harness-top
        style={{ ...standIn, position: 'sticky', top: 0, height: 'var(--roster-pin-top)' }}
      />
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
  mountPage(
    <MemoryRouter>
      <Ledger {...stable} />
    </MemoryRouter>
  );
}

/**
 * As the stable page has it: under the real name plate,
 * over the real bottom menu, with no painting. The pinned row is a stand-in of its
 * size, as the real one (Equoria-7ho8q.6.6) comes in beside this.
 */
function StableList(stable: HarnessStable) {
  const props = useLedgerProps(stable);
  const row = useRowHeight();
  const words: React.CSSProperties = { margin: 0, padding: '0 1rem 0.625rem', fontSize: 14 };
  return (
    <>
      <StablePlate
        stableName="Starlight Meadows"
        level={18}
        horseCount={stable.horses.length}
        fed={{ fedToday: 1, canBeFed: 2 }}
        onOpenCare={() => {}}
      />
      <div
        ref={row}
        data-harness-row
        style={{ position: 'sticky', top: 'var(--roster-pin-top)', zIndex: 5, height: '3.4375rem' }}
      />
      <p style={words}>{ledgerSortWords(props.order)}</p>
      <RosterLedger {...props} />
    </>
  );
}

export function mountStableList(stable: HarnessStable) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  // The room the page's shell keeps for the menu (DashboardLayout).
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  document.body.append(page);
  createRoot(page).render(
    <MemoryRouter>
      <div style={{ ...standIn, position: 'sticky', top: 0, height: 'var(--roster-pin-top)' }} />
      <StableList {...stable} />
      <BottomNav openRealm={null} onRealmClick={() => {}} />
      {/* Last: the specs take the first div here for the top bar. */}
      <PageBackground src="/images/bg-stable.webp" />
    </MemoryRouter>
  );
}
