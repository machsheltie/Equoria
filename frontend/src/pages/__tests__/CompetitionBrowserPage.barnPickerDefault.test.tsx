/**
 * Equoria-zo8qx: the entry form's default horse settles once the barn request returns,
 * and falls back to the whole list when that request fails. Real page and hooks; MSW only.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();

function renderPage() {
  server.use(
    // Equoria-eb13w: the entry window asks which horses may enter; here all may.
    http.get(`${base}/api/v1/competition/show/1/entry-options`, () =>
      HttpResponse.json({
        success: true,
        data: {
          show: { id: 1 },
          horses: [1, 2].map((horseId) => ({ horseId, eligible: true, reason: null })),
        },
      })
    ),
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({
        success: true,
        data: [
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
        ],
      })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/competitions']}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

async function openShow() {
  const user = userEvent.setup();
  const panel = await screen.findByTestId('ridden-tab-panel');
  await user.click(await within(panel).findByText('Silverbrook Dressage Cup'));
  return (await screen.findByTestId('competition-entry-horse-select')) as HTMLSelectElement;
}

describe('CompetitionBrowserPage entry picker default with custom barns (Equoria-zo8qx)', () => {
  it('fills the default horse once a slow barn request returns', async () => {
    server.use(
      http.get(`${base}/api/v1/custom-barns`, async () => {
        await delay(300);
        return HttpResponse.json({
          success: true,
          data: {
            slots: 2,
            horses: [],
            barns: [
              {
                id: 5,
                name: 'Show String',
                isActive: true,
                horses: [{ id: 2, name: 'Midnight Dream' }],
              },
            ],
          },
        });
      })
    );
    renderPage();
    const select = await openShow();
    await waitFor(() => expect(select.value).toBe('2'));
  });

  it('falls back to the first horse when the barn request fails', async () => {
    server.use(
      http.get(`${base}/api/v1/custom-barns`, async () => {
        await delay(200);
        return HttpResponse.json({ success: false, message: 'Barns unavailable' }, { status: 500 });
      })
    );
    renderPage();
    const select = await openShow();
    await waitFor(() => expect(select.value).toBe('1'));
  });
});
