/**
 * Equoria-zo8qx: delete a custom barn and take a horse out of one, from the Stable barn rail.
 * Real page and hooks; only the network is stubbed with MSW.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

type Barn = {
  id: number;
  name: string;
  isActive: boolean;
  horses: Array<{ id: number; name: string }>;
};
let barns: Barn[];
const calls: string[] = [];

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <StableView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Stable custom barn rail: delete barn and take a horse out', () => {
  beforeEach(() => {
    localStorage.clear();
    calls.length = 0;
    barns = [
      {
        id: 20,
        name: 'Sales Prospects',
        isActive: false,
        horses: [{ id: 1, name: 'Storm Runner' }],
      },
      { id: 21, name: 'Show String', isActive: true, horses: [{ id: 2, name: 'Midnight Dream' }] },
    ];
    server.use(
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({ success: true, data: { slots: 3, horses: [], barns } })
      ),
      http.delete(`${base}/api/v1/custom-barns/horses/:horseId`, ({ params }) => {
        calls.push(`unassign:${String(params.horseId)}`);
        barns = barns.map((barn) => ({
          ...barn,
          horses: barn.horses.filter((horse) => horse.id !== Number(params.horseId)),
        }));
        return HttpResponse.json({
          success: true,
          data: { id: Number(params.horseId), customBarnId: null },
        });
      }),
      http.delete(`${base}/api/v1/custom-barns/:barnId`, ({ params }) => {
        calls.push(`delete:${String(params.barnId)}`);
        barns = barns.filter((barn) => barn.id !== Number(params.barnId));
        return HttpResponse.json({ success: true, data: { deleted: true } });
      })
    );
  });

  it('takes a horse out of its barn with one click', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Sales Prospects/i }));
    await user.click(
      await screen.findByRole('button', { name: 'Take Storm Runner out of Sales Prospects' })
    );
    await waitFor(() => expect(calls).toEqual(['unassign:1']));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Take Storm Runner out of Sales Prospects' })
      ).not.toBeInTheDocument()
    );
  });

  it('deletes the selected barn with one click and drops it from the rail', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Show String/i }));
    await user.click(screen.getByRole('button', { name: 'Delete barn Show String' }));
    await waitFor(() => expect(calls).toEqual(['delete:21']));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Show String/i })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: /^Sales Prospects/i })).toBeInTheDocument();
  });

  it('shows the server message plainly when a delete fails', async () => {
    server.use(
      http.delete(`${base}/api/v1/custom-barns/:barnId`, () =>
        HttpResponse.json(
          { success: false, message: 'That barn could not be deleted right now.' },
          { status: 409 }
        )
      )
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Show String/i }));
    await user.click(screen.getByRole('button', { name: 'Delete barn Show String' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Show String/i })).toBeInTheDocument();
  });
});
