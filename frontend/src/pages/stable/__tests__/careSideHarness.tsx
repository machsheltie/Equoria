/**
 * Tonight's Care and the Almanac in a real browser (Equoria-7ho8q.6.7), for
 * tests/e2e/stable-care.spec.ts, since no live page holds them before
 * Equoria-7ho8q.6.9. Everything on the page is the real piece, put together as the
 * page will have it, but for the top bar and the list view, which stand in; only the
 * horses and shows are given.
 */
import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { customBarnKeys } from '@/hooks/api/useCustomBarns';
import { riderKeys } from '@/hooks/api/useRiders';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
import type { StableHomeEnteredShow } from '@/lib/api/stableHome';
import { narrowRoster } from '@/lib/rosterRefine';
import '@/styles/navigation.css';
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

function Page({ horses, shows, showsFailed, now }: CareStable & { now: number }) {
  const view = useRosterView(horses);
  const isGrid = view.mode === 'portrait';
  const isBeside = useMediaQuery(careSideMedia) && isGrid;
  const [isOpen, setIsOpen] = useState(false);
  const choices = { filters: view.filters, search: view.search, order: view.portraitOrder };
  const shown = narrowRoster(horses ?? [], choices, view.riderAssignments);
  const care = {
    horses,
    shows,
    showsFailed,
    now,
    onSeeAll: () =>
      view.setChoices({ ...choices, filters: { ...view.filters, health: 'needsCare' } }),
    onRetryShows: () => {},
  };
  return (
    <>
      <div style={topBar} />
      <main style={{ marginRight: isBeside ? 320 : 0 }}>
        <StablePlate
          stableName="Starlight Meadows"
          level={18}
          horseCount={horses?.length}
          fed={{ fedToday: 78, canBeFed: 99 }}
          onOpenCare={() => setIsOpen(true)}
        />
        {isGrid && <StableScene />}
        <Tabs value={view.barn} onValueChange={view.setBarn}>
          <StableTools view={view} stable={horses} horses={horses} />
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
      </main>
      {isBeside && <CareSide {...care} />}
      <CareSheet {...care} open={isOpen} onClose={() => setIsOpen(false)} />
      <BottomNav openRealm={null} onRealmClick={() => {}} />
    </>
  );
}

export function mountCareSide(stable: CareStable) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  page.style.background = 'var(--stable-night)';
  page.style.minHeight = '100vh';
  document.body.append(page);
  const client = new QueryClient();
  client.setQueryData(customBarnKeys.all, { slots: 0, horses: [], barns: [] });
  client.setQueryData(riderKeys.assignments(), []);
  createRoot(page).render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Page {...stable} now={Date.now()} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
