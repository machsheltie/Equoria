/**
 * The top of the horse page in a real browser (Equoria-mz0at.3), for
 * tests/e2e/horse-stall-layout.spec.ts, since no live page holds it before
 * Equoria-mz0at.5. The stall with its buttons, the strip and the bottom menu are
 * the real ones. What the page would read is given in advance, so nothing is
 * requested until a button is pressed.
 */
import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import { activeDisciplineTypesQueryKeys } from '@/hooks/api/useActiveDisciplineTypes';
import { horseCompetitionHistoryQueryKeys } from '@/hooks/api/useHorseCompetitionHistory';
import { groomCareKeys } from '@/hooks/api/useGroomCare';
import { xpQueryKeys } from '@/hooks/api/useHorseXP';
import { trainerKeys } from '@/hooks/api/useTrainers';
import { trainingQueryKeys } from '@/hooks/api/useTraining';
import type { CareStatus } from '@/lib/api/groomCare';
import type { HorseVisit } from '@/lib/api/studs';
import { isUnnamed } from '@/lib/horseNamePolicy';
import '@/styles/navigation.css';
import type { Horse } from '../HorseDetailPageTypes';
import { HorseVisitContext } from '../horseVisitContext';
import StallActions from '../StallActions';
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
  /** What the groom press reads. */
  care?: Partial<CareStatus>;
  /** The trainer's fee; 0 is no trainer. */
  fee?: number;
  /** When she can train again, while she rests. */
  nextTraining?: string;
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
            <StallActions
              horse={horse}
              onAssignRider={() => {}}
              onListForSale={() => {}}
              refetch={() => {}}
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

  const { horse, record, points, types, care, fee = 1250, nextTraining = null } = scene;
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  if (horse) {
    const history = { horseId: horse.id, statistics: record, competitions: [] };
    client.setQueryData(horseCompetitionHistoryQueryKeys.history(horse.id), history);
    client.setQueryData(xpQueryKeys.detail(horse.id), { horseId: horse.id, currentXP: points });
    client.setQueryData(activeDisciplineTypesQueryKeys.byHorse(horse.id), types);
    client.setQueryData(groomCareKeys.status(horse.id), {
      horseId: horse.id,
      horseName: horse.name,
      groomedToday: false,
      canGroomToday: true,
      refusal: null,
      groom: { id: 1, name: 'Hazel Brook' },
      foal: null,
      ...care,
    });
    client.setQueryData(
      trainerKeys.assignments(),
      fee
        ? [{ id: 1, trainerId: 1, horseId: horse.id, isActive: true, trainerSessionRate: fee }]
        : []
    );
    client.setQueryData(trainingQueryKeys.overview(horse.id), [
      { discipline: 'Dressage', nextEligibleDate: nextTraining },
    ]);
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
