/**
 * Tonight's Care and the Almanac in a real browser (Equoria-7ho8q.6.7), for
 * tests/e2e/stable-care.spec.ts, which gives them any horses and shows without a
 * server. Everything on the page is the real piece, put together as the
 * page has it, but for the top bar and the list view, which stand in; only the
 * horses and shows are given. mountInShell puts it in the game's own shell instead,
 * for tests/e2e/stable-pieces.spec.ts (Equoria-7ho8q.6.12).
 */
import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { PageBackground } from '@/components/layout/PageBackground';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { customBarnKeys } from '@/hooks/api/useCustomBarns';
import { riderKeys } from '@/hooks/api/useRiders';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
import type { StableHomeEnteredShow } from '@/lib/api/stableHome';
import { narrowRoster } from '@/lib/rosterRefine';
import '@/styles/fullWidthPage.css';
import '@/styles/navigation.css';
import { MockAuthProvider } from '@/test/utils';
import { CareSheet } from '../CareSheet';
import { CareSide } from '../CareSide';
import { StableHorseCard } from '../StableHorseCard';
import { StablePlate } from '../StablePlate';
import { StableScene } from '../StableScene';
import { StableTools } from '../StableTools';
import { careSideMedia } from '../stableArt';

export interface CareStable {
  /** Left out while the horses are still coming. */
  horses?: HorseListItemDto[];
  shows?: StableHomeEnteredShow[];
  showsFailed?: boolean;
}

const topBar: CSSProperties = {
  position: 'sticky',
  zIndex: 20,
  top: 0,
  height: 'var(--roster-pin-top)',
  background: 'var(--bg-midnight)',
};

function Page({
  horses,
  shows,
  showsFailed,
  now,
  isInShell = false,
}: CareStable & { now: number; isInShell?: boolean }) {
  const view = useRosterView(horses);
  const isGrid = view.mode === 'portrait';
  const isBeside = useMediaQuery(careSideMedia) && isGrid;
  const [isOpen, setIsOpen] = useState(false);
  const choices = { filters: view.filters, search: view.search, order: view.portraitOrder };
  const shown = narrowRoster(horses ?? [], choices, view.riderAssignments, now);
  const care = {
    horses,
    shows,
    showsFailed,
    now,
    onSeeAll: () =>
      view.setChoices({ ...choices, filters: { ...view.filters, health: 'needsCare' } }),
    onRetryShows: () => {},
  };
  // The shell has a <main> of its own, and both bars.
  const Ground = isInShell ? 'div' : 'main';
  return (
    <>
      {!isInShell && <div style={topBar} />}
      <Ground style={{ marginRight: isBeside ? 320 : 0 }}>
        <StablePlate
          stableName="Starlight Meadows"
          level={18}
          horseCount={horses?.length}
          fed={{ fedToday: 78, canBeFed: 99 }}
          onOpenCare={() => setIsOpen(true)}
        />
        {isGrid && <StableScene />}
        <Tabs value={view.barn} onValueChange={view.setBarn}>
          <StableTools view={view} stable={horses} horses={horses} now={now} />
          <TabsContent value={view.barn}>
            {isGrid && (
              <ul className="stable-cards" aria-label="Horses">
                {shown.map((horse) => (
                  <li key={horse.id}>
                    <StableHorseCard horse={horse} now={now} />
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </Ground>
      {isBeside && <CareSide {...care} inert={view.refineOpen} />}
      <CareSheet {...care} open={isOpen} onClose={() => setIsOpen(false)} />
      {!isInShell && <BottomNav openRealm={null} onRealmClick={() => {}} />}
    </>
  );
}

function newPage() {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  document.body.append(page);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(customBarnKeys.all, { slots: 0, horses: [], barns: [] });
  client.setQueryData(riderKeys.assignments(), []);
  return { page, client };
}

export function mountCareSide(stable: CareStable) {
  const { page, client } = newPage();
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  page.style.minHeight = '100vh';
  createRoot(page).render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Page {...stable} now={Date.now()} />
        {/* Last: the specs take the first div here for the top bar. */}
        <PageBackground src="/images/bg-stable.webp" />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

/** Between the real top bar, footer and bottom menu, as DashboardLayout will hold it. */
export function mountInShell(stable: CareStable) {
  const { page, client } = newPage();
  const now = Date.now();
  // The stable page's own address, where the shell gives its painting.
  window.history.replaceState(null, '', `/${window.location.search}`);
  createRoot(page).render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route path="*" element={<Page {...stable} now={now} isInShell />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}
