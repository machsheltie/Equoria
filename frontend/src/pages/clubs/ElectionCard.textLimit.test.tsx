/**
 * The statement a player stands with (Equoria-g8g7t): its box stops at the server's limit, and a
 * statement the server refuses is not reported as a closed election.
 *
 * Boundary-level: the real hooks and api-client; only the network is stubbed (MSW).
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import type { ClubElection } from '@/lib/api-client';
import { clubStatementMaxLength } from '@/constants/clubTextLimits';
import { ElectionCard } from './ElectionCard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const vote = `${base}/api/v1/clubs/elections/7`;
const election = {
  id: 7,
  clubId: 101,
  position: 'President',
  status: 'open',
  startsAt: '2026-10-01T00:00:00Z',
  endsAt: '2026-11-01T00:00:00Z',
} as ClubElection;

async function openStatementBox(refusal?: { status: number; body: object }) {
  server.use(
    http.get(`${vote}/results`, () => HttpResponse.json({ election, candidates: [] })),
    http.post(`${vote}/nominate`, () =>
      refusal
        ? HttpResponse.json({ success: false, ...refusal.body }, { status: refusal.status })
        : HttpResponse.json({ success: true, data: {} }, { status: 201 })
    )
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ElectionCard election={election} isMember />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await user.click(await screen.findByRole('button', { name: 'Stand for president' }));
  return { user, box: screen.getByLabelText('Nomination statement') };
}

describe('the statement box', () => {
  it('stops at 500 characters, the limit the server checks', async () => {
    const { user, box } = await openStatementBox();
    expect(clubStatementMaxLength).toBe(500);
    await user.click(box);
    await user.paste('s'.repeat(501));
    expect(box).toHaveValue('s'.repeat(500));
  });

  it('counts an emoji as one, as the server does (Equoria-usyx5)', async () => {
    const { user, box } = await openStatementBox();
    await user.click(box);
    await user.paste('🐎'.repeat(501));
    expect(box).toHaveValue('🐎'.repeat(500));
  });

  it('says a refused statement was the trouble, and keeps it in the box', async () => {
    const { user, box } = await openStatementBox({
      status: 400,
      body: { code: 'textNotAccepted', message: 'Validation failed' },
    });
    await user.type(box, 'I would like to lead.');
    await user.click(screen.getByRole('button', { name: 'Submit Nomination' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That statement could not be used.');
    expect(alert).not.toHaveTextContent(/open for nominations/i);
    expect(box).toHaveValue('I would like to lead.');
  });

  it('still says a closed election is closed', async () => {
    const { user } = await openStatementBox({
      status: 400,
      body: { message: 'Election is not open' },
    });
    await user.click(screen.getByRole('button', { name: 'Submit Nomination' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "This election isn't open for nominations."
    );
  });
});
