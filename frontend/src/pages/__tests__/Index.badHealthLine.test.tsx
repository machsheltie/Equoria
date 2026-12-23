/**
 * Home horse cards say nothing about Bad health (Equoria-nzrl2).
 *
 * Old contract (Equoria-2uqdg, decisions q28): each card said "<name> is in bad
 * health and needs to be vetted." (adding "and fed" for Fair or Bad hunger).
 * New contract (Stacey, 2026-12-23): the Fed, Shod, Groomed, Vetted and training
 * marks on the card already show it, so the card neither shows nor announces the
 * sentence. The Next Actions line is unchanged.
 *
 * So the marks must be true (Equoria-c1pq1): the server refuses to train a horse
 * in Bad health, and its card says Can't Train, never Can Train or Ready.
 *
 * Real Index page + real providers; MSW only at the HTTP boundary.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import Index from '../Index';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const today = new Date().toISOString();
const caredFor = { lastFedDate: today, lastShod: today, lastGroomed: today, lastVettedDate: today };

function badHealthHorse(id: number, name: string, feedHealth: string) {
  return {
    id,
    name,
    breed: { id: 1, name: 'Thoroughbred' },
    sex: 'Mare',
    age: 6,
    ageYears: 6,
    healthStatus: 'Excellent',
    vetHealth: 'Bad',
    feedHealth,
    displayedHealth: 'Bad',
  };
}

function renderHome(horses: object[]) {
  server.use(
    http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: horses }))
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ completedOnboarding: false }}>
        <MemoryRouter>
          <Index />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const cardOf = (id: number) => screen.findByTestId(`dashboard-horse-card-${id}`);

describe('Home horse card in Bad health (Equoria-nzrl2)', () => {
  it('neither shows nor announces the sentence, and keeps its care marks', async () => {
    renderHome([
      badHealthHorse(21, 'Blaze', 'Good'),
      badHealthHorse(22, 'Ember', 'Fair'),
      badHealthHorse(23, 'Willow', 'Bad'),
      { ...badHealthHorse(24, 'Clover', 'Good'), vetHealth: 'Good', displayedHealth: 'Good' },
    ]);

    await cardOf(21);
    for (const id of [21, 22, 23]) {
      const card = within(screen.getByTestId(`dashboard-horse-card-${id}`));
      expect(card.queryByText(/bad health/i)).not.toBeInTheDocument();
      // A status role takes no name from its text, so look at what each one holds.
      for (const status of card.queryAllByRole('status')) {
        expect(status).not.toHaveTextContent(/bad health/i);
        expect(status.getAttribute('aria-label') ?? '').not.toMatch(/bad health/i);
      }
      expect(card.queryByText(/just arrived/i)).not.toBeInTheDocument();
      for (const mark of ['Fed', 'Shod', 'Groomed', 'Vetted']) {
        expect(card.getByText(new RegExp(`${mark}$`))).toBeInTheDocument();
      }
      expect(card.getByText("✗ Can't Train")).toBeInTheDocument();
    }
    // A horse in Good health still tells its story line.
    expect(
      within(screen.getByTestId('dashboard-horse-card-24')).getByText('Just arrived at the stable')
    ).toBeInTheDocument();
  });
});

describe('Home horse card and training (Equoria-c1pq1)', () => {
  it('never says Can Train or Ready on a horse in Bad health', async () => {
    renderHome([{ ...badHealthHorse(31, 'Blaze', 'Bad'), trainingCooldown: null }]);
    const card = await cardOf(31);
    expect(card).not.toHaveTextContent(/can train|ready/i);
    expect(within(card).getByLabelText("Training: Can't Train")).toBeInTheDocument();
  });

  it('keeps Can Train and Ready on a horse in Fair health', async () => {
    // Setup (Equoria-k219j): Can Train is now the server's verdict.
    server.use(
      http.get(`${base}/api/v1/training/trainable/:userId`, () =>
        HttpResponse.json({ success: true, data: [{ id: 32, canTrain: true, age: 6 }] })
      )
    );
    renderHome([
      { ...badHealthHorse(32, 'Clover', 'Good'), vetHealth: 'Fair', displayedHealth: 'Fair' },
    ]);
    const card = within(await cardOf(32));
    expect(card.getByText('✓ Can Train')).toBeInTheDocument();
    expect(card.getByLabelText('Training: Ready!')).toBeInTheDocument();
  });

  it('still counts down the training cooldown of a horse in Bad health', async () => {
    const inThreeDays = new Date(Date.now() + 3.5 * 24 * 3600 * 1000).toISOString();
    renderHome([{ ...badHealthHorse(33, 'Ember', 'Bad'), trainingCooldown: inThreeDays }]);
    const card = within(await cardOf(33));
    expect(card.getByText('⏰ Cooldown')).toBeInTheDocument();
    expect(card.getByText(/^3d /)).toBeInTheDocument();
  });

  it('marks Vetted red when an old vet finding is all that is wrong', async () => {
    renderHome([
      { ...badHealthHorse(34, 'Willow', 'Excellent'), ...caredFor, healthStatus: 'Injured' },
    ]);
    const card = within(await cardOf(34));
    expect(card.getByText('✓ Fed')).toBeInTheDocument();
    expect(card.getByText('✗ Vetted')).toBeInTheDocument();
    expect(card.getByText("✗ Can't Train")).toBeInTheDocument();
  });
});
