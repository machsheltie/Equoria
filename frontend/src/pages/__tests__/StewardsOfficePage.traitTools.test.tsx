/**
 * The Steward's Office mounts the trait tools for the Owner alone
 * (Equoria-p7g0n, owner ruling Q-DESK-509 A, 2026-12-07): the trait list with
 * rarities, the trait-reveal totals and "run tonight's trait pass now" appear
 * only for the account holding traits.hidden.view. An admin or a moderator
 * never sees the area, and the page never asks for the trait tools for them.
 *
 * The real gate, page and hooks; MSW stubs the HTTP boundary.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider, Routes, Route } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StewardGate from '@/components/staff/StewardGate';
import StewardsOfficePage from '../StewardsOfficePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STAFF = `${base}/api/v1/staff`;
const ADMIN = `${base}/api/v1/admin`;

const roster = [
  { name: 'heart', label: 'Heart', type: 'positive', rarity: 'legendary', description: null },
];
const totals = { total: 0, byTraitName: {}, byCategory: { positive: 0, negative: 0, unknown: 0 } };

function renderOffice(role: string, capabilities: string[]) {
  server.use(
    http.get(`${STAFF}/me`, () => HttpResponse.json({ role, capabilities, trusted: true }))
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ id: 'staff-1', username: 'Steward' } as never}>
        <MemoryRouter initialEntries={['/steward']}>
          <Routes>
            <Route
              path="/steward"
              element={
                <StewardGate>
                  <StewardsOfficePage />
                </StewardGate>
              }
            />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe("The Steward's Office trait tools", () => {
  let traitReads: number;

  beforeEach(() => {
    traitReads = 0;
    server.use(
      http.get(`${ADMIN}/traits/definitions`, () => {
        traitReads += 1;
        return HttpResponse.json({ success: true, data: roster });
      }),
      http.get(`${ADMIN}/traits/analytics`, () => {
        traitReads += 1;
        return HttpResponse.json({ success: true, data: totals });
      })
    );
  });

  it.each([
    ['an admin', 'admin', ['report.review', 'words.manage']],
    ['a moderator', 'moderator', ['report.review']],
  ])('never shows %s the Traits area, nor asks for it', async (_who, role, capabilities) => {
    renderOffice(role, capabilities);
    expect(
      await screen.findByRole('heading', { name: "The Steward's Office", level: 1 })
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Traits' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Run tonight’s trait pass now' })).toBeNull();
    expect(traitReads).toBe(0);
  });

  it('gives the Owner the trait list and the trait pass', async () => {
    renderOffice('owner', ['traits.hidden.view']);
    expect(await screen.findByRole('heading', { name: 'Traits' })).toBeInTheDocument();
    expect(await screen.findByRole('rowheader', { name: 'Heart' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Legendary' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Run tonight’s trait pass now' })
    ).toBeInTheDocument();
  });
});
