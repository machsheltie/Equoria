/**
 * Every count of horses that need care reads the days since each care from the
 * clock (Equoria-7ho8q.6.12). horseNeedsCare takes a moment as its second argument:
 * given to a filter as it is, it would read the row's place in the list as 1970 and
 * call every horse once cared for well.
 */
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { useSearchParams } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AsidePanel } from '@/components/layout/AsidePanel';
import type { HorseListItemDto } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { useRosterArrival } from '../useRosterArrival';
import { useStableYard } from '../useStableYard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const horse = (id: number, daysSinceFed: number) => ({
  id,
  name: `Horse ${id}`,
  sex: 'Mare',
  ageYears: 7,
  displayedHealth: 'Good',
  lastFedDate: ago(daysSinceFed),
  lastGroomed: ago(0),
  lastShod: ago(0),
  lastVettedDate: ago(0),
});
/** Two were fed, but not lately. */
const horses = [horse(1, 0), horse(2, 3), horse(3, 5)] as unknown as HorseListItemDto[];

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get(`${base}/api/v1/horses`, () =>
      HttpResponse.json({
        success: true,
        data: horses,
        pageInfo: { hasMore: false, nextCursor: null },
      })
    )
  );
  return (
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/stable?show=needs-care']}>{children}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('horses fed some days ago need care', () => {
  it('in the list a Requires Care link opens', () => {
    const { result } = renderHook(
      () => {
        const [params] = useSearchParams();
        return useRosterArrival(horses, params.get('show'));
      },
      { wrapper }
    );
    expect(result.current.horses?.map(({ id }) => id)).toEqual([2, 3]);
  });

  it('in the count that link shows', async () => {
    const { result } = renderHook(() => useStableYard(), { wrapper });
    await waitFor(() => expect(result.current.counts['needs-care']).toBe(2));
  });

  it('in the Stable Summary', async () => {
    render(<AsidePanel />, { wrapper });
    await waitFor(() =>
      expect(screen.getByText('Needs Care').nextElementSibling).toHaveTextContent('2')
    );
  });
});
