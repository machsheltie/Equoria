/**
 * The list view gives back the place it was left at (Equoria-7ho8q.6.8): how far
 * down and across, after Back from a horse and after a look at the grid. The page's
 * memory (useRosterView), the router and the list are the real ones.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
import { horseMatchesRosterSearch } from '@/lib/rosterOrder';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import { RosterLedger } from '../RosterLedger';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horses = Array.from({ length: 250 }, (_, index) => ({
  id: index + 1,
  name: `Horse ${String(index + 1).padStart(3, '0')}`,
  ageYears: 7,
  sex: 'Mare',
})) as HorseListItemDto[];
const statesOf = () => ({ care: 'Well', training: 'Ready', breeding: 'Breedable' });
const ranksOf = () => ({ care: 1, training: 0, breeding: 0 });

/** The server's last answer, kept while a horse is open, and a newer one coming in. */
let answer: HorseListItemDto[];
let giveAnswer: (next: HorseListItemDto[]) => void;
let client: QueryClient;

function Stable() {
  const [all, setAll] = React.useState(answer);
  giveAnswer = (next) => {
    answer = next;
    setAll(next);
  };
  const view = useRosterView(all);
  const { search } = view;
  const found = React.useMemo(
    () => all.filter((horse) => horseMatchesRosterSearch(horse, search)),
    [all, search]
  );
  if (view.isLoading) return <p>Loading</p>;
  return (
    <>
      <button onClick={() => view.setMode(view.mode === 'ledger' ? 'portrait' : 'ledger')}>
        Grid or list
      </button>
      <button onClick={() => view.setBarn('mares')}>Mares</button>
      <button
        onClick={() =>
          view.setChoices({
            filters: { ...view.filters, health: 'needsCare' },
            search,
            order: view.portraitOrder,
          })
        }
      >
        Needs Care
      </button>
      <input
        aria-label="Search"
        value={search}
        onChange={({ target }) => view.setSearch(target.value)}
      />
      {view.mode === 'ledger' && (
        <RosterLedger
          horses={found}
          statesOf={statesOf}
          ranksOf={ranksOf}
          order={view.ledgerOrder}
          onOrderChange={view.setLedgerOrder}
          place={view.listPlace}
        />
      )}
    </>
  );
}

function HorsePage() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}

const list = () => screen.findByRole('region', { name: 'Horse ledger' });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

async function scrollTo(top: number, left: number) {
  const box = await list();
  box.scrollTop = top;
  box.scrollLeft = left;
  fireEvent.scroll(box);
}
async function place() {
  const box = await list();
  return [box.scrollTop, box.scrollLeft];
}

/** jsdom has no layout, so "the end came near" is sent by hand. */
let reachEnd: () => void;

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        reachEnd = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    }
  );
  answer = horses;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['profile'], { user: { id: '1' } });
  localStorage.clear();
  sessionStorage.clear();
  claimRosterPlace('1');
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/stable?mode=ledger']}>
        <Routes>
          <Route path="/stable" element={<Stable />} />
          <Route path="/horses/:id" element={<HorsePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('the list keeps its place', () => {
  it('after Back from a horse', async () => {
    await scrollTo(900, 120);
    await userEvent.click(screen.getByRole('link', { name: 'Horse 030' }));
    await press('Back');
    expect(await place()).toEqual([900, 120]);
  });

  it('with the rows drawn that it was scrolled down to', async () => {
    await list();
    act(() => reachEnd());
    await scrollTo(6000, 0);
    await userEvent.click(screen.getByRole('link', { name: 'Horse 180' }));
    await press('Back');
    expect(await place()).toEqual([6000, 0]);
    expect(screen.getByRole('link', { name: 'Horse 180' })).toBeInTheDocument();
  });

  it('after a look at the grid, at the place it was left last', async () => {
    await scrollTo(900, 0);
    await press('Grid or list');
    await press('Grid or list');
    expect(await place()).toEqual([900, 0]);
    await scrollTo(40, 0);
    await press('Grid or list');
    await press('Grid or list');
    expect(await place()).toEqual([40, 0]);
  });

  it('but starts at the top in another order or another tab', async () => {
    // The columns stay where they are: the heading just pressed would run away.
    await scrollTo(900, 60);
    await press('Horse');
    expect(await place()).toEqual([0, 60]);

    await scrollTo(900, 0);
    await press('Grid or list');
    await press('Mares');
    await press('Grid or list');
    expect(await place()).toEqual([0, 0]);
  });

  it('while horses leave it or join it', async () => {
    await scrollTo(900, 120);
    act(() => giveAnswer(horses.filter(({ id }) => id !== 30)));
    expect(screen.queryByRole('link', { name: 'Horse 030' })).toBeNull();
    expect(await place()).toEqual([900, 120]);
    act(() => giveAnswer([...horses, { ...horses[0], id: 251, name: 'Horse 000' }]));
    expect(screen.getByRole('link', { name: 'Horse 000' })).toBeInTheDocument();
    expect(await place()).toEqual([900, 120]);
  });

  it('when the horse just cared for leaves Needs Care after Back, rows and all', async () => {
    await list();
    await press('Needs Care');
    act(() => reachEnd());
    await scrollTo(6000, 0);
    await userEvent.click(screen.getByRole('link', { name: 'Horse 180' }));
    await press('Back');
    act(() => giveAnswer(horses.filter(({ id }) => id !== 180)));
    expect(screen.queryByRole('link', { name: 'Horse 180' })).toBeNull();
    expect(await place()).toEqual([6000, 0]);
    expect(screen.getByRole('link', { name: 'Horse 181' })).toBeInTheDocument();
  });

  it('but starts at the top for a new filter, search or tab, even with the same horses', async () => {
    await scrollTo(900, 0);
    await press('Needs Care');
    expect(await place()).toEqual([0, 0]);
    await scrollTo(900, 0);
    await userEvent.type(screen.getByLabelText('Search'), 'Horse');
    expect(await place()).toEqual([0, 0]);
    await scrollTo(900, 0);
    await press('Mares');
    expect(await place()).toEqual([0, 0]);
  });

  it('but starts at the top after a search made in the grid', async () => {
    await scrollTo(900, 0);
    await press('Grid or list');
    await userEvent.type(screen.getByLabelText('Search'), 'Horse 1');
    await press('Grid or list');
    expect(await place()).toEqual([0, 0]);
  });
});

describe('the next player starts at the top', () => {
  // As the profile read does it (useAuth).
  const signInAnother = () =>
    act(async () => {
      claimRosterPlace('2');
      client.setQueryData(['profile'], { user: { id: '2' } });
    });

  const saved = () => sessionStorage.getItem('equoria:rosterPlace') ?? '';

  it('with the list open', async () => {
    // Pressed, so that the list is what this computer shows without a link too.
    await press('Grid or list');
    await press('Grid or list');
    await scrollTo(900, 60);
    await signInAnother();
    await waitFor(async () => expect(await place()).toEqual([0, 0]));
  });

  it('when they come to it from the grid', async () => {
    await scrollTo(900, 60);
    await press('Grid or list');
    await signInAnother();
    // Their own plain roster, once it is drawn.
    await waitFor(() => expect(saved()).toContain('"search":""'));
    expect(saved()).not.toContain('900');
    await press('Grid or list');
    expect(await place()).toEqual([0, 0]);
  });
});
