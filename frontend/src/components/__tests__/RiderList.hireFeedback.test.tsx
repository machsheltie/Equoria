/**
 * RiderList — hire failure feedback, and an honest load failure
 * (Equoria-ln49p; FRONTEND_ASYNC_STATE_DOCTRINE §1/§2/§3).
 *
 * Boundary-level: the REAL useRiderPool / useHireRiderFromPool hooks run through the REAL api-client; only the
 * network is stubbed (MSW). The defects: a rejected hire (roster cap, funds)
 * left the screen exactly as it was, so the player saw
 * nothing; a failed marketplace load printed the raw server message.
 *
 * Test contract changed by owner ruling Q-DESK-873 (2026-12-18, Equoria-cs5sh.7): every
 * player sees one shared list of riders for hire. Old contract: these cards were the
 * player's own private offers (/riders/marketplace, hired by marketplaceId), with a paid
 * Refresh whose refusal was announced beside it (Equoria-oe9y8). The offers and the
 * Refresh are gone, and the refresh test with them; every other check is the same, on the
 * shared list.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const poolUrl = `${base}/api/v1/riders/free-agents`;
const hireUrl = `${base}/api/v1/riders/free-agents/hire`;

const pool = {
  riders: [
    {
      id: 41,
      firstName: 'Ada',
      lastName: 'Vane',
      name: 'Ada Vane',
      personality: 'methodical',
      personalityLabel: 'Methodical',
      starLevel: 'rookie',
      weeklyRate: 100,
      bio: 'Steady in the saddle.',
    },
  ],
  total: 1,
};

// A deliberately recognisable server body: it must never reach the screen.
const refusal = (status: number) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT leak' }, { status });

function renderList() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <RiderList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

// Owner ruling 2026-10-28 (q230): hiring is one click, with the fee on the button and
// no confirmation box, so a refusal now shows on the card that was clicked.
describe('RiderList — hire feedback (Equoria-ln49p)', () => {
  it('a refused hire says so on the clicked card, with no server text', async () => {
    server.use(
      http.get(poolUrl, () => HttpResponse.json({ success: true, data: pool })),
      http.post(hireUrl, () => refusal(400))
    );
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByTestId('returning-rider-41-hire'));

    const card = screen.getByTestId('returning-rider-41');
    const alert = await within(card).findByRole('alert');
    expect(alert).toHaveTextContent(/roster/i);
    expect(alert).toHaveTextContent(/balance|funds/i);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    // No confirmation box, and the button is ready for another try.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('returning-rider-41-hire')).toBeEnabled();
  });

  it('a server fault on hire shows the shared class copy, not server text', async () => {
    server.use(
      http.get(poolUrl, () => HttpResponse.json({ success: true, data: pool })),
      http.post(hireUrl, () => refusal(500))
    );
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByTestId('returning-rider-41-hire'));

    const alert = await within(screen.getByTestId('returning-rider-41')).findByRole('alert');
    expect(alert).toHaveTextContent(/something went wrong/i);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('a stale hire error is cleared by the next click', async () => {
    let calls = 0;
    server.use(
      http.get(poolUrl, () => HttpResponse.json({ success: true, data: pool })),
      http.post(hireUrl, () => {
        calls += 1;
        return calls === 1
          ? refusal(500)
          : HttpResponse.json(
              { success: true, data: { rider: { id: 1 }, cost: 100 } },
              { status: 201 }
            );
      })
    );
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByTestId('returning-rider-41-hire'));
    const card = screen.getByTestId('returning-rider-41');
    await within(card).findByRole('alert');
    await user.click(screen.getByTestId('returning-rider-41-hire'));

    await waitFor(() => expect(within(card).queryByRole('alert')).not.toBeInTheDocument());
    expect(calls).toBe(2);
  });
});

describe('RiderList — load failure copy', () => {
  it('a failed marketplace load shows class copy, never the server text', async () => {
    server.use(http.get(poolUrl, () => refusal(500)));
    renderList();

    expect(await screen.findByRole('button', { name: /retry|try again/i })).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('retry on a failed load refetches the list', async () => {
    let gets = 0;
    server.use(
      http.get(poolUrl, () => {
        gets += 1;
        return gets === 1 ? refusal(500) : HttpResponse.json({ success: true, data: pool });
      })
    );
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByRole('button', { name: /retry|try again/i }));

    expect(await screen.findByTestId('returning-rider-41')).toBeInTheDocument();
    expect(gets).toBe(2);
  });
});
