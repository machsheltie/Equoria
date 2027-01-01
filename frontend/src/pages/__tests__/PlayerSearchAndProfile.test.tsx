/**
 * PlayerSearchPage & PublicPlayerProfilePage integration tests (Equoria-h3b6u, BF-02).
 *
 * Real pages, real React Router navigation, real apiClient + React Query;
 * only the network boundary is stubbed with MSW.
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { Breadcrumb } from '@/components/layout/Breadcrumb';
import PlayerSearchPage from '../PlayerSearchPage';
import PublicPlayerProfilePage from '../PublicPlayerProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function renderPlayerRoutes(initialEntry = '/players', { withPathLine = false } = {}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        {withPathLine && <Breadcrumb />}
        <Routes>
          <Route path="/players" element={<PlayerSearchPage />} />
          <Route path="/players/:username" element={<PublicPlayerProfilePage />} />
          <Route path="/horses/:id" element={<div data-testid="horse-page-stub">Horse page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('PlayerSearchPage & PublicPlayerProfilePage (Equoria-h3b6u)', () => {
  beforeEach(() => {
    server.use(
      http.get(`${base}/api/v1/users/search`, ({ request }) => {
        const url = new URL(request.url);
        const q = url.searchParams.get('username') ?? '';
        const page = Number(url.searchParams.get('page') ?? '1');
        if (q.toLowerCase() === 'pa') {
          const users =
            page === 1
              ? [{ id: 'u-p1', username: 'PageOneRider' }]
              : [{ id: 'u-p2', username: 'PageTwoRider' }];
          return HttpResponse.json({
            success: true,
            data: {
              users,
              pagination: { total: 2, limit: 1, offset: page - 1, hasMore: page === 1 },
            },
          });
        }
        const users = q.toLowerCase().startsWith('st')
          ? [{ id: 'u-1', username: 'StarRider' }]
          : [];
        return HttpResponse.json({
          success: true,
          data: {
            users,
            pagination: { total: users.length, limit: 10, offset: 0, hasMore: false },
          },
        });
      }),
      http.get(`${base}/api/v1/users/public/:username`, ({ params }) => {
        if (String(params.username).toLowerCase() === 'starrider') {
          return HttpResponse.json({
            success: true,
            data: {
              player: {
                username: 'StarRider',
                stableName: 'Starlight Meadows',
                bio: 'Dressage breeder',
                level: 9,
                joinedAt: '2026-01-01T00:00:00.000Z',
                horseCount: 65,
                horses: [
                  {
                    id: 42,
                    name: 'Silver Comet',
                    breed: 'Thoroughbred',
                    age: 5,
                    sex: 'Mare',
                    color: 'Steel Grey',
                    imageUrl: null,
                  },
                ],
              },
            },
          });
        }
        return HttpResponse.json({ success: false, message: 'Player not found' }, { status: 404 });
      })
    );
  });

  it('searches players by username prefix and opens their public profile with horse links', async () => {
    const user = userEvent.setup();
    renderPlayerRoutes('/players');

    expect(screen.getByText(/search the equoria community/i)).toBeInTheDocument();

    await user.type(screen.getByTestId('player-search-input'), 'St');
    const resultLink = await screen.findByTestId('player-result-StarRider');
    expect(resultLink).toHaveAttribute('href', '/players/StarRider');

    await user.click(resultLink);

    expect(await screen.findByTestId('public-player-profile-page')).toBeInTheDocument();
    expect(screen.getByText('Starlight Meadows')).toBeInTheDocument();
    expect(screen.getByText('Dressage breeder')).toBeInTheDocument();
    expect(screen.getByTestId('public-player-horses-truncated')).toHaveTextContent(
      'Showing the latest 1 of 65 horses.'
    );

    const horseLink = screen.getByRole('link', { name: /silver comet/i });
    expect(horseLink).toHaveAttribute('href', '/horses/42');
  });

  it('writes each horse number in record lettering (Equoria-vmr27)', async () => {
    renderPlayerRoutes('/players/StarRider');
    await screen.findByTestId('public-player-horses');
    expect(screen.getByText('#42')).toHaveClass('type-record');
  });

  it('shows the whole of each horse kept there (Equoria-3tg70)', async () => {
    renderPlayerRoutes('/players/StarRider');
    const horses = await screen.findByTestId('public-player-horses');
    const picture = horses.querySelector('img') as HTMLImageElement;
    expect(picture.closest('.horse-picture')).not.toBeNull();
    expect(picture).not.toHaveClass('object-cover');
  });

  it('paginates player search results when more matching players exist', async () => {
    const user = userEvent.setup();
    renderPlayerRoutes('/players');

    await user.type(screen.getByTestId('player-search-input'), 'Pa');
    expect(await screen.findByTestId('player-result-PageOneRider')).toBeInTheDocument();
    expect(screen.getByTestId('player-search-count')).toHaveTextContent(
      'Showing 1–1 of 2 matching players'
    );

    await user.click(screen.getByRole('button', { name: /next page/i }));
    expect(await screen.findByTestId('player-result-PageTwoRider')).toBeInTheDocument();
  });

  it('shows empty state when no usernames match', async () => {
    const user = userEvent.setup();
    renderPlayerRoutes('/players');

    await user.type(screen.getByTestId('player-search-input'), 'zz');
    expect(await screen.findByText(/no players found/i)).toBeInTheDocument();
  });

  it('shows not-found state on an unknown public profile URL', async () => {
    renderPlayerRoutes('/players/GhostRider');
    await waitFor(() => expect(screen.getByText(/player not found/i)).toBeInTheDocument());
  });
});

describe('PublicPlayerProfilePage: a bio is words, never markup (Equoria-usyx5)', () => {
  it('shows not-found state for a name that cannot be decoded (Equoria-nq5x9)', async () => {
    // The mock server's `:username` pattern does not match an encoded percent sign, so this
    // answers the exact address the page must send, as the server answers an unknown name.
    server.use(
      http.get(/\/api\/v1\/users\/public\/50%25$/, () =>
        HttpResponse.json({ success: false, message: 'Player not found' }, { status: 404 })
      )
    );
    renderPlayerRoutes('/players/50%');
    expect(await screen.findByText('No equestrian named "50%" was found.')).toBeInTheDocument();
  });

  it('shows a bio that looks like code as the text it is', async () => {
    const bio = `<img src=x onerror=alert(1)> <script>alert(2)</script> Stacey's & "friends"`;
    server.use(
      http.get(`${base}/api/v1/users/public/:username`, () =>
        HttpResponse.json({
          success: true,
          data: {
            player: {
              username: 'StarRider',
              stableName: null,
              bio,
              level: 1,
              joinedAt: '2026-01-01T00:00:00.000Z',
              horseCount: 0,
              horses: [],
            },
          },
        })
      )
    );
    renderPlayerRoutes('/players/StarRider');

    const shown = await screen.findByText(bio);
    expect(shown.querySelector('img, script')).toBeNull();
    expect(shown.childNodes).toHaveLength(1);
  });
});

describe('PublicPlayerProfilePage under its path line (Equoria-nq5x9)', () => {
  it('draws the page and the path line for a name that cannot be decoded', async () => {
    server.use(
      http.get(/\/api\/v1\/users\/public\/50%25$/, () =>
        HttpResponse.json({ success: false, message: 'Player not found' }, { status: 404 })
      )
    );
    renderPlayerRoutes('/players/50%', { withPathLine: true });
    expect(await screen.findByText('No equestrian named "50%" was found.')).toBeInTheDocument();
    const pathLine = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(pathLine).getByText('50%')).toBeInTheDocument();
  });
});
