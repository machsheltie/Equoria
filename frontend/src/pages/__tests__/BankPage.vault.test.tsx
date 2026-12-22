/**
 * BankPage — the Vault is only where the player picks up the week's pay
 * (Equoria-lvq5w, owner rulings Q-DESK-894 and Q-DESK-919).
 *
 * Real BankPage, MainNavigation, AuthProvider and apiClient; MSW only at the
 * HTTP boundary.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import MainNavigation from '@/components/layout/MainNavigation';
import BankPage from '../BankPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** A server whose pay is not the usual amount, so a hardcoded figure fails. */
function stubBank() {
  const seen = { profile: 0, ledger: 0 };
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      seen.profile += 1;
      // Every read after the first hangs: only the claim response can move the total.
      if (seen.profile > 1) await delay('infinite');
      return HttpResponse.json({
        success: true,
        data: { user: { id: '42', username: 'T', role: 'user', money: 15000 } },
      });
    }),
    http.get(`${base}/api/v1/users/transactions`, () => {
      seen.ledger += 1;
      return HttpResponse.json({
        success: true,
        data: { transactions: [], total: 0, page: 1, pageSize: 20 },
      });
    }),
    http.get(`${base}/api/v1/bank/claim-status`, () =>
      HttpResponse.json({
        success: true,
        data: { canClaim: true, nextClaimDate: null, rewardAmount: 7250 },
      })
    ),
    http.post(`${base}/api/v1/bank/claim`, () =>
      HttpResponse.json({
        success: true,
        data: { amount: 7250, newBalance: 22250, nextClaimDate: '2026-12-27T05:00:00Z' },
      })
    )
  );
  return seen;
}

function renderVault() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/bank']}>
          <MainNavigation hideHamburger />
          <BankPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('BankPage — the week’s pay pickup (Equoria-lvq5w)', () => {
  it('shows only the pay: amount on the button, no balance, history or info panel', async () => {
    const seen = stubBank();
    renderVault();

    expect(await screen.findByRole('button', { name: 'Collect 7,250 EQ' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'This week’s pay' })).toBeInTheDocument();
    const page = screen.getByTestId('bank-page');
    expect(screen.queryByTestId('balance-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('balance-amount')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transaction-history')).not.toBeInTheDocument();
    expect(page).not.toHaveTextContent(/balance|transaction|ledger|about the vault|coin/i);
    expect(seen.ledger).toBe(0);
  });

  it('collecting turns the button to Collected and raises the top-bar total at once', async () => {
    stubBank();
    const user = userEvent.setup();
    renderVault();

    const button = await screen.findByRole('button', { name: 'Collect 7,250 EQ' });
    await waitFor(() => expect(screen.getByTestId('coins-display')).toHaveTextContent('15,000'));
    await user.click(button);

    await waitFor(() => expect(screen.getByTestId('coins-display')).toHaveTextContent('22,250'));
    expect(screen.getByRole('button', { name: 'Collected' })).toBeDisabled();
    expect(screen.getByText(/come back next week/i)).toHaveTextContent(/Sunday, Eastern time/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names no amount before the server has given one', async () => {
    stubBank();
    server.use(
      http.get(`${base}/api/v1/bank/claim-status`, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      })
    );
    renderVault();

    expect(await screen.findByText(/looking for your pay/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collect pay' })).toBeDisabled();
    expect(screen.getByTestId('bank-page')).not.toHaveTextContent(/\d/);
  });
});
