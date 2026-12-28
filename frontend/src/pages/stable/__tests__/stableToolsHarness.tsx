/**
 * The stable page's tabs and tools put together as the page has them
 * (Equoria-7ho8q.6.6), for StableTools.test.tsx and for
 * tests/e2e/stable-tools.spec.ts, which need no server. The tabs, tools, Refine and the page's memory
 * (useRosterView) are the real ones; only the horses and riders are given, and
 * the horses are links by name, as large as a card, where the cards stand.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { PageBackground } from '@/components/layout/PageBackground';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { customBarnKeys } from '@/hooks/api/useCustomBarns';
import { useHorses } from '@/hooks/api/useHorses';
import { riderKeys } from '@/hooks/api/useRiders';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
import type { CustomBarnRoster } from '@/lib/api/customBarns';
import type { RiderAssignment } from '@/lib/api/types';
import { getHorseCategory, sortHorses } from '@/lib/rosterOrder';
import { narrowRoster, rosterBarnWords } from '@/lib/rosterRefine';
import { RosterNoMatch } from '@/pages/stable-roster/RosterNoMatch';
import '@/styles/fullWidthPage.css';
import '@/styles/navigation.css';
import { careSideMedia } from '../stableArt';
import { StableBarns } from '../StableBarns';
import { StablePlate } from '../StablePlate';
import { StableScene } from '../StableScene';
import { StableTools, stableCardOrder } from '../StableTools';

export interface ToolsStable {
  /** Left out while the horses are still coming. */
  horses?: HorseListItemDto[];
  assignments: RiderAssignment[];
  /** The player's own barns (Equoria-7ho8q.6.11); a player without barn spaces if left out. */
  barns?: CustomBarnRoster;
  /** The barns are read from the server instead, beside the page's own read of the horses. */
  readsBarns?: boolean;
  /** Another page, behind a "World" link, for leaving the stable while a call is on its way. */
  elsewhere?: React.ComponentType;
}

const cardRows: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr))',
  gap: 12,
  padding: '0 1rem',
};
const card: React.CSSProperties = {
  display: 'block',
  height: '13rem',
  border: '1px solid var(--stable-line-soft)',
  borderRadius: 12,
};

function Stable({ horses, isWholePage }: ToolsStable & { isWholePage?: boolean }) {
  const view = useRosterView(horses);
  const now = Date.now();
  // As the page lays it out: the list has the full width, no painting and no care side.
  const isGrid = view.mode === 'portrait';
  const hasCareSide = useMediaQuery(careSideMedia) && isGrid;
  const inBarn =
    view.barn === 'all'
      ? horses
      : horses?.filter((horse) =>
          view.ownBarn
            ? view.ownBarn.horses.some(({ id }) => id === horse.id)
            : getHorseCategory(horse) === view.barn
        );
  const barnName = view.ownBarn?.name;
  const choices = {
    filters: view.filters,
    search: view.search,
    order: view.portraitOrder,
  };
  const shown = sortHorses(
    narrowRoster(inBarn ?? [], choices, view.riderAssignments, now),
    stableCardOrder(view.portraitOrder)
  );

  const tabs = (
    <Tabs value={view.barn} onValueChange={view.setBarn}>
      <StableBarns view={view} />
      <StableTools view={view} stable={horses} horses={inBarn} barnName={barnName} now={now} />
      <TabsContent value={view.barn} className="stable-harness__panel">
        {inBarn && inBarn.length > 0 && shown.length === 0 ? (
          <RosterNoMatch
            barn={rosterBarnWords(view.barn, barnName)}
            horses={inBarn}
            choices={choices}
            onChange={view.setChoices}
            assignments={view.riderAssignments}
            now={now}
          />
        ) : (
          <ul aria-label="Horses" style={cardRows}>
            {shown.map((horse) => (
              <li key={horse.id}>
                <a href={`/horses/${horse.id}`} style={card}>
                  {horse.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </TabsContent>
    </Tabs>
  );
  if (!isWholePage) return tabs;
  return (
    <main data-harness-stable style={{ marginRight: hasCareSide ? 320 : 0 }}>
      <StablePlate
        stableName="Starlight Meadows"
        level={18}
        horseCount={horses?.length}
        fed={{ fedToday: 78, canBeFed: 99 }}
        onOpenCare={() => {}}
      />
      {isGrid && <StableScene />}
      {tabs}
    </main>
  );
}

/** The page's own read of the horses: every barn call waits for it to come again. */
function HorsesRead() {
  useHorses();
  return null;
}

export function ToolsPage({
  elsewhere: Elsewhere,
  ...stable
}: ToolsStable & { isWholePage?: boolean }) {
  const [client] = React.useState(() => {
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    if (!stable.readsBarns) {
      const noBarns: CustomBarnRoster = { slots: 0, horses: [], barns: [] };
      queries.setQueryData(customBarnKeys.all, stable.barns ?? noBarns);
    }
    queries.setQueryData(riderKeys.assignments(), stable.assignments);
    return queries;
  });
  return (
    <QueryClientProvider client={client}>
      {stable.readsBarns && <HorsesRead />}
      <BrowserRouter>
        {Elsewhere ? (
          <>
            <Link to="/world">World</Link>
            <React.Suspense fallback={null}>
              <Routes>
                <Route path="/stable" element={<Stable {...stable} />} />
                <Route path="/world" element={<Elsewhere />} />
              </Routes>
            </React.Suspense>
          </>
        ) : (
          <Stable {...stable} />
        )}
      </BrowserRouter>
    </QueryClientProvider>
  );
}

const standIn: React.CSSProperties = { zIndex: 1000, background: 'var(--bg-midnight)' };

/**
 * For a real browser: the name plate and painting above, as the page will have
 * them, between a stand-in the size of the top bar and the real bottom menu.
 * Tonight's Care (Equoria-7ho8q.6.7) is an empty 320px where it will be: beside
 * the grid on a wide screen, never beside the list.
 */
export function mountStableTools(stable: ToolsStable) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  page.style.minHeight = '100vh';
  document.body.append(page);
  createRoot(page).render(
    <>
      <div style={{ ...standIn, position: 'sticky', top: 0, height: 'var(--roster-pin-top)' }} />
      <ToolsPage {...stable} isWholePage />
      <BrowserRouter>
        <BottomNav openRealm={null} onRealmClick={() => {}} />
      </BrowserRouter>
      {/* Last: the specs take the first div here for the top bar. */}
      <PageBackground src="/images/bg-stable.webp" />
    </>
  );
}
