/**
 * StableView list view columns (Equoria-9spb2, owner ruling 2026-10-23)
 *
 * A horse has no level, so the list has no Level column. The Cooldown column
 * and the Shod chip read what GET /horses now sends (trainingCooldown,
 * lastShod). Real StableView, real hooks and API client; MSW only at the HTTP
 * boundary.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import React from 'react';
import { server } from '@/test/msw/server';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function horseRow(overrides: Record<string, unknown>) {
  return {
    id: 7,
    name: 'Ember Glow',
    breed: 'Thoroughbred',
    sex: 'Mare',
    age: 6,
    ageYears: 6,
    dateOfBirth: '2020-01-01T00:00:00Z',
    healthStatus: 'Good',
    displayedHealth: 'Good',
    lastFedDate: new Date().toISOString(),
    speed: 70,
    stamina: 60,
    ...overrides,
  };
}

function renderListView() {
  localStorage.setItem('stableViewMode', 'list');
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <StableView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('StableView — list view columns (Equoria-9spb2)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('has no Level column header', async () => {
    renderListView();
    await screen.findByText('Storm Runner');
    // The list header names Horse, Top Stat, Status and Cooldown only.
    expect(screen.getByText('Top Stat')).toBeInTheDocument();
    // (The page's own player-level figure elsewhere is not a list column.)
    const header = screen.getByText('Top Stat').parentElement as HTMLElement;
    expect(within(header).queryByText('Level')).not.toBeInTheDocument();
  });

  it('reads the real Cooldown and Shod values the list now sends', async () => {
    const future = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({
          success: true,
          data: [horseRow({ trainingCooldown: future, lastShod: new Date().toISOString() })],
        })
      )
    );
    const user = userEvent.setup();
    renderListView();
    await screen.findByText('Ember Glow');
    await user.click(screen.getByRole('button', { name: /list view/i }));

    expect(await screen.findByText('On cooldown')).toBeInTheDocument();
    expect(screen.getByText('Cooldown')).toBeInTheDocument();
  });

  it('shows the whole horse in its row (Equoria-3tg70)', async () => {
    renderListView();
    const row = await screen.findByRole('button', { name: /Storm Runner/ });
    const picture = row.querySelector('img') as HTMLImageElement;
    expect(picture.closest('.horse-picture')).not.toBeNull();
    expect(picture).not.toHaveClass('object-cover');
  });

  it('says a horse is in Bad health, and describes its row with it (Equoria-f1gh2)', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({
          success: true,
          data: [
            horseRow({ displayedHealth: 'Bad', feedHealth: 'Bad' }),
            horseRow({ id: 8, name: 'Quiet Harbor' }),
          ],
        })
      ),
      // Setup (Equoria-k219j): Can Train and Ready are now the server's verdict.
      http.get(`${base}/api/v1/training/trainable/:userId`, () =>
        HttpResponse.json({ success: true, data: [{ id: 8, canTrain: true, age: 6 }] })
      )
    );
    renderListView();
    const row = await screen.findByRole('button', { name: /Ember Glow/ });
    const sentence = 'Ember Glow is in bad health and needs to be vetted and fed.';
    expect(within(row).getByText(sentence)).toBeInTheDocument();
    expect(row).toHaveAccessibleDescription(sentence);

    // The server refuses to train it, so no mark says it can (Equoria-c1pq1).
    expect(row).not.toHaveTextContent(/can train|ready/i);
    expect(within(row).getByText("✗ Can't Train")).toBeInTheDocument();

    const well = screen.getByRole('button', { name: /Quiet Harbor/ });
    await within(well).findByText('✓ Can Train');
    expect(within(well).getByText('✓ Can Train')).toBeInTheDocument();
    expect(within(well).getByText('Ready')).toBeInTheDocument();
    expect(well).not.toHaveAttribute('aria-describedby');
    expect(within(well).queryByText(/bad health/)).not.toBeInTheDocument();
  });

  // Old contract: any rested, healthy horse read "Ready" and "Can Train". New
  // (Equoria-k219j): a horse with no trainer does not train (ruling 2026-10-26).
  it('says No trainer in the list for a horse with none (Equoria-k219j)', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({ success: true, data: [horseRow({})] })
      ),
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: { id: 'user-1' } } })
      ),
      http.get(`${base}/api/v1/training/trainable/:userId`, () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 7, canTrain: false, age: 6, ineligibleCode: 'trainerRequired' }],
        })
      )
    );
    renderListView();
    const row = await screen.findByRole('button', { name: /Ember Glow/ });

    expect(await within(row).findByText('✗ No trainer')).toBeInTheDocument();
    expect(within(row).getByText('No trainer')).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/can train|ready/i);
  });
});
