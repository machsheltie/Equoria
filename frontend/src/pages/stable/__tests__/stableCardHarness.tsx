/**
 * The stable page's horse cards in a real browser (Equoria-7ho8q.6.5), for
 * tests/e2e/stable-cards.spec.ts, which gives them any horses at any size without a
 * server. The name plate, painting, cards and bottom menu are the real
 * ones; Tonight's Care (Equoria-7ho8q.6.7) is an empty 320px where it will be.
 */
import type { CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { BottomNav } from '@/components/layout/BottomNav';
import type { HorseListItemDto } from '@/lib/api-client';
import type { RosterTrainableHorse } from '@/lib/rosterStates';
import '@/styles/fullWidthPage.css';
import '@/styles/navigation.css';
import { PageBackground } from '@/components/layout/PageBackground';
import { careSideMedia } from '../stableArt';
import { StableHorseCard } from '../StableHorseCard';
import { StablePlate } from '../StablePlate';
import { StableScene } from '../StableScene';

export interface CardStable {
  horses: HorseListItemDto[];
  trainable: Record<number, RosterTrainableHorse>;
}

const topBar: CSSProperties = {
  position: 'sticky',
  zIndex: 1000,
  top: 0,
  height: 'var(--roster-pin-top)',
  background: 'var(--bg-midnight)',
};

export function mountStableCards({ horses, trainable }: CardStable) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  page.style.padding = '0 0 calc(var(--bottom-nav-height) + var(--safe-area-bottom))';
  page.style.minHeight = '100vh';
  document.body.append(page);
  const beside = window.matchMedia(careSideMedia).matches;
  const now = Date.now();
  createRoot(page).render(
    <BrowserRouter>
      <div style={topBar} />
      <div style={{ marginRight: beside ? 320 : 0 }}>
        <StablePlate
          stableName="Starlight Meadows"
          level={18}
          horseCount={horses.length}
          fed={{ fedToday: 78, canBeFed: 99 }}
          onOpenCare={() => {}}
        />
        <StableScene />
        <ul className="stable-cards" aria-label="Horses">
          {horses.map((horse) => (
            <li key={horse.id}>
              <StableHorseCard horse={horse} trainable={trainable[horse.id]} now={now} />
            </li>
          ))}
        </ul>
      </div>
      <BottomNav openRealm={null} onRealmClick={() => {}} />
      {/* Last: the specs take the first div here for the top bar. */}
      <PageBackground src="/images/bg-stable.webp" />
    </BrowserRouter>
  );
}
