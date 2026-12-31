/**
 * BankPage — the Vault is only where the player picks up the week's pay
 * (Equoria-lvq5w, owner rulings Q-DESK-894 and Q-DESK-919).
 *
 * Real BankPage, MainNavigation, AuthProvider and apiClient; MSW only at the
 * HTTP boundary.
 */
import { describe, it, expect } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function renderVault(queryClient = newClient()) {
  return render(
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

  it('does not repeat an amount that is what the button said (Equoria-hoawb.3)', async () => {
    stubBank();
    renderVault();
    await userEvent.click(await screen.findByRole('button', { name: 'Collect 7,250 EQ' }));
    expect(await screen.findByText(/^Come back next week/)).toBeInTheDocument();
    expect(screen.queryByText(/You collected/)).not.toBeInTheDocument();
  });

  it('says what was paid when Premium ended while the page was open (Equoria-hoawb.3)', async () => {
    stubBank();
    server.use(
      http.get(`${base}/api/v1/bank/claim-status`, () =>
        HttpResponse.json({
          success: true,
          data: { canClaim: true, nextClaimDate: null, rewardAmount: 10000, claimAmount: 10000 },
        })
      ),
      http.post(`${base}/api/v1/bank/claim`, () =>
        HttpResponse.json({
          success: true,
          data: { amount: 5000, newBalance: 20000, nextClaimDate: '2026-12-27T05:00:00Z' },
        })
      )
    );
    renderVault();
    await userEvent.click(await screen.findByRole('button', { name: 'Collect 10,000 EQ' }));
    expect(
      await screen.findByText(
        'You collected 5,000 EQ. Come back next week — a new pay week starts Sunday, Eastern time.'
      )
    ).toBeInTheDocument();
  });

  it.each([
    ['after the page saw the new week open', true],
    ['when the page first reads the new week as collected', false],
  ])('keeps what was paid to its own pay week, %s (Equoria-hoawb.3)', async (_when, seenOpen) => {
    stubBank();
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const thisSunday = inDays(3);
    const nextSunday = inDays(10);
    const open = { canClaim: true, nextClaimDate: null, rewardAmount: 10000, claimAmount: 10000 };
    const taken = (nextClaimDate: string) => ({
      canClaim: false,
      nextClaimDate,
      rewardAmount: 10000,
      claimAmount: 0,
    });
    let status: object = open;
    server.use(
      http.get(`${base}/api/v1/bank/claim-status`, () =>
        HttpResponse.json({ success: true, data: status })
      ),
      http.post(`${base}/api/v1/bank/claim`, () =>
        HttpResponse.json({
          success: true,
          data: { amount: 5000, newBalance: 20000, nextClaimDate: thisSunday },
        })
      )
    );
    const queryClient = newClient();
    renderVault(queryClient);
    const readAgain = () =>
      act(() => queryClient.refetchQueries({ queryKey: ['bank', 'claim-status'] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Collect 10,000 EQ' }));
    expect(await screen.findByText(/^You collected 5,000 EQ\./)).toBeInTheDocument();

    status = taken(thisSunday);
    await readAgain();
    expect(screen.getByText(/^You collected 5,000 EQ\./)).toBeInTheDocument();

    // The next week: its pay is collected in another tab.
    if (seenOpen) {
      status = open;
      await readAgain();
      expect(await screen.findByRole('button', { name: 'Collect 10,000 EQ' })).toBeEnabled();
    }
    status = taken(nextSunday);
    await readAgain();
    expect(await screen.findByText(/^Come back next week/)).toBeInTheDocument();
    expect(screen.queryByText(/You collected/)).not.toBeInTheDocument();
  });

  it('a double click sends one claim', async () => {
    stubBank();
    let claims = 0;
    server.use(
      http.post(`${base}/api/v1/bank/claim`, async () => {
        claims += 1;
        await delay(100);
        return HttpResponse.json({
          success: true,
          data: { amount: 7250, newBalance: 22250, nextClaimDate: '2026-12-27T05:00:00Z' },
        });
      })
    );
    const user = userEvent.setup();
    renderVault();

    await user.dblClick(await screen.findByRole('button', { name: 'Collect 7,250 EQ' }));

    expect(await screen.findByRole('button', { name: 'Collected' })).toBeDisabled();
    expect(claims).toBe(1);
  });

  it('coming back after collecting never offers the pay again while the status is re-read', async () => {
    stubBank();
    const queryClient = newClient();
    const user = userEvent.setup();
    const firstVisit = renderVault(queryClient);
    await user.click(await screen.findByRole('button', { name: 'Collect 7,250 EQ' }));
    await screen.findByRole('button', { name: 'Collected' });
    firstVisit.unmount();

    let reads = 0;
    server.use(
      http.get(`${base}/api/v1/bank/claim-status`, async () => {
        reads += 1;
        await delay('infinite');
        return HttpResponse.json({});
      })
    );
    renderVault(queryClient);

    await waitFor(() => expect(reads).toBe(1));
    expect(screen.getByTestId('claim-button')).toHaveTextContent('Collected');
    expect(screen.getByTestId('claim-button')).toBeDisabled();
  });

  it('a page left open past the weekly reset offers the new week’s pay', async () => {
    stubBank();
    let weekStart = 0;
    server.use(
      http.get(`${base}/api/v1/bank/claim-status`, () => {
        const canClaim = weekStart === 0 || Date.now() >= weekStart;
        return HttpResponse.json({
          success: true,
          data: {
            canClaim,
            nextClaimDate: canClaim ? null : new Date(weekStart).toISOString(),
            rewardAmount: 7250,
          },
        });
      }),
      http.post(`${base}/api/v1/bank/claim`, () => {
        weekStart = Date.now() + 600;
        return HttpResponse.json({
          success: true,
          data: {
            amount: 7250,
            newBalance: 22250,
            nextClaimDate: new Date(weekStart).toISOString(),
          },
        });
      })
    );
    const user = userEvent.setup();
    renderVault();

    await user.click(await screen.findByRole('button', { name: 'Collect 7,250 EQ' }));
    expect(await screen.findByRole('button', { name: 'Collected' })).toBeDisabled();

    expect(
      await screen.findByRole('button', { name: 'Collect 7,250 EQ' }, { timeout: 3000 })
    ).toBeEnabled();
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
