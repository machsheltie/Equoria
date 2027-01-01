/**
 * Back to the Progeny tab keeps the foals already opened and the player's place
 * (Equoria-0n0c5).
 *
 * Real list, hooks, tab-in-the-link and router history; the server is answered by MSW at the
 * HTTP boundary.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router';
import HorseOffspringList from '../HorseOffspringList';
import type { Horse } from '../HorseDetailPageTypes';
import { useHorseTab } from '@/hooks/useHorseTab';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horse = { id: 41, name: 'Starlit Meadow' } as unknown as Horse;

const foals = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: 100 + from + i,
    name: `Foal ${from + i}`,
  }));

const page = (from: number, to: number, total: number, cursor: string | null) =>
  HttpResponse.json({
    success: true,
    data: foals(from, to),
    total,
    pageInfo: { hasMore: cursor !== null, nextCursor: cursor },
  });

/**
 * A family of `total` (25 or 49) foals. Returns the cursors asked for, and lets one of them
 * be made to fail.
 */
function family(total: 25 | 49) {
  const later: string[] = [];
  const control = { failing: null as string | null, wait: 0 };
  server.use(
    http.get(`${base}/api/v1/horses/41/offspring`, () => page(1, 24, total, 'c1:two')),
    http.get(`${base}/api/v1/horses/41/visit/offspring`, async ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor')!;
      later.push(cursor);
      if (control.wait) await delay(control.wait);
      if (cursor === control.failing) {
        return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
      }
      if (cursor === 'c1:three') return page(49, 49, total, null);
      return total === 25 ? page(25, 25, total, null) : page(25, 48, total, 'c1:three');
    }),
    http.get(`${base}/api/v1/horses/41/progeny-honors`, () =>
      HttpResponse.json({ success: true, data: { foals: [] } })
    )
  );
  return { later, control };
}

/** The horse's page as far as the tab in the link, and somewhere else to go from it. */
function HorsePageStandIn() {
  const { id } = useParams();
  const [tab, setTab] = useHorseTab();
  const navigate = useNavigate();
  if (id !== '41') {
    return (
      <nav>
        <button type="button" onClick={() => navigate(-1)}>
          Back
        </button>
        <button type="button" onClick={() => navigate('/horses/41?tab=progeny')}>
          Visit the dam
        </button>
      </nav>
    );
  }
  return (
    <main>
      <button type="button">Elsewhere on the page</button>
      {tab === 'progeny' ? (
        <HorseOffspringList horse={horse} />
      ) : (
        <button type="button" onClick={() => setTab('progeny')}>
          Progeny
        </button>
      )}
    </main>
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/horses/41?tab=progeny']}>
        <Routes>
          <Route path="/horses/:id" element={<HorsePageStandIn />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

const link = (name: string) => screen.findByRole('link', { name });
const names = () => screen.getAllByRole('link').map((each) => each.textContent);
const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(screen.getByRole('button', { name }));

/** What was read is dropped after a while; where the player was is not. */
const dropReads = (client: QueryClient) =>
  client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] === 'horses' });

async function showMoreThenOpen(user: ReturnType<typeof userEvent.setup>, name: string) {
  await link('Foal 24');
  await press(user, 'Show more foals');
  await user.click(await link(name));
  await screen.findByRole('button', { name: 'Back' });
}

describe('Back to the Progeny tab', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    claimRosterPlace('1');
  });

  it('shows both pages again with the keyboard at the opened foal', async () => {
    family(25);
    const user = userEvent.setup();
    renderPage();
    await showMoreThenOpen(user, 'Foal 25');

    await press(user, 'Back');

    const opened = await link('Foal 25');
    await waitFor(() => expect(opened).toHaveFocus());
    expect(names()).toEqual(foals(1, 25).map((foal) => foal.name));
    expect(screen.getByRole('status')).toHaveTextContent('Showing 25 of 25 foals');
  });

  it('does so too once the foals have to be read again', async () => {
    const { later, control } = family(25);
    const user = userEvent.setup();
    const client = renderPage();
    await showMoreThenOpen(user, 'Foal 7');
    dropReads(client);
    control.wait = 40;

    await press(user, 'Back');

    const opened = await link('Foal 7');
    await waitFor(() => expect(opened).toHaveFocus());
    await link('Foal 25');
    expect(opened).toHaveFocus();
    expect(later).toEqual(['c1:two', 'c1:two']);
  });

  it('leaves the keyboard where the player put it while the foals were read again', async () => {
    const { control } = family(25);
    const user = userEvent.setup();
    const client = renderPage();
    await showMoreThenOpen(user, 'Foal 25');
    dropReads(client);
    control.wait = 60;

    await press(user, 'Back');
    await link('Foal 24');
    await press(user, 'Elsewhere on the page');

    await link('Foal 25');
    await delay(30);
    expect(screen.getByRole('button', { name: 'Elsewhere on the page' })).toHaveFocus();
  });

  it('starts at 24 on a new visit and reads no later page', async () => {
    const { later } = family(25);
    const user = userEvent.setup();
    const client = renderPage();
    await showMoreThenOpen(user, 'Foal 25');
    dropReads(client);

    await press(user, 'Visit the dam');

    await link('Foal 24');
    await delay(30);
    expect(names()).toHaveLength(24);
    expect(later).toEqual(['c1:two']);
    expect(document.body).toHaveFocus();
  });

  it('keeps nothing of one player for the next in the same browser', async () => {
    family(25);
    const user = userEvent.setup();
    renderPage();
    await showMoreThenOpen(user, 'Foal 25');
    claimRosterPlace('2');

    await press(user, 'Back');

    await link('Foal 24');
    await delay(30);
    expect(names()).toHaveLength(24);
    expect(document.body).toHaveFocus();
  });

  it('says so when a page in the middle does not load again, and shows no gap', async () => {
    const { control } = family(49);
    const user = userEvent.setup();
    const client = renderPage();
    await link('Foal 24');
    await press(user, 'Show more foals');
    await link('Foal 48');
    await press(user, 'Show more foals');
    await user.click(await link('Foal 49'));
    dropReads(client);
    control.failing = 'c1:two';

    await press(user, 'Back');

    expect(await screen.findByRole('alert')).toHaveTextContent("More foals didn't load.");
    expect(names()).toEqual(foals(1, 24).map((foal) => foal.name));

    control.failing = null;
    await press(user, 'Try Again');

    const next = await link('Foal 25');
    await waitFor(() => expect(next).toHaveFocus());
    await link('Foal 49');
    expect(names()).toEqual(foals(1, 49).map((foal) => foal.name));
  });
});
