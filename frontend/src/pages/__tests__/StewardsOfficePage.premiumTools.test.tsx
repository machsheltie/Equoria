/**
 * The Steward's Office mounts the Premium Token gifts for the Owner only (Equoria-li9s4.2, owner
 * ruling Q-DESK-1044). The real gate, page and hooks; MSW stubs the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider, Routes, Route } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StewardGate from '@/components/staff/StewardGate';
import StewardsOfficePage from '../StewardsOfficePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STAFF = `${base}/api/v1/staff`;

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

describe("The Steward's Office Premium Tokens", () => {
  it('gives the Owner the area, after Clubs', async () => {
    renderOffice('owner', ['clubs.create', 'premium.tokens']);
    expect(await screen.findByRole('heading', { name: 'Premium Tokens' })).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(headings.indexOf('Premium Tokens')).toBe(headings.indexOf('Clubs') + 1);
    expect(headings).toContain('Clubs');
  });

  it('gives the Owner the Premium area directly above it (Equoria-hoawb.3)', async () => {
    server.use(
      http.get(`${base}/api/v1/admin/premium-memberships`, () =>
        HttpResponse.json({ success: true, data: { levels: [], members: [] } })
      )
    );
    renderOffice('owner', ['clubs.create', 'premium.tokens', 'premium.membership']);
    expect(await screen.findByRole('heading', { name: 'Premium' })).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(headings.slice(headings.indexOf('Clubs'))).toEqual([
      'Clubs',
      'Premium',
      'Premium Tokens',
    ]);
  });

  it('gives an admin no such area', async () => {
    renderOffice('admin', ['words.manage']);
    expect(await screen.findByRole('heading', { name: 'Forum words' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Premium Tokens' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Premium' })).toBeNull();
  });
});
