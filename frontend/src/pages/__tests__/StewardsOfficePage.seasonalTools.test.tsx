/**
 * The Steward's Office mounts the seasonal scheduling tools only for the account holding
 * seasonal.schedule (Equoria-m1wpx, slice 8; only the Head Admin schedules seasonal
 * content). Nobody else sees the area, and the page never asks the server for it.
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
const ADMIN = `${base}/api/v1/admin/weekly-tasks`;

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

describe("The Steward's Office seasonal tools", () => {
  let reads: number;

  beforeEach(() => {
    reads = 0;
    server.use(
      http.get(`${ADMIN}/options`, () => {
        reads += 1;
        return HttpResponse.json({ success: true, data: { taskKinds: [], pieces: [] } });
      }),
      http.get(`${ADMIN}/themes/:monthKey`, () => {
        reads += 1;
        return HttpResponse.json({ success: false, data: { code: 'noTheme' } }, { status: 404 });
      })
    );
  });

  it.each([
    ['an admin', 'admin', ['report.review', 'words.manage']],
    ['a moderator', 'moderator', ['report.review']],
  ])(
    'never shows %s the Seasonal themes area, nor asks for it',
    async (_who, role, capabilities) => {
      renderOffice(role, capabilities);
      expect(
        await screen.findByRole('heading', { name: "The Steward's Office", level: 1 })
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Seasonal themes' })).toBeNull();
      expect(reads).toBe(0);
    }
  );

  it('gives the Head Admin the Seasonal themes area', async () => {
    renderOffice('owner', ['seasonal.schedule']);
    expect(await screen.findByRole('heading', { name: 'Seasonal themes' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /no theme yet/ })).toBeInTheDocument();
  });
});
