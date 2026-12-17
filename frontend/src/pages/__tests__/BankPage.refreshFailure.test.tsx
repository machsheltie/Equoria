/**
 * BankPage — a failed refresh of already-loaded history must not be silent
 * (Equoria-eazaw, follow-up to Equoria-uwa53).
 *
 * Real BankPage, real hook, real react-query client; MSW only at the HTTP
 * boundary. The refresh is a real `refetchQueries` on the page's own client.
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

const useClaimStatus = () =>
  http.get(`${base}/api/v1/bank/claim-status`, () =>
    HttpResponse.json({
      success: true,
      data: { canClaim: true, nextClaimDate: null, rewardAmount: 5000 },
    })
  );

const renderBank = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: '42', username: 'BankTester', money: 15000 }}>
        <MemoryRouter initialEntries={['/bank']}>
          <BankPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
};

const rowIds = () =>
  screen.queryAllByTestId(/^transaction-\d+$/).map((el) => el.getAttribute('data-testid'));

describe('BankPage — failed refresh of loaded history (Equoria-eazaw)', () => {
  it('keeps the loaded rows and shows an inline error with a retry when a refresh fails', async () => {
    let failRefresh = false;
    server.use(
      http.get(`${base}/api/v1/users/transactions`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (!cursor && failRefresh) {
          return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
        }
        return HttpResponse.json({ success: true, data: pageAfter(cursor) });
      }),
      useClaimStatus()
    );
    const user = userEvent.setup();
    const client = renderBank();
    await screen.findByTestId('transaction-45');
    expect(rowIds()).toHaveLength(20);

    failRefresh = true;
    await client.refetchQueries({ queryKey: ['transactions', '42', 'pages', 20] });

    await screen.findByText(/couldn't load your ledger/i);
    expect(rowIds()).toHaveLength(20);
    expect(screen.getByTestId('transaction-45')).toBeInTheDocument();

    // Retry: the server recovers, the error clears and the rows stay.
    failRefresh = false;
    await user.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() =>
      expect(screen.queryByText(/couldn't load your ledger/i)).not.toBeInTheDocument()
    );
    expect(rowIds()).toHaveLength(20);
    expect(screen.getByTestId('older-transactions-button')).toBeInTheDocument();
  });

  it('still keeps the rows and offers Show older retry when an older page read fails', async () => {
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
    expect(rowIds()).toHaveLength(20);
    expect(screen.queryByText(/couldn't load your ledger/i)).not.toBeInTheDocument();

    failOlder = false;
    await user.click(screen.getByTestId('older-transactions-button'));
    await waitFor(() => expect(rowIds()).toHaveLength(40));
  });
});
