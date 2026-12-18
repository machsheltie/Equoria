/**
 * GroomList — a paid marketplace refresh updates the coin balance shown at the
 * top, without another action (Equoria-7rh8m, audit F2).
 *
 * The balance is server state under ['profile'] (useProfile in hooks/useAuth).
 * The paid refresh spends 50 coins server-side, so the refresh mutation must
 * invalidate ['profile'] the way the farrier and vet purchase hooks do.
 *
 * Boundary-level: the real GroomList, useRefreshMarketplace and useProfile run;
 * only the network is stubbed (MSW). The balance shown is read from the real
 * ['profile'] query, not from the mocked auth context.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { useProfile } from '@/hooks/useAuth';
import GroomList from '../groom/GroomList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const MARKETPLACE = `${base}/api/v1/groom-marketplace`;
const REFRESH = `${base}/api/v1/groom-marketplace/refresh`;
const PROFILE = `${base}/api/v1/auth/profile`;

const marketplace = (paid: boolean) => ({
  grooms: [
    {
      marketplaceId: 'groom-1',
      firstName: 'Sarah',
      lastName: 'Johnson',
      personality: 'gentle',
      experience: 8,
      sessionRate: 100,
      bio: 'Experienced foal care specialist.',
      availability: true,
    },
  ],
  lastRefresh: new Date().toISOString(),
  nextFreeRefresh: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  feePerHorsePerWeek: 70,
  maxHorsesPerGroom: 10,
  refreshCost: paid ? 50 : 0,
  canRefreshFree: !paid,
  refreshCount: paid ? 1 : 0,
});

/** Stands in for the coin count at the top of the page: the real ['profile'] query. */
function ShownBalance() {
  const { data } = useProfile();
  return <output data-testid="shown-balance">{data ? String(data.user.money) : 'loading'}</output>;
}

/**
 * The server holds the balance. The profile reads return whatever it holds; a
 * successful refresh debits 50 server-side. `refreshOutcome` decides whether the
 * refresh succeeds or is refused.
 */
function serve(refreshOutcome: 'success' | 'refused') {
  let money = 5000;
  const posts: unknown[] = [];
  server.use(
    http.get(PROFILE, () =>
      HttpResponse.json({
        data: { user: { id: 'u1', username: 'player', email: 'p@example.com', money } },
      })
    ),
    http.get(MARKETPLACE, () => HttpResponse.json({ success: true, data: marketplace(true) })),
    http.post(REFRESH, async ({ request }) => {
      posts.push(((await request.json()) as { force?: unknown }).force);
      if (refreshOutcome === 'refused') {
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT leak' },
          { status: 400 }
        );
      }
      money -= 50;
      return HttpResponse.json({ success: true, data: marketplace(true) });
    })
  );
  return { posts };
}

function renderList() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <ShownBalance />
        <GroomList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('GroomList — coin balance after a paid refresh (Equoria-7rh8m)', () => {
  it('the shown balance drops by the fee after a successful paid refresh, without another action', async () => {
    const { posts } = serve('success');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByRole('button', { name: /^refresh \(50 coins\)$/i }));

    await waitFor(() => expect(posts).toEqual([true]));
    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('4950'));
  });

  it('a refused paid refresh leaves the shown balance unchanged', async () => {
    const { posts } = serve('refused');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByRole('button', { name: /^refresh \(50 coins\)$/i }));

    await screen.findByRole('alert');
    await waitFor(() => expect(posts).toEqual([true]));
    expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000');
  });
});
