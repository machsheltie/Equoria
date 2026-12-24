/**
 * Club Parades in the browser (Equoria-ni6lx; Q-DESK-487, 526, 800, 801, 802).
 *
 * Boundary-level: the REAL My Club tab, hooks and api-client; only the network is
 * stubbed (MSW). A club's president sees "Hold a Parade" and can open one; a member
 * cannot (Q-DESK-1003, 1008, 1011, Equoria-82i2l. Old contract: an officer could too).
 * The request goes to POST /api/v1/shows/club as a Parade with only a name, discipline
 * and entry fee (no prize, no host).
 * Q-DESK-1065 (Equoria-eb13w): a Parade is open to every horse. Old contract: the
 * form offered a horse level and sent it.
 * A refusal is shown in authored words, never the server's text.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import ClubsPage from '../ClubsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const club = {
  id: 10,
  name: 'Dressage Enthusiasts',
  type: 'discipline',
  category: 'Dressage',
  description: 'For lovers of dressage.',
  memberCount: 12,
  createdAt: '2026-01-01T00:00:00Z',
  leader: { id: 'user-9', username: 'clublead' },
};

const asRole = (role: 'member' | 'president') =>
  server.use(
    http.get(`${base}/api/v1/clubs/mine`, () =>
      HttpResponse.json({
        memberships: [{ id: 1, club, role, joinedAt: '2026-01-15T00:00:00Z' }],
      })
    )
  );

async function openMyClubTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MockAuthProvider>
          <ClubsPage />
        </MockAuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await user.click(screen.getByTestId('tab-my-club'));
  return user;
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByTestId('club-parade-name'), 'Spring Pageant');
  await user.selectOptions(screen.getByTestId('club-parade-discipline'), 'Dressage');
  const fee = screen.getByTestId('club-parade-fee');
  await user.clear(fee);
  await user.type(fee, '25');
}

describe('a club president opens a club Parade', () => {
  it('shows no Parade button to an ordinary member', async () => {
    asRole('member');
    await openMyClubTab();
    expect(await screen.findByText('My Clubs')).toBeInTheDocument();
    expect(screen.queryByTestId('club-parade-toggle-10')).not.toBeInTheDocument();
  });

  it('lets the president open a Parade: only the president’s choices are sent', async () => {
    asRole('president');
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.post(`${base}/api/v1/shows/club`, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            success: true,
            data: {
              show: {
                id: 77,
                name: 'Spring Pageant',
                discipline: 'Dressage',
                entryFee: 25,
                runDate: '2026-12-28T00:00:00Z',
              },
            },
          },
          { status: 201 }
        );
      })
    );
    const user = await openMyClubTab();
    await user.click(await screen.findByTestId('club-parade-toggle-10'));
    // The president is told what the club pays and that it can never be changed.
    expect(screen.getByText(/1,000 EQ from its own EQ/)).toBeInTheDocument();
    expect(screen.getByText(/neither the fee nor the prize can change/)).toBeInTheDocument();
    // Open to every horse: there is no level to choose.
    expect(screen.queryByLabelText(/level/i)).not.toBeInTheDocument();
    await fillForm(user);
    // What the club pays sits on the button; there is no receipt (owner ruling 2026-10-26).
    expect(screen.getByTestId('club-parade-submit')).toHaveTextContent(
      'Open the Parade (1,000 EQ)'
    );
    await user.click(screen.getByTestId('club-parade-submit'));

    await waitFor(() =>
      expect(screen.queryByTestId('club-parade-form-10')).not.toBeInTheDocument()
    );
    expect(screen.queryByText(/Spring Pageant|set aside|is open/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByTestId('club-parade-toggle-10')).toHaveAttribute('aria-expanded', 'false');
    expect(sent).toEqual({
      clubId: 10,
      name: 'Spring Pageant',
      discipline: 'Dressage',
      entryFee: 25,
      showType: 'parade',
    });
  });

  it.each([{ code: 'notClubPresident' }, {}])(
    'says only the president can open one when the server refuses with %o',
    async (refusal) => {
      asRole('president');
      server.use(
        http.post(`${base}/api/v1/shows/club`, () =>
          HttpResponse.json(
            { success: false, ...refusal, message: 'RAW-SERVER-TEXT leak' },
            { status: 403 }
          )
        )
      );
      const user = await openMyClubTab();
      await user.click(await screen.findByTestId('club-parade-toggle-10'));
      await fillForm(user);
      await user.click(screen.getByTestId('club-parade-submit'));

      expect(
        await screen.findByText('Only the club’s president can open a Parade.')
      ).toBeInTheDocument();
    }
  );

  it('keeps the form and explains a club that cannot cover the prize', async () => {
    asRole('president');
    server.use(
      http.post(`${base}/api/v1/shows/club`, () =>
        HttpResponse.json(
          { success: false, code: 'clubTreasuryShort', message: 'RAW-SERVER-TEXT leak' },
          { status: 409 }
        )
      )
    );
    const user = await openMyClubTab();
    await user.click(await screen.findByTestId('club-parade-toggle-10'));
    await fillForm(user);
    await user.click(screen.getByTestId('club-parade-submit'));

    expect(await screen.findByText(/doesn’t have enough EQ for the prize/)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    expect(screen.getByTestId('club-parade-name')).toHaveValue('Spring Pageant');
  });

  it('keeps the form and explains a name already taken', async () => {
    asRole('president');
    server.use(
      http.post(`${base}/api/v1/shows/club`, () =>
        HttpResponse.json(
          { success: false, code: 'showNameTaken', message: 'RAW-SERVER-TEXT leak' },
          { status: 409 }
        )
      )
    );
    const user = await openMyClubTab();
    await user.click(await screen.findByTestId('club-parade-toggle-10'));
    await fillForm(user);
    await user.click(screen.getByTestId('club-parade-submit'));

    expect(await screen.findByText(/show with that name already exists/)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('cannot be sent without a name and a discipline, or with a fee over 100,000', async () => {
    asRole('president');
    const user = await openMyClubTab();
    await user.click(await screen.findByTestId('club-parade-toggle-10'));
    const submit = await screen.findByTestId('club-parade-submit');
    expect(submit).toBeDisabled();

    await fillForm(user);
    await waitFor(() => expect(submit).toBeEnabled());
    const fee = screen.getByTestId('club-parade-fee');
    await user.clear(fee);
    await user.type(fee, '100001');
    expect(submit).toBeDisabled();
    expect(screen.getByText('Enter a whole number from 0 to 100,000.')).toBeInTheDocument();
  });
});
