/**
 * PrestigeSection (Equoria-2eylq; owner rulings Q-DESK-850 A, Q-DESK-852 C).
 *
 * The horse page's Prestige: the overall total, the total per competition type
 * and the plain list of shows that earned it (newest first, as the server
 * sends them). Plain-English type names, no rank, no breeder or earlier-owner
 * history. Real component + React Query; the network boundary is MSW on the real
 * route shape: GET /api/v1/horses/:horseId/prestige.
 */

import { render, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, it, expect } from 'vitest';
import { server } from '@/test/msw/server';
import PrestigeSection from '../PrestigeSection';

const ROUTE = '*/api/v1/horses/:horseId/prestige';

function renderSection(horseId = 42) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PrestigeSection horseId={horseId} />
    </QueryClientProvider>
  );
}

const RECORD = {
  success: true,
  horseId: 42,
  total: 27,
  byType: [
    { showType: 'conformation', discipline: 'conformation', prestige: 11 },
    { showType: 'ridden', discipline: 'Dressage', prestige: 16 },
  ],
  shows: [
    {
      showId: 7,
      showName: 'Lantern Cup',
      showType: 'ridden',
      discipline: 'Dressage',
      placement: 2,
      prestigeAwarded: 6,
      settledAt: '2026-12-22T12:00:00.000Z',
    },
    {
      showId: 6,
      showName: 'Harvest Halter Show',
      showType: 'conformation',
      discipline: 'conformation',
      placement: 1,
      prestigeAwarded: 11,
      settledAt: '2026-12-21T12:00:00.000Z',
    },
    {
      showId: 5,
      showName: 'Moonlit Dressage Classic',
      showType: 'ridden',
      discipline: 'Dressage',
      placement: 1,
      prestigeAwarded: 10,
      settledAt: '2026-12-20T12:00:00.000Z',
    },
  ],
};

describe('PrestigeSection', () => {
  it('shows the overall total, the total per competition type and the earning shows in order', async () => {
    server.use(http.get(ROUTE, () => HttpResponse.json(RECORD)));
    renderSection();

    expect(await screen.findByText('27')).toBeInTheDocument();
    expect(screen.getByText(/Prestige earned in all/)).toBeInTheDocument();

    const types = screen.getByRole('list', { name: 'Prestige by competition type' });
    const typeRows = within(types).getAllByRole('listitem');
    expect(typeRows.map((li) => li.textContent)).toEqual(['Conformation 11', 'Dressage 16']);

    const roll = screen.getByRole('list', { name: 'Shows that earned Prestige' });
    const shows = within(roll).getAllByRole('listitem');
    expect(shows).toHaveLength(3);
    expect(shows[0]).toHaveTextContent('Lantern Cup');
    expect(shows[0]).toHaveTextContent('Dressage, 2nd');
    expect(shows[0]).toHaveTextContent('+6');
    expect(shows[1]).toHaveTextContent('Harvest Halter Show');
    expect(shows[1]).toHaveTextContent('Conformation, 1st');
    expect(shows[1]).toHaveTextContent('+11');
    expect(shows[2]).toHaveTextContent('Moonlit Dressage Classic');
    expect(shows[2]).toHaveTextContent('+10');
  });

  it('shows no rank and no code names or ownership history', async () => {
    server.use(http.get(ROUTE, () => HttpResponse.json(RECORD)));
    const { container } = renderSection();
    await screen.findByText('27');
    expect(container.textContent).not.toMatch(/rank|breeder|previous owner|ridden|showType/i);
  });

  it('an empty record says no Prestige has been earned, with no lists', async () => {
    server.use(
      http.get(ROUTE, () =>
        HttpResponse.json({ success: true, horseId: 42, total: 0, byType: [], shows: [] })
      )
    );
    renderSection();
    expect(await screen.findByText(/No Prestige earned yet/)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText(/earned in all/)).not.toBeInTheDocument();
  });

  it('a failed read says so and offers to try again', async () => {
    server.use(
      http.get(ROUTE, () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 }))
    );
    renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/);
    server.use(http.get(ROUTE, () => HttpResponse.json(RECORD)));
    screen.getByRole('button', { name: 'Try again' }).click();
    await waitFor(() => expect(screen.getByText('27')).toBeInTheDocument());
  });
});
