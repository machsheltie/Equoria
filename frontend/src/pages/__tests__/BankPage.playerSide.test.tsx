/**
 * BankPage — the history reads income and spending the right way round
 * (Equoria-qyhir).
 *
 * The server now returns only the player's own side of each move with the
 * direction the player experienced (Horse Trader buy: one spend; prize payout
 * and host revenue: income; entry fee and funded prize: spending). The page
 * shows exactly those rows: a credit is income (+), a debit is spending (-),
 * and nothing is added or hidden on the page. Real BankPage, real hook, real
 * apiClient; MSW only at the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import BankPage from '../BankPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const row = (
  id: number,
  type: 'credit' | 'debit',
  amount: number,
  category: string,
  description: string
) => ({
  id,
  type,
  amount,
  category,
  description,
  balanceAfter: null,
  metadata: {},
  timestamp: '2026-12-01T10:00:00Z',
});

const history = [
  row(1, 'debit', 1000, 'horseTraderPurchase', 'Purchased Arabian from Horse Trader'),
  row(2, 'debit', 100, 'competitionEntry', 'Entry fee for show 7'),
  row(3, 'debit', 1000, 'showCreatePrizeEscrow', 'Prize escrow for show "Spring Dressage"'),
  row(4, 'credit', 500, 'showPayoutPrize', 'Prize payout for show 7, placement 1'),
  row(5, 'credit', 300, 'showEntryFeesReceived', 'Entry fees received for show 7'),
];

describe('BankPage — income and spending (Equoria-qyhir)', () => {
  it('shows each server row once, credits as income and debits as spending', async () => {
    server.use(
      http.get(`${base}/api/v1/users/transactions`, () =>
        HttpResponse.json({
          success: true,
          data: { transactions: history, total: history.length, page: 1, pageSize: 20 },
        })
      ),
      http.get(`${base}/api/v1/bank/claim-status`, () =>
        HttpResponse.json({
          success: true,
          data: { canClaim: true, nextClaimDate: null, rewardAmount: 5000 },
        })
      )
    );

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

    await screen.findByTestId('transaction-1');
    expect(screen.getAllByTestId(/^transaction-\d+$/)).toHaveLength(history.length);

    const expectations: Array<[number, string]> = [
      [1, '1,000'],
      [2, '100'],
      [3, '1,000'],
      [4, '500'],
      [5, '300'],
    ];
    for (const [id, amount] of expectations) {
      const item = within(screen.getByTestId(`transaction-${id}`));
      const sign = history[id - 1].type === 'credit' ? /^\+/ : /^[-−]/;
      expect(item.getByText(new RegExp(`${amount}$`)).textContent).toMatch(sign);
    }
  });
});
