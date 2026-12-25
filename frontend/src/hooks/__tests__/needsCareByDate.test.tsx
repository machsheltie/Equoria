/**
 * Every count of horses that need care reads the days since each care from the
 * clock (Equoria-7ho8q.6.12). horseNeedsCare takes a moment as its second argument:
 * given to a filter as it is, it would read the row's place in the list as 1970 and
 * call every horse once cared for well.
 */
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HorseListItemDto } from '@/lib/api-client';
import { careCounts } from '@/pages/stable/careRows';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { useRosterArrival } from '../useRosterArrival';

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
    const { result } = renderHook(() => useRosterArrival(horses), { wrapper });
    expect(result.current.horses?.map(({ id }) => id)).toEqual([2, 3]);
  });

  it("in Tonight's Care, whose count goes by the same clock", () => {
    expect(careCounts(horses, Date.now()).fed).toBe(2);
    // The moment given is the one counted from: 5 days earlier none was due.
    expect(careCounts(horses, Date.now() - 5 * 86_400_000).fed).toBe(0);
  });
});
