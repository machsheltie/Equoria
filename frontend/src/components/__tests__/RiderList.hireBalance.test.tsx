/**
 * RiderList — a hire updates the coin balance shown at the top, without another action
 * (Equoria-2xa5s, mirrors GroomList.refreshBalance; the staff refresh fee story is
 * Equoria-7rh8m).
 *
 * The balance is server state under ['profile'] (useProfile in hooks/useAuth).
 *
 * Test contract changed by owner ruling Q-DESK-873 (2026-12-18, Equoria-cs5sh.7): every
 * player sees one shared list of riders for hire. Old contract (RiderList.refreshBalance):
 * a paid Refresh of the player's private offers cost 50 and moved the shown balance. That
 * Refresh is gone; a hire is now the only spending in this list, so the same two checks
 * are made on it.
 *
 * Boundary-level: the real RiderList, useHireRiderFromPool and useProfile run; only the
 * network is stubbed (MSW).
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
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const poolUrl = `${base}/api/v1/riders/free-agents`;
const hireUrl = `${base}/api/v1/riders/free-agents/hire`;
const PROFILE = `${base}/api/v1/auth/profile`;

const weeklyRate = 200;

const pool = {
  riders: [
    {
      id: 41,
      firstName: 'Ada',
      lastName: 'Vane',
      name: 'Ada Vane',
      personality: 'methodical',
      personalityLabel: 'Methodical',
      starLevel: 'novice',
      weeklyRate,
      bio: 'Steady in the saddle.',
    },
  ],
  total: 1,
};

/** Stands in for the coin count at the top of the page: the real ['profile'] query. */
function ShownBalance() {
  const { data } = useProfile();
  return <output data-testid="shown-balance">{data ? String(data.user.money) : 'loading'}</output>;
}

/**
 * The server holds the balance. The profile reads return whatever it holds; a
 * successful hire debits the week server-side. `hireOutcome` decides whether the hire
 * succeeds or is refused.
 */
function serve(hireOutcome: 'success' | 'refused') {
  let money = 5000;
  const posts: unknown[] = [];
  server.use(
    http.get(PROFILE, () =>
      HttpResponse.json({
        data: { user: { id: 'u1', username: 'player', email: 'p@example.com', money } },
      })
    ),
    http.get(poolUrl, () => HttpResponse.json({ success: true, data: pool })),
    http.post(hireUrl, async ({ request }) => {
      posts.push(((await request.json()) as { riderId?: unknown }).riderId);
      if (hireOutcome === 'refused') {
        return HttpResponse.json(
          { success: false, message: 'RAW-SERVER-TEXT leak' },
          { status: 400 }
        );
      }
      money -= weeklyRate;
      return HttpResponse.json(
        {
          success: true,
          data: {
            rider: { id: 41, name: 'Ada Vane', starLevel: 'novice' },
            cost: weeklyRate,
            remainingMoney: money,
          },
        },
        { status: 201 }
      );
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
        <RiderList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('RiderList — coin balance after a hire (Equoria-2xa5s)', () => {
  it('the shown balance drops by one week of pay after a hire, without another action', async () => {
    const { posts } = serve('success');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByTestId('returning-rider-41-hire'));

    await waitFor(() => expect(posts).toEqual([41]));
    await waitFor(() =>
      expect(screen.getByTestId('shown-balance')).toHaveTextContent(String(5000 - weeklyRate))
    );
  });

  it('a refused hire leaves the shown balance unchanged', async () => {
    const { posts } = serve('refused');
    const user = userEvent.setup();
    renderList();

    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    await user.click(await screen.findByTestId('returning-rider-41-hire'));

    await waitFor(() => expect(posts).toEqual([41]));
    await waitFor(() => expect(screen.getByTestId('shown-balance')).toHaveTextContent('5000'));
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });
});
