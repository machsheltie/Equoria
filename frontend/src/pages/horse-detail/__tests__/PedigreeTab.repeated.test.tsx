/**
 * The Pedigree tab marks an ancestor who appears more than once in the five
 * generations (Equoria-ia0e7, owner ruling Q-DESK-860 A, 2026-12-17):
 * inbreeding is told only before breeding, through the pedigree book. Plain
 * words only: no stat numbers, no percentages, no odds.
 *
 * "The same horse" is the same horse id, the rule the inbreeding penalty
 * uses; the ancestors behind a second appearance are that same horse's own
 * line and are not marked again (Q-DESK-819 A).
 *
 * Real PedigreeTab and hooks; the pedigree and offspring routes are answered
 * by MSW at the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import PedigreeTab from '../PedigreeTab';
import type { Horse } from '../HorseDetailPageTypes';
import type { HorsePedigreeEntry } from '@/lib/api/horses';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horse = { id: 41, name: 'Starlit Meadow' } as unknown as Horse;

let nextId = 2000;

function entry(name: string, extra: Partial<HorsePedigreeEntry> = {}): HorsePedigreeEntry {
  nextId += 1;
  return {
    id: nextId,
    name,
    sex: 'Stallion',
    breed: 'Thoroughbred',
    colorName: 'Bay',
    shade: null,
    dateOfBirth: '2012-04-01T00:00:00.000Z',
    imageUrl: null,
    title: null,
    hallOfFame: false,
    sire: null,
    dam: null,
    ...extra,
  };
}

function serve(pedigree: HorsePedigreeEntry) {
  server.use(
    http.get(`${base}/api/v1/horses/41/pedigree`, () =>
      HttpResponse.json({ success: true, data: pedigree })
    ),
    http.get(`${base}/api/v1/horses/41/offspring`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
}

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/horses/41']}>
        <Routes>
          <Route path="/horses/41" element={<PedigreeTab horse={horse} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const MARK = /^Appears more than once in this pedigree$/i;

/** Old Lantern (with his own sire) is both the sire's sire and the dam's sire. */
function lineBredPedigree(): HorsePedigreeEntry {
  const lanternSire = entry('Lantern Sire');
  const lantern = entry('Old Lantern', { sire: lanternSire });
  const sire = entry('Midnight Ledger', {
    sire: lantern,
    dam: entry('Ledger Dam', { sex: 'Mare' }),
  });
  const dam = entry('Moonlit Hollow', { sex: 'Mare', sire: lantern, dam: entry('Hollow Dam') });
  return entry('Starlit Meadow', { id: 41, sex: 'Mare', sire, dam });
}

describe('PedigreeTab — ancestors who appear more than once (Equoria-ia0e7)', () => {
  it('marks every appearance of a horse that fills two places, in plain words', async () => {
    serve(lineBredPedigree());
    renderTab();
    const spread = within(await screen.findByTestId('studbook-spread'));

    const lanterns = spread.getAllByRole('link', { name: /Old Lantern/ });
    expect(lanterns).toHaveLength(2);
    for (const link of lanterns) {
      const place = link.closest('.studbook-place') as HTMLElement;
      expect(within(place).getByText(MARK)).toBeInTheDocument();
    }
    expect(spread.getAllByText(MARK)).toHaveLength(2);
    expect(spread.getByText(/Old Lantern appears more than once/i)).toBeInTheDocument();
  });

  it('does not mark the horse behind a repeated ancestor again, nor single appearances', async () => {
    serve(lineBredPedigree());
    renderTab();
    const spread = within(await screen.findByTestId('studbook-spread'));

    // Lantern Sire sits behind both Old Lanterns but is one horse's line.
    const behind = spread.getAllByRole('link', { name: /Lantern Sire/ });
    for (const link of behind) {
      const place = link.closest('.studbook-place') as HTMLElement;
      expect(within(place).queryByText(MARK)).not.toBeInTheDocument();
    }
    const ledger = spread.getByRole('link', { name: /Midnight Ledger/ });
    expect(
      within(ledger.closest('.studbook-place') as HTMLElement).queryByText(MARK)
    ).not.toBeInTheDocument();
  });

  it('shows no stat numbers, percentages or odds with the mark', async () => {
    serve(lineBredPedigree());
    renderTab();
    const book = await screen.findByTestId('studbook-spread');
    const marked = Array.from(book.querySelectorAll('.studbook-place__repeat, .studbook__repeats'));
    expect(marked.length).toBeGreaterThan(0);
    for (const el of marked) {
      expect(el.textContent ?? '').not.toMatch(/%|percent|penalt|odds|stat|fragile|\d/i);
    }
  });

  it('marks nothing and adds no note when no horse repeats', async () => {
    const sire = entry('Midnight Ledger', { sire: entry('A'), dam: entry('B', { sex: 'Mare' }) });
    const dam = entry('Moonlit Hollow', { sex: 'Mare', sire: entry('C'), dam: entry('D') });
    serve(entry('Starlit Meadow', { id: 41, sex: 'Mare', sire, dam }));
    renderTab();
    const spread = within(await screen.findByTestId('studbook-spread'));
    expect(spread.queryByText(MARK)).not.toBeInTheDocument();
    expect(screen.queryByText(/more than once/i)).not.toBeInTheDocument();
  });
});
