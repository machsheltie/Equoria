/**
 * A horse that needs the vet is named on Home for a new player too (Equoria-iua97).
 *
 * Old contract: before onboarding and on the first day, Home showed only the
 * welcome or Getting Started cards, so Next Actions, the one place that says a
 * horse needs the vet, was not drawn. New contract: its vet lines, and only
 * those, stand above either of them.
 *
 * Real Index page, hooks and API client; MSW only at the HTTP boundary.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import Index from '../Index';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const actions = [
  { type: 'train', priority: 1, horseId: 1, horseName: 'Comet' },
  { type: 'visit-vet', priority: 2, horseId: 2, horseName: 'Blaze' },
  { type: 'visit-vet', priority: 3, horseId: 3, horseName: 'Willow' },
];
const blazeLine = 'Blaze is in bad health and needs to be vetted';
const willowLine = 'Willow is in bad health and needs to be vetted';

const listed = (list: object[]) => () =>
  HttpResponse.json({ success: true, data: { actions: list } });

function renderHome(completedOnboarding: boolean, answer: () => Response) {
  let reads = 0;
  server.use(
    http.get(`${base}/api/v1/next-actions`, () => {
      reads += 1;
      return answer();
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ completedOnboarding }}>
        <MemoryRouter>
          <Index />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { client, reads: () => reads };
}

const welcomes = [
  {
    who: 'a player not yet onboarded',
    onboarded: false,
    dayOne: false,
    welcome: 'Your Adventure Begins',
  },
  { who: 'a player on the first day', onboarded: true, dayOne: true, welcome: 'Getting Started' },
] as const;

describe.each(welcomes)('Home vet lines for $who (Equoria-iua97)', (state) => {
  beforeEach(() => {
    if (state.dayOne) sessionStorage.setItem('equoria-day1', '1');
  });
  afterEach(() => sessionStorage.removeItem('equoria-day1'));

  it('names every horse that needs the vet, above the welcome, and nothing else', async () => {
    renderHome(state.onboarded, listed(actions));

    const blaze = await screen.findByRole('link', { name: blazeLine });
    expect(screen.getByRole('link', { name: willowLine })).toBeInTheDocument();
    expect(screen.queryByText('Comet is ready to train!')).not.toBeInTheDocument();
    const welcome = screen.getByText(state.welcome);
    expect(blaze.compareDocumentPosition(welcome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('draws no panel when no horse needs the vet', async () => {
    const home = renderHome(state.onboarded, listed([actions[0]]));

    await screen.findByText(state.welcome);
    // Wait for the answer itself: nothing is drawn while it loads either.
    await expect.poll(() => home.client.getQueryCache().findAll().some(answered)).toBe(true);
    expect(
      screen.queryByRole('region', { name: 'Suggested next actions' })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/your stable is resting/i)).not.toBeInTheDocument();
  });

  it('says so when the suggestions cannot be read', async () => {
    renderHome(state.onboarded, () =>
      HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
    );

    expect(
      await screen.findByRole('region', { name: 'Suggested next actions' })
    ).toBeInTheDocument();
  });
});

/** A finished next-actions read. */
function answered(query: { queryKey: readonly unknown[]; state: { status: string } }) {
  return JSON.stringify(query.queryKey).includes('next') && query.state.status === 'success';
}
