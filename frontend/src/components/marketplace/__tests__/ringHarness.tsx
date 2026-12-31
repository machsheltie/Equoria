/**
 * The horse in the ring as the Sale Catalog has it (Equoria-aqxv4.6), for
 * tests/e2e/ring-panel-still.spec.ts: beside the book on a computer, in its window on a
 * phone. The panel, the window and their hooks are the real ones; the test gives the horse
 * and answers the calls. No page holds the ring yet.
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { createAppQueryClient } from '@/lib/queryClient';
import { RingPanel } from '../RingPanel';
import { RingWindow } from '../RingWindow';

export interface RingAtStart {
  horse: MarketplaceSearchHorse;
  money: number;
}

declare global {
  interface Window {
    /** The catalog says something new of the horse, or the player's EQ changed. */
    changeRing?: (_now: { horse?: Partial<MarketplaceSearchHorse>; money?: number }) => void;
  }
}

function Page(start: RingAtStart) {
  const [{ horse, money }, setNow] = useState(start);
  window.changeRing = (now) =>
    setNow((was) => ({ money: now.money ?? was.money, horse: { ...was.horse, ...now.horse } }));
  const isWide = useMediaQuery('(min-width: 961px)');
  const ring = {
    horse,
    isStarred: false,
    onStar: () => {},
    onPurchased: () => {},
  };
  return (
    <AuthContext.Provider value={{ user: { id: 1, money } } as unknown as AuthContextValue}>
      {isWide ? (
        // The columns of the approved picture; the book is longer than any screen here.
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.78fr) minmax(300px, 1fr)',
            gap: '2%',
            padding: '16px 2.3%',
            minHeight: '170vh',
          }}
        >
          <div />
          <aside>
            <RingPanel {...ring} isBesideBook />
          </aside>
        </div>
      ) : (
        <RingWindow {...ring} onClose={() => {}} />
      )}
    </AuthContext.Provider>
  );
}

export function mountRing(start: RingAtStart) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  document.body.append(page);
  createRoot(page).render(
    <QueryClientProvider client={createAppQueryClient()}>
      <BrowserRouter>
        <Page {...start} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
