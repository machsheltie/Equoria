/**
 * Entering a show refreshes the stable-home read, whose entered shows fill the
 * stable page's Almanac (Equoria-7ho8q.6.2). One case for each way a player
 * enters: the Competition Arena, a Parade, and a Conformation Show. Real
 * components and hooks with a live useStableHome beside them; only the network
 * is stubbed (MSW). A player has no way to take an entry back.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import CompetitionBrowserPage from '@/pages/CompetitionBrowserPage';
import ParadeEntryDialog from '@/components/competition/ParadeEntryDialog';
import { useEnterConformationShow } from '../useConformationShow';
import { useStableHome } from '../useStableHome';

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();

/** Answers the stable-home read and counts how often it was asked. */
function countStableHomeReads(): () => number {
  let reads = 0;
  server.use(
    http.get('*/api/v1/stable-home', () => {
      reads += 1;
      return ok({ openings: [], breedableMareIds: [], enteredShows: [] });
    })
  );
  return () => reads;
}

function StableHomeReader() {
  const { data } = useStableHome();
  return <div data-testid="stable-home">{data ? 'read' : 'reading'}</div>;
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderWithReader(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={newClient()}>
      <MockAuthProvider>
        <MemoryRouter>
          <StableHomeReader />
          {ui}
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const stableHomeRead = () =>
  waitFor(() => expect(screen.getByTestId('stable-home')).toHaveTextContent(/^read$/));

describe('entering a show reads stable-home again (Equoria-7ho8q.6.2)', () => {
  it('from the Competition Arena', async () => {
    const reads = countStableHomeReads();
    server.use(
      http.get('*/api/v1/competition', () =>
        ok([
          {
            id: 1,
            name: 'Silverbrook Dressage Cup',
            discipline: 'Dressage',
            showType: 'ridden',
            runDate: closes,
            closeDate: closes,
            prizePool: 100,
            entryFee: 0,
            status: 'open',
          },
        ])
      ),
      http.get('*/api/v1/competition/show/1/entry-options', () =>
        ok({
          show: { id: 1 },
          horses: [1, 2].map((horseId) => ({ horseId, eligible: true, reason: null })),
        })
      ),
      http.post('*/api/v1/competition/enter', () =>
        ok({ entryId: 1, horseId: 1, showId: 1, entryFee: 0 })
      )
    );
    const user = userEvent.setup();
    renderWithReader(<CompetitionBrowserPage />);
    await stableHomeRead();
    expect(reads()).toBe(1);

    const panel = await screen.findByTestId('ridden-tab-panel');
    await user.click(await within(panel).findByText('Silverbrook Dressage Cup'));
    const enter = await screen.findByTestId('enter-competition-button');
    await waitFor(() => expect(enter).toBeEnabled());
    await user.click(enter);

    await waitFor(() => expect(reads()).toBe(2));
  });

  it('from a Parade', async () => {
    const reads = countStableHomeReads();
    server.use(
      http.get('*/api/v1/competition/show/31/entry-options', () =>
        ok({
          show: { id: 31, name: 'Lantern Night Parade', entryFee: 0, entryOpen: true },
          horses: [
            {
              horseId: 7,
              name: 'Starlight',
              alreadyEntered: false,
              eligible: true,
              reason: null,
              rider: null,
              groom: null,
              decorations: [],
              glitterSprayOnRunNight: false,
            },
          ],
        })
      ),
      http.get('*/api/v1/inventory', () => ok({ items: [], total: 0 })),
      http.post('*/api/v1/competition/enter', () =>
        ok({ entryId: 1, horseId: 7, showId: 31, entryFee: 0 })
      )
    );
    const user = userEvent.setup();
    renderWithReader(<ParadeEntryDialog showId={31} onClose={() => {}} />);
    await stableHomeRead();
    expect(reads()).toBe(1);

    const enter = await screen.findByTestId('parade-enter');
    await waitFor(() => expect(enter).toBeEnabled());
    await user.click(enter);

    await waitFor(() => expect(reads()).toBe(2));
  });

  it('from a Conformation Show', async () => {
    const reads = countStableHomeReads();
    server.use(
      http.post('*/api/v1/competition/conformation/enter', () =>
        ok({ entryId: 1, horseId: 5, showId: 9 })
      )
    );
    const queryClient = newClient();
    const { result } = renderHook(
      () => ({ stableHome: useStableHome(), enter: useEnterConformationShow() }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      }
    );
    await waitFor(() => expect(result.current.stableHome.isSuccess).toBe(true));
    expect(reads()).toBe(1);

    await act(async () => {
      await result.current.enter.mutateAsync({ horseId: 5, groomId: 3, showId: 9 });
    });

    await waitFor(() => expect(reads()).toBe(2));
  });
});
