/**
 * StableView category-tab filter tests (Equoria-o5hub.30)
 *
 * StableView was mocked out in App.story-8-1.test.tsx, leaving its category tab
 * filter without coverage. BF-03 subsequently split Foals into Colts and Fillies. The tabs
 * filter the user's horse list by age + sex; this is pure client-side filtering,
 * RTL-testable against the default MSW horse list (Storm Runner = stallion age 5,
 * Midnight Dream = mare age 4). No vi.mock of our API client (CLAUDE.md §3).
 */

import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import React from 'react';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function renderPage() {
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

describe('StableView — category tab filter (Equoria-o5hub.30)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to View All and shows every horse', async () => {
    renderPage();
    expect(screen.getByRole('tab', { name: 'View All' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Storm Runner')).toBeInTheDocument();
    expect(screen.getByText('Midnight Dream')).toBeInTheDocument();
  });

  it('announces that the roster is loading while the request is unresolved', () => {
    server.use(
      http.get(`${base}/api/v1/horses`, async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: [] });
      })
    );
    renderPage();

    expect(screen.getByRole('status', { name: 'Loading horses' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.queryByText('Your stable is empty')).not.toBeInTheDocument();
  });

  it('shows the first-use state after a successful empty roster response', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: [] }))
    );
    renderPage();

    expect(await screen.findByText('Your stable is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse Marketplace' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('announces a failed roster request and loads horses when retried', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(
        `${base}/api/v1/horses`,
        () => HttpResponse.json({ message: 'Roster unavailable' }, { status: 503 }),
        { once: true }
      )
    );
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unable to Load Horses');
    expect(screen.queryByText('Your stable is empty')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText('Storm Runner')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Stallions tab filters to the stallion only', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Storm Runner');

    await user.click(screen.getByRole('tab', { name: /stallions/i }));

    await waitFor(() => {
      expect(screen.getByText('Storm Runner')).toBeInTheDocument();
      expect(screen.queryByText('Midnight Dream')).not.toBeInTheDocument();
    });
  });

  it('Mares tab filters to the mare only', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Midnight Dream');

    await user.click(screen.getByRole('tab', { name: /mares/i }));

    await waitFor(() => {
      expect(screen.getByText('Midnight Dream')).toBeInTheDocument();
      expect(screen.queryByText('Storm Runner')).not.toBeInTheDocument();
    });
  });

  it('groups by age and sex, including adults with legacy foal labels and retirees', async () => {
    const user = userEvent.setup();
    const roster = [
      { id: 1, name: 'Young Colt', sex: 'Stallion', ageYears: 2 },
      { id: 2, name: 'Young Filly', sex: 'Mare', ageYears: 2 },
      { id: 3, name: 'Grown Colt', sex: 'Colt', ageYears: 3 },
      { id: 4, name: 'Grown Filly', sex: 'Filly', ageYears: 20 },
      { id: 5, name: 'Retired Mare', sex: 'Mare', ageYears: 21 },
    ];
    server.use(
      http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: roster }))
    );
    renderPage();
    await screen.findByText('Young Colt');

    const groups = [
      ['Colts', 'Young Colt'],
      ['Fillies', 'Young Filly'],
      ['Stallions', 'Grown Colt'],
      ['Mares', 'Grown Filly'],
      ['Retired', 'Retired Mare'],
    ];
    for (const [tab, name] of groups) {
      await user.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByText(name)).toBeInTheDocument();
      for (const horse of roster) {
        if (horse.name !== name) expect(screen.queryByText(horse.name)).not.toBeInTheDocument();
      }
    }
  });

  it('shows the successful empty Colts result when the stable has only adults', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Storm Runner');
    await user.click(screen.getByRole('tab', { name: 'Colts' }));
    expect(screen.getByText('No colts yet')).toBeInTheDocument();
    expect(screen.queryByText('Your stable is empty')).not.toBeInTheDocument();
  });
});
