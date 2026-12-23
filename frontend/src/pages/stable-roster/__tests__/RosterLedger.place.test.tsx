/**
 * The list view gives back the place it was left at (Equoria-7ho8q.6.8): how far
 * down and across, after Back from a horse and after a look at the grid. The page's
 * memory (useRosterView), the router and the list are the real ones.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { useRosterView } from '@/hooks/useRosterView';
import type { HorseListItemDto } from '@/lib/api-client';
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

function Stable() {
  const view = useRosterView(horses);
  if (view.isLoading) return <p>Loading</p>;
  return (
    <>
      <button onClick={() => view.setMode(view.mode === 'ledger' ? 'portrait' : 'ledger')}>
        Grid or list
      </button>
      <button onClick={() => view.setBarn('mares')}>Mares</button>
      {view.mode === 'ledger' && (
        <RosterLedger
          horses={horses}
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
  localStorage.clear();
  sessionStorage.clear();
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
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
    await scrollTo(900, 0);
    await press('Horse');
    expect(await place()).toEqual([0, 0]);

    await scrollTo(900, 0);
    await press('Grid or list');
    await press('Mares');
    await press('Grid or list');
    expect(await place()).toEqual([0, 0]);
  });
});
