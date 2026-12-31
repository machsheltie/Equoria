/**
 * The search strip over a horse in the ring (Equoria-aqxv4.7), for
 * tests/e2e/catalog-breeds-notice.spec.ts. The strip, the panel and their hooks are the real
 * ones; the test answers the calls. No page holds them yet.
 */
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { createAppQueryClient } from '@/lib/queryClient';
import { CatalogSearch } from '../CatalogSearch';
import { RingPanel } from '../RingPanel';

function Page({ horse }: { horse: MarketplaceSearchHorse }) {
  const { filters, onChange, boxes } = useCatalogSearch();
  return (
    <AuthContext.Provider value={{ user: { id: 1, money: 20_000 } } as unknown as AuthContextValue}>
      <CatalogSearch filters={filters} onChange={onChange} boxes={boxes} />
      <RingPanel horse={horse} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
    </AuthContext.Provider>
  );
}

export function mountStrip(horse: MarketplaceSearchHorse) {
  const app = document.getElementById('root');
  if (app) app.style.display = 'none';
  const page = document.createElement('div');
  page.dataset.harness = 'page';
  document.body.append(page);
  createRoot(page).render(
    <QueryClientProvider client={createAppQueryClient()}>
      <BrowserRouter>
        <Page horse={horse} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
