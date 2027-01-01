/**
 * Prize History never ends in an error over its address (Equoria-0y450). Same boundary as
 * PrizeHistoryPage.test.tsx: real page, hook, api client and history component,
 * with only the network stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Link, useLocation } from 'react-router';
import { MemoryRouter, Routes, Route, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import PrizeHistoryPage from '../PrizeHistoryPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const prizeHistoryPath = `${base}/api/v1/users/123/prize-history`;

const Address = () => (
  <>
    <output data-testid="address">{useLocation().search}</output>
    <Link to="/prizes">Prizes link</Link>
  </>
);

describe('PrizeHistoryPage address (Equoria-0y450)', () => {
  let requests: URLSearchParams[];

  beforeEach(() => {
    requests = [];
    server.use(
      http.get(prizeHistoryPath, ({ request }) => {
        requests.push(new URL(request.url).searchParams);
        return HttpResponse.json({
          success: true,
          data: {
            prizeHistory: [
              {
                competitionResultId: 1,
                competitionName: 'Spring Show',
                horseId: 1,
                horseName: 'Thunder',
                discipline: 'Vaulting',
                placement: 1,
                prizeMoney: 10,
                runDate: '2026-03-15T10:00:00Z',
              },
            ],
            pagination: { total: 1, limit: 20, offset: 0, hasMore: false },
            summary: { totalCompetitions: 3, totalWins: 1, winRate: 33.3, totalPrizeMoney: 10 },
            filterOptions: {
              horses: [{ id: 1, name: 'Thunder' }],
              disciplines: ['Vaulting'],
            },
          },
        });
      })
    );
  });

  const renderPage = (route: string) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ id: '123', username: 'TestUser' }}>
          <MemoryRouter initialEntries={[route]}>
            <Address />
            <Routes>
              <Route path="/prizes" element={<PrizeHistoryPage />} />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  it.each([
    ['a horse number too large to be one', '/prizes?horseId=3000000000', 'horseId'],
    ['an over-long discipline', `/prizes?discipline=${'x'.repeat(101)}`, 'discipline'],
    ['a discipline with a zero byte', '/prizes?discipline=Vault%00ing', 'discipline'],
  ])('treats %s as no filter', async (_label, route, name) => {
    renderPage(route);
    await screen.findByTestId('filter-horse');
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((params) => !params.has(name))).toBe(true);
  });

  it('still sends the largest horse number and the longest discipline', async () => {
    const discipline = 'x'.repeat(100);
    renderPage(`/prizes?horseId=2147483647&discipline=${discipline}`);
    await screen.findByTestId('filter-horse');
    expect(requests[0].get('horseId')).toBe('2147483647');
    expect(requests[0].get('discipline')).toBe(discipline);
  });

  it('drops a filter chosen just before a link to the whole list is followed', async () => {
    renderPage('/prizes');
    const dateRange = await screen.findByTestId('filter-date-range');
    // Both land before the router has moved to the chosen address.
    act(() => {
      fireEvent.change(dateRange, { target: { value: '30days' } });
      fireEvent.click(screen.getByRole('link', { name: 'Prizes link' }));
    });
    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe(''));
    await waitFor(() => expect(screen.getByTestId('filter-date-range')).toHaveValue('all'));
  });
});
