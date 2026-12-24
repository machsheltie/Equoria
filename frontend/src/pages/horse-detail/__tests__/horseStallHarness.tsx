/**
 * The top of the horse page in a real browser (Equoria-mz0at.3), for
 * tests/e2e/horse-stall-layout.spec.ts, since no live page holds it before
 * Equoria-mz0at.5. The stall, strip and bottom menu are the real ones; the five
 * buttons (Equoria-mz0at.4) are an empty box 62px high where they will be. What
 * the page would read is given in advance, so nothing is requested.
 */
import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { activeDisciplineTypesQueryKeys } from '@/hooks/api/useActiveDisciplineTypes';
import { horseCompetitionHistoryQueryKeys } from '@/hooks/api/useHorseCompetitionHistory';
import { xpQueryKeys } from '@/hooks/api/useHorseXP';
import type { HorseVisit } from '@/lib/api/studs';
import { isUnnamed } from '@/lib/horseNamePolicy';
import '@/styles/navigation.css';
import type { Horse } from '../HorseDetailPageTypes';
import { HorseVisitContext } from '../horseVisitContext';
import StallFront, { EmptyStall } from '../StallFront';

export interface StallScene {
  /** null: the empty stall. */
  horse: Horse | null;
  /** Only on another player's horse. */
  visit?: Partial<HorseVisit>;
  sireName?: string;
  record: { wins: number; secondPlaces: number; thirdPlaces: number; totalPrizeMoney: number };
  points: number;
  types: string[];
}

const topBar: CSSProperties = {
  position: 'sticky',
  zIndex: 1000,
  top: 0,
  height: 'var(--roster-pin-top)',
  background: 'var(--bg-midnight)',
};

function Front({ horse, visit, sireName }: StallScene & { horse: Horse }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  return (
    <HorseVisitContext.Provider value={(visit as HorseVisit | undefined) ?? null}>
      <StallFront
        horse={horse}
        sireName={sireName ?? null}
        isEditing={isEditing}
        editName={editName}
        onStartEdit={() => {
          setEditName(isUnnamed(horse.name) ? '' : horse.name);
          setIsEditing(true);
        }}
        onCancelEdit={() => setIsEditing(false)}
        onChangeEditName={setEditName}
        refetch={() => {}}
        actions={
          visit ? undefined : (
            <div
              style={{ boxSizing: 'border-box', height: 62, border: '1px dashed var(--gold-dim)' }}
            />
          )
        }
      />
    </HorseVisitContext.Provider>
  );
}

export function mountHorseStall(scene: StallScene) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  page.className = 'app-shell';
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  page.style.background = 'var(--horse-page-ground)';
  page.style.minHeight = '100vh';
  document.body.append(page);

  const { horse, record, points, types } = scene;
  const client = new QueryClient();
  if (horse) {
    const history = { horseId: horse.id, statistics: record, competitions: [] };
    client.setQueryData(horseCompetitionHistoryQueryKeys.history(horse.id), history);
    client.setQueryData(xpQueryKeys.detail(horse.id), { horseId: horse.id, currentXP: points });
    client.setQueryData(activeDisciplineTypesQueryKeys.byHorse(horse.id), types);
  }
  createRoot(page).render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <div style={topBar} />
        {horse ? (
          <Front {...scene} horse={horse} />
        ) : (
          <EmptyStall>
            <p className="horse-page-quiet">Opening the stall…</p>
          </EmptyStall>
        )}
        <BottomNav openRealm={null} onRealmClick={() => {}} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
