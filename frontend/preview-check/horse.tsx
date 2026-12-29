// The horse page's Stud / Sale parts, from the old source and from the new one. Throwaway.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { AuthContext } from '@/contexts/AuthContext';
import { buildMockAuthValue, defaultMockUser } from '@/test/utils';
import { createAppQueryClient } from '@/lib/queryClient';
import StudSaleTab from '@/pages/horse-detail/StudSaleTab';
import VisitorStudSale from '@/pages/horse-detail/stud/VisitorStudSale';
import '@/index.css';
const money = Number(/money=(\d+)/.exec(document.cookie)?.[1] ?? 20000);
const kind = new URLSearchParams(location.search).get('kind') ?? 'private';
const visit = {
  id: 100002,
  name: 'Midnight Sovereign',
  breed: 'American Saddlebred',
  sex: 'Stallion',
  age: 7,
  colorName: 'Standard Bay',
  imageUrl: null,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  displayedHealth: 'Good',
  sire: null,
  dam: null,
  owner: { username: 'Clove Creek' },
  isOwn: false,
  stud: { mode: kind, fee: 500 },
  forSale: true,
  salePrice: 4700,
} as never;
const own = {
  id: 100002,
  name: 'Midnight Sovereign',
  breed: 'American Saddlebred',
  gender: 'Stallion',
  ageYears: 7,
  studStatus: 'Public',
  studFee: 500,
  forSale: false,
} as never;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={createAppQueryClient()}>
      <AuthContext.Provider value={buildMockAuthValue({ user: { ...defaultMockUser, money } })}>
        <BrowserRouter>
          <main style={{ padding: 20, background: 'var(--bg-midnight)' }}>
            {kind === 'own' ? (
              <StudSaleTab
                horse={own}
                onListForSale={() => {}}
                onDelist={() => {}}
                isDelisting={false}
              />
            ) : (
              <div className="tack-room">
                <VisitorStudSale horse={visit} />
              </div>
            )}
          </main>
        </BrowserRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </StrictMode>
);
