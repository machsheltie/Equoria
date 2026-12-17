/**
 * BankPage — page back through older coin history (Equoria-uwa53).
 *
 * The Vault shows the newest 20 rows and an "older" control asks the server for
 * the next page by its keyset cursor, newest first. Real BankPage, real hook,
 * real apiClient; MSW only at the HTTP boundary. No filters, totals or summaries.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import BankPage from '../BankPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const row = (id: number) => ({
  id,
  type: 'credit' as const,
  amount: 10,
  category: 'test',
  description: `Coins entry ${id}`,
  balanceAfter: null,
  metadata: {},
  timestamp: '2026-12-01T10:00:00Z',
});

// 45 rows, ids 45..1 (newest first), served 20 at a time by cursor.
const all = Array.from({ length: 45 }, (_, i) => row(45 - i));
const pageAfter = (cursor: string | null) => {
  const start = cursor ? all.findIndex((r) => `c-${r.id}` === cursor) + 1 : 0;
  const rows = all.slice(start, start + 20);
  const hasMore = start + 20 < all.length;
  return {
    transactions: rows,
    total: all.length,
    page: 1,
    pageSize: 20,
    pageInfo: { nextCursor: hasMore ? `c-${rows.at(-1)!.id}` : null, hasMore },
  };
};

const renderBank = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MockAuthProvider userOverrides={{ id: '42', username: 'BankTester', money: 15000 }}>
        <MemoryRouter initialEntries={['/bank']}>
          <BankPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );

const useClaimStatus = () =>
  http.get(`${base}/api/v1/bank/claim-status`, () =>
    HttpResponse.json({
      success: true,
      data: { canClaim: true, nextClaimDate: null, rewardAmount: 5000 },
    })
  );

describe('BankPage — older coin history (Equoria-uwa53)', () => {
  it('pages back across three pages, newest first, each row once, until none are left', async () => {
    const cursorsAsked: Array<string | null> = [];
    server.use(
      http.get(`${base}/api/v1/users/transactions`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursorsAsked.push(cursor);
        return HttpResponse.json({ success: true, data: pageAfter(cursor) });
      }),
      useClaimStatus()
    );
    const user = userEvent.setup();
    renderBank();

    await screen.findByTestId('transaction-45');
    expect(screen.getAllByTestId(/^transaction-\d+$/)).toHaveLength(20);
    expect(screen.queryByTestId('transaction-25')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('older-transactions-button'));
    await screen.findByTestId('transaction-25');
    expect(screen.getAllByTestId(/^transaction-\d+$/)).toHaveLength(40);

    await user.click(screen.getByTestId('older-transactions-button'));
    await screen.findByTestId('transaction-1');
    const ids = screen
      .getAllByTestId(/^transaction-\d+$/)
      .map((el) => Number(el.getAttribute('data-testid')!.replace('transaction-', '')));
    expect(ids).toEqual(all.map((r) => r.id));
    expect(cursorsAsked).toEqual([null, 'c-26', 'c-6']);
    // The last page ends the walk: nothing older to ask for.
    expect(screen.queryByTestId('older-transactions-button')).not.toBeInTheDocument();
  });

  it('offers no older control when the whole history fits on one page', async () => {
    server.use(
      http.get(`${base}/api/v1/users/transactions`, () =>
        HttpResponse.json({
          success: true,
          data: {
            transactions: [row(2), row(1)],
            total: 2,
            page: 1,
            pageSize: 20,
            pageInfo: { nextCursor: null, hasMore: false },
          },
        })
      ),
      useClaimStatus()
    );
    renderBank();
    await screen.findByTestId('transaction-2');
    expect(screen.queryByTestId('older-transactions-button')).not.toBeInTheDocument();
  });

  it('keeps the rows on screen and says so when older entries fail to load, then retries', async () => {
    let failOlder = true;
    server.use(
      http.get(`${base}/api/v1/users/transactions`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor && failOlder) {
          return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
        }
        return HttpResponse.json({ success: true, data: pageAfter(cursor) });
      }),
      useClaimStatus()
    );
    const user = userEvent.setup();
    renderBank();
    await screen.findByTestId('transaction-45');

    await user.click(screen.getByTestId('older-transactions-button'));
    await screen.findByText(/couldn't load older entries/i);
    expect(screen.getAllByTestId(/^transaction-\d+$/)).toHaveLength(20);
    expect(screen.queryByText(/Couldn't load transactions/i)).not.toBeInTheDocument();

    failOlder = false;
    await user.click(screen.getByTestId('older-transactions-button'));
    await waitFor(() => expect(screen.getAllByTestId(/^transaction-\d+$/)).toHaveLength(40));
  });
});
