/**
 * "About Trainers" says in words what a trainer's stars add (Equoria-p5mcw.3,
 * owner ruling Q-DESK-974 A). No odds, counts or talk of luck.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import TrainerList from '@/components/trainer/TrainerList';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import TrainersPage from '../TrainersPage';
import { MockAuthProvider } from '@/test/utils';

const gainLine =
  'Every session adds at least +5 to the training score in the discipline you train. Now and then, a trainer with two or more stars draws out one point more';
const needLine = 'A horse needs an assigned trainer before it can train';
const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function aboutLines(): string[] {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // The page asks for the player's own trainers; none are needed here.
  server.use(
    http.get(`${base}/api/v1/trainers/user/:userId`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <TrainersPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const panel = screen.getByRole('heading', { name: 'About Trainers' }).closest('aside');
  return Array.from(panel?.querySelectorAll('li') ?? [], (li) => li.textContent ?? '');
}

describe("About Trainers: what a trainer's stars add", () => {
  it('shows the gain line once, right after the line that a trainer is needed', () => {
    const lines = aboutLines();

    expect(lines.filter((line) => line === needLine)).toHaveLength(1);
    expect(lines.filter((line) => line === gainLine)).toHaveLength(1);
    expect(lines[lines.indexOf(needLine) + 1]).toBe(gainLine);
  });
});

describe("the hire notice: what a trainer's level does", () => {
  it('names the extra point beside the fee', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/marketplace`, () =>
        HttpResponse.json({
          success: true,
          data: {
            trainers: [],
            lastRefresh: '2026-10-01T00:00:00Z',
            nextFreeRefresh: '2026-10-08T00:00:00Z',
            refreshCost: 50,
            canRefreshFree: false,
          },
        })
      )
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <MockAuthProvider>
            <TrainerList userId="user-1" />
          </MockAuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const lead = await screen.findByText("Only an Expert trainer's specialization is shown.");
    expect(lead.parentElement).toHaveTextContent(
      'Their level sets the fee you pay each time you train. A trainer with two or more stars also draws out an extra point now and then.'
    );
  });
});
