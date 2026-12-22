/**
 * BankPage — weekly-reward claim status (Equoria-ffj5j)
 *
 * The claim-status fetch used to be `.catch(() => {})` with the UI defaulting
 * to "claimable", so a failed read presented a live Claim button on a money
 * surface. FRONTEND_ASYNC_STATE_DOCTRINE §1/§4: a failed read is an error with
 * a retry, never a plausible positive state.
 *
 * Owner ruling Q-DESK-894 (Equoria-lvq5w) took the balance off this page (the
 * top bar keeps it, MainNavigation.bvddn39) and Q-DESK-919 names money "EQ".
 *
 * Real BankPage + real hooks + real apiClient; MSW only at the HTTP boundary.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import BankPage from '../BankPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const claimStatusPath = `${base}/api/v1/bank/claim-status`;
const userId = '42';

function claimStatus(canClaim: boolean) {
  return HttpResponse.json({
    success: true,
    data: { canClaim, nextClaimDate: canClaim ? null : '2026-10-25T00:00:00Z', rewardAmount: 5000 },
  });
}

describe('BankPage — weekly reward claim status (Equoria-ffj5j)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  });

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: userId, username: 'BankTester', money: 15000 }}>
          <MemoryRouter initialEntries={['/bank']}>
            <BankPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  it('does not offer Claim when the claim-status request fails; shows a retryable error', async () => {
    server.use(
      http.get(claimStatusPath, () =>
        HttpResponse.json({ status: 'error', message: 'boom internals' }, { status: 500 })
      )
    );

    renderPage();

    const section = screen.getByTestId('weekly-reward-section');
    const alert = await within(section).findByRole('alert');
    expect(alert.textContent).toBeTruthy();
    expect(within(section).getByText(/couldn.t check your pay/i)).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: /try again/i })).toBeInTheDocument();
    // The claim control must not be live on a failed read.
    expect(screen.getByTestId('claim-button')).toBeDisabled();
    // Not the "claimed" lie either.
    expect(within(section).queryByText(/collected|come back next week/i)).not.toBeInTheDocument();
    // Raw server text never reaches the UI (doctrine §4).
    expect(screen.queryByText(/boom internals/i)).not.toBeInTheDocument();
  });

  it('retry re-checks the status and enables Claim when it is available', async () => {
    let calls = 0;
    server.use(
      http.get(claimStatusPath, () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json({ status: 'error', message: 'boom' }, { status: 500 });
        }
        return claimStatus(true);
      })
    );

    const user = userEvent.setup();
    renderPage();

    const section = screen.getByTestId('weekly-reward-section');
    await user.click(await within(section).findByRole('button', { name: /try again/i }));

    await screen.findByText(/it.s waiting for you/i);
    expect(screen.getByTestId('claim-button')).toBeEnabled();
    expect(within(section).queryByRole('alert')).not.toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it('keeps Claim unavailable while the status is still being checked', async () => {
    server.use(
      http.get(claimStatusPath, async () => {
        await delay(200);
        return claimStatus(true);
      })
    );

    renderPage();

    expect(screen.getByTestId('claim-button')).toBeDisabled();
    await screen.findByText(/it.s waiting for you/i);
    expect(screen.getByTestId('claim-button')).toBeEnabled();
  });

  it('shows the claimed state when the server says it is already claimed', async () => {
    server.use(http.get(claimStatusPath, () => claimStatus(false)));

    renderPage();

    expect(await screen.findByText(/come back next week/i)).toBeInTheDocument();
    expect(screen.getByTestId('claim-button')).toBeDisabled();
  });

  it('shows the Claim button when the server says it is claimable', async () => {
    server.use(http.get(claimStatusPath, () => claimStatus(true)));

    renderPage();

    expect(await screen.findByText(/it.s waiting for you/i)).toBeInTheDocument();
    expect(screen.getByTestId('claim-button')).toBeEnabled();
  });
});

describe('BankPage — weeks lost to an outage (Equoria-puj1e.5, owner ruling 2026-10-12)', () => {
  const owedStatus = (owedClaims: number, claimAmount: number) =>
    HttpResponse.json({
      success: true,
      data: { canClaim: true, nextClaimDate: null, rewardAmount: 5000, owedClaims, claimAmount },
    });

  const renderOwed = () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: userId, money: 15000 }}>
          <MemoryRouter initialEntries={['/bank']}>
            <BankPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
  };

  it('puts this week and the owed week on the button, with the whole amount', async () => {
    server.use(http.get(claimStatusPath, () => owedStatus(1, 10000)));

    renderOwed();

    expect(
      await screen.findByText('This week’s pay, plus 1 week of pay lost while the game was down.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('claim-button')).toHaveTextContent('Collect 10,000 EQ');
    expect(screen.getByTestId('claim-button')).toBeEnabled();
  });

  it('offers the owed weeks alone once this week is already claimed', async () => {
    server.use(http.get(claimStatusPath, () => owedStatus(2, 10000)));

    renderOwed();

    expect(
      await screen.findByText('The pay for 2 weeks lost while the game was down.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('claim-button')).toHaveTextContent('Collect 10,000 EQ');
  });
});
