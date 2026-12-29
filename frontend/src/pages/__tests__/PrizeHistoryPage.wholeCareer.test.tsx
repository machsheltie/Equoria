/**
 * Prize History over a whole career: server paging, sort and filters
 * (Equoria-qwq3t). Same boundary as PrizeHistoryPage.test.tsx: the real page,
 * hook, api client and history component, with only the network stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { useLocation, useNavigate } from 'react-router';
import { MemoryRouter, Routes, Route, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { careerFields } from '@/test/msw/handlers/prizes';
import PrizeHistoryPage from '../PrizeHistoryPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = '123';
const prizeHistoryPath = `${base}/api/v1/users/${userId}/prize-history`;

/** The page's address, and the browser's Back button. */
const Browser = () => {
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{search}</output>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
};

describe('PrizeHistoryPage over a whole career (Equoria-qwq3t)', () => {
  const pageSize = 20;
  /** 45 results, newest first; the 9 oldest are wins by Storm in Racing. */
  const longCareer = Array.from({ length: 45 }, (_, i) => ({
    competitionResultId: 1000 - i,
    competitionName: `Career Show ${i + 1}`,
    horseId: i < 36 ? 1 : 2,
    horseName: i < 36 ? 'Thunder' : 'Storm',
    discipline: i < 36 ? 'dressage' : 'Racing',
    placement: i < 36 ? 4 : 1,
    prizeMoney: i < 36 ? 0 : 100,
    runDate: new Date(Date.UTC(2026, 2, 15) - i * 24 * 60 * 60 * 1000).toISOString(),
  }));
  let requests: URLSearchParams[];

  /** The route's answer for a long career: filters, then one page of the rest. */
  const answer = (request: Request) => {
    const params = new URL(request.url).searchParams;
    requests.push(params);
    const horseId = params.get('horseId');
    const discipline = params.get('discipline');
    const offset = Number(params.get('offset') ?? 0);
    const matching = longCareer.filter(
      (row) =>
        (!horseId || row.horseId === Number(horseId)) &&
        (!discipline || row.discipline === discipline) &&
        params.get('dateRange') !== '7days' // nothing in the last week
    );
    return HttpResponse.json({
      success: true,
      data: {
        prizeHistory: matching.slice(offset, offset + pageSize),
        pagination: {
          total: matching.length,
          limit: pageSize,
          offset,
          hasMore: offset + pageSize < matching.length,
        },
        ...careerFields(longCareer),
      },
    });
  };

  const renderPage = (route = '/prizes') =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ id: userId, username: 'TestUser' }}>
          <MemoryRouter initialEntries={[route]}>
            <Browser />
            <Routes>
              <Route path="/prizes" element={<PrizeHistoryPage />} />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  beforeEach(() => {
    requests = [];
    server.use(http.get(prizeHistoryPath, ({ request }) => answer(request)));
  });

  it('counts the whole career and pages through all of it', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByTestId('page-info')).toHaveTextContent('Page 1 of 3');
    expect(screen.getByTestId('total-transactions')).toHaveTextContent('45');
    expect(screen.getByTestId('stat-total-competitions')).toHaveTextContent('45');
    expect(screen.getByTestId('stat-total-prize-money')).toHaveTextContent('900 EQ');
    expect(screen.getByTestId('stat-win-rate')).toHaveTextContent(/20%$/);

    await user.click(screen.getByTestId('next-page-btn'));
    expect(await screen.findByText('Career Show 21')).toBeInTheDocument();
    expect(requests.at(-1)!.get('offset')).toBe('20');
    expect(screen.queryByText('Career Show 20')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('next-page-btn'));
    expect(await screen.findByText('Career Show 45')).toBeInTheDocument();
    expect(screen.getAllByTestId('prize-transaction-row')).toHaveLength(5);
    expect(screen.getByTestId('next-page-btn')).toBeDisabled();
  });

  it('keeps the page, and the keyboard focus on it, while the next one loads', async () => {
    const user = userEvent.setup();
    renderPage();
    const next = await screen.findByTestId('next-page-btn');
    server.use(
      http.get(prizeHistoryPath, async ({ request }) => {
        await delay(50);
        return answer(request);
      })
    );

    await user.click(next);

    expect(screen.queryByTestId('transaction-skeleton')).not.toBeInTheDocument();
    expect(await screen.findByText('Career Show 21')).toBeInTheDocument();
    expect(screen.getByTestId('next-page-btn')).toHaveFocus();
  });

  it('offers the horses and disciplines by name, filters on the server, and starts at page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('next-page-btn'));
    await screen.findByText('Career Show 21');

    const optionsOf = (testId: string) =>
      within(screen.getByTestId(testId))
        .getAllByRole('option')
        .map((option) => option.textContent);
    expect(optionsOf('filter-horse')).toEqual(['All Horses', 'Thunder', 'Storm']);
    expect(optionsOf('filter-discipline')).toEqual(['All Disciplines', 'Racing', 'Dressage']);

    await user.selectOptions(screen.getByTestId('filter-horse'), 'Storm');
    expect(await screen.findByText('Career Show 37')).toBeInTheDocument();
    expect(requests.at(-1)!.get('horseId')).toBe('2');
    expect(requests.at(-1)!.get('offset')).toBe('0');
    expect(screen.getByTestId('page-info')).toHaveTextContent('Page 1 of 1');
    expect(screen.getByTestId('total-transactions')).toHaveTextContent('9');
    expect(screen.getByTestId('filter-horse')).toHaveValue('2');
    // The figures stay the career's, as on Profile.
    expect(screen.getByTestId('stat-total-competitions')).toHaveTextContent('45');

    await user.click(screen.getByTestId('clear-filters'));
    expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
    expect(screen.getByTestId('filter-horse')).toHaveValue('all');
    expect(screen.getByTestId('page-info')).toHaveTextContent('Page 1 of 3');

    await user.selectOptions(screen.getByTestId('filter-discipline'), 'Dressage');
    await waitFor(() => expect(requests.at(-1)!.get('discipline')).toBe('dressage'));
    expect(requests.at(-1)!.has('horseId')).toBe(false);
  });

  it('shows the win rate exactly as Profile does', async () => {
    // 3 wins in 17 is 17.65%, which Profile shows as 17.7%.
    const career = longCareer.slice(0, 17).map((row, i) => ({ ...row, placement: i < 3 ? 1 : 4 }));
    server.use(
      http.get(prizeHistoryPath, () =>
        HttpResponse.json({
          success: true,
          data: {
            prizeHistory: career,
            pagination: { total: 17, limit: pageSize, offset: 0, hasMore: false },
            ...careerFields(career),
          },
        })
      )
    );
    renderPage();

    expect(await screen.findByTestId('stat-win-rate')).toHaveTextContent('17.7%');
  });

  it('keeps every filter chosen before the address has caught up', async () => {
    renderPage();
    await screen.findByText('Career Show 1');
    const choose = (testId: string, value: string) =>
      fireEvent.change(screen.getByTestId(testId), { target: { value } });

    // The router moves the address in a transition, which waits for the end of
    // `act`: these choices come faster than the address follows.
    act(() => {
      choose('filter-horse', '1');
      choose('filter-discipline', 'dressage');
      choose('filter-date-range', '30days');
    });

    expect(screen.getByTestId('address')).toHaveTextContent(
      '?dateRange=30days&horseId=1&discipline=dressage'
    );
    expect(screen.getByTestId('filter-horse')).toHaveValue('1');
    expect(screen.getByTestId('filter-discipline')).toHaveValue('dressage');
    expect(screen.getByTestId('filter-date-range')).toHaveValue('30days');
    await waitFor(() => expect(requests.at(-1)!.get('dateRange')).toBe('30days'));
    expect(requests.at(-1)!.get('horseId')).toBe('1');
    expect(requests.at(-1)!.get('discipline')).toBe('dressage');
  });

  it('goes back to the filters before the last choice', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Career Show 1');
    await user.selectOptions(screen.getByTestId('filter-horse'), 'Storm');
    await user.selectOptions(screen.getByTestId('filter-discipline'), 'Racing');

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('filter-horse')).toHaveValue('2');
    expect(screen.getByTestId('filter-discipline')).toHaveValue('all');

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('filter-horse')).toHaveValue('all');
    expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
  });

  it('a filter that matches nothing says so and leaves the filters in reach', async () => {
    const user = userEvent.setup();
    renderPage('/prizes?dateRange=7days');

    expect(await screen.findByTestId('filtered-empty-state')).toBeInTheDocument();
    expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();

    await user.click(screen.getByTestId('clear-filters'));
    expect(screen.queryByText(/no transactions yet/i)).not.toBeInTheDocument();
    expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
  });

  it('sorts on the server and goes back to page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('next-page-btn'));
    await screen.findByText('Career Show 21');

    await user.click(screen.getByTestId('sort-prize'));

    await waitFor(() => expect(requests.at(-1)!.get('sortBy')).toBe('prize'));
    expect(requests.at(-1)!.get('sortDirection')).toBe('desc');
    expect(requests.at(-1)!.get('offset')).toBe('0');
    expect(await screen.findByText('Career Show 1')).toBeInTheDocument();
  });

  it('ignores filter values in the address that are not filters', async () => {
    renderPage('/prizes?dateRange=custom&horseId=all&discipline=all');

    expect(await screen.findByTestId('page-info')).toHaveTextContent('Page 1 of 3');
    expect(requests[0].has('horseId')).toBe(false);
    expect(requests[0].has('discipline')).toBe(false);
    expect(requests[0].get('dateRange')).not.toBe('custom');
  });
});
