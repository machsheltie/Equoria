// The real parts put together as the page will put them. Throwaway.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { AuthContext } from '@/contexts/AuthContext';
import { buildMockAuthValue, defaultMockUser } from '@/test/utils';
import { createAppQueryClient } from '@/lib/queryClient';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { useStarHorse } from '@/hooks/api/useHorseShortlist';
import { CatalogBook } from '@/components/marketplace/CatalogBook';
import { CatalogModes } from '@/components/marketplace/CatalogModes';
import { CatalogSearch } from '@/components/marketplace/CatalogSearch';
import { RingPanel } from '@/components/marketplace/RingPanel';
import { RingWindow } from '@/components/marketplace/RingWindow';
import { SaleBooks, type SaleBookName } from '@/components/marketplace/SaleBooks';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import '@/index.css';
const money = Number(/money=(\d+)/.exec(document.cookie)?.[1] ?? 20000);
function Page() {
  const { filters, onChange, boxes } = useCatalogSearch();
  const catalog = useSaleCatalog(filters);
  const [chosen, choose] = useState<number>();
  const [isRingOpen, setRingOpen] = useState(false);
  const [book, setBook] = useState<SaleBookName>();
  const { onStar, trouble } = useStarHorse();
  const [wide, setWide] = useState(innerWidth > 960);
  useEffect(() => {
    const read = () => setWide(innerWidth > 960);
    addEventListener('resize', read);
    return () => removeEventListener('resize', read);
  }, []);
  const rows = catalog.data?.horses ?? [];
  const horse = rows.find(({ id }) => id === chosen) ?? rows[0];
  const ring = horse && {
    horse,
    isStarred: horse.isShortlisted === true,
    onStar,
    starTrouble: trouble,
    onPurchased: () => {},
  };
  return (
    <main
      style={{
        minHeight: '100vh',
        padding: wide ? '16px 2.3% 20px' : '11px 8px 20px',
        background: 'radial-gradient(ellipse at 25% 36%,#193864,#0b1931 60%,#070d1c)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 10,
          paddingBottom: 14,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-heading)',
            color: 'var(--sale-gold-words)',
            fontSize: '1.75rem',
          }}
        >
          The Sale Catalog
        </h1>
        <CatalogModes filters={filters} onChange={onChange} />
      </div>
      <CatalogSearch filters={filters} onChange={onChange} boxes={boxes} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide ? 'minmax(0,1.78fr) minmax(300px,1fr)' : 'minmax(0,1fr)',
          gap: '2%',
          marginTop: 12,
        }}
      >
        <CatalogBook
          filters={filters}
          onChange={onChange}
          catalog={catalog}
          chosenId={horse?.id}
          onChoose={(h) => {
            choose(h.id);
            setRingOpen(true);
          }}
          starredIds={new Set(rows.filter((h) => h.isShortlisted).map((h) => h.id))}
          onStar={onStar}
          onOpenListings={() => setBook('listings')}
          onOpenSalesBook={() => setBook('sales')}
        />
        {wide && ring && (
          <aside>
            <RingPanel {...ring} />
          </aside>
        )}
      </div>
      {!wide && ring && isRingOpen && <RingWindow {...ring} onClose={() => setRingOpen(false)} />}
      {book && <SaleBooks book={book} onBook={setBook} onClose={() => setBook(undefined)} />}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={createAppQueryClient()}>
      <AuthContext.Provider value={buildMockAuthValue({ user: { ...defaultMockUser, money } })}>
        <BrowserRouter>
          <Page />
        </BrowserRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  </StrictMode>
);
