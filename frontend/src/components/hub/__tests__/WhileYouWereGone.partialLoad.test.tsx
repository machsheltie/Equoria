/**
 * WhileYouWereGone partial-load lines (Equoria-z11ms).
 *
 * The backend reports each summary section that could not load as an entry in
 * `dataWarnings`. The overlay must say, in plain words, which part is missing,
 * and keep every section that did load. Runs against the REAL hook and React
 * Query, with the network boundary stubbed by MSW.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { WhileYouWereGone } from '../WhileYouWereGone';
import type { WYAGItem } from '@/hooks/api/useWhileYouWereGone';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const wyagPath = `${base}/api/v1/while-you-were-gone`;

const lastVisitKey = 'equoria-last-visit';
const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
const partialLossLine = 'could not load just now';
const sectionsLoadedItem: WYAGItem = {
  type: 'foal-milestone',
  priority: 2,
  title: 'Luna reached weanling stage',
  description: '',
  timestamp: new Date().toISOString(),
};

function stubWyag(data: Record<string, unknown>) {
  server.use(
    http.get(wyagPath, () =>
      HttpResponse.json({
        success: true,
        data: { since: fiveHoursAgo, hasMore: false, ...data },
      })
    )
  );
}

function renderWYAG() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ completedOnboarding: true }}>
        <BrowserRouter>
          <WhileYouWereGone />
        </BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('WhileYouWereGone partial load', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(lastVisitKey, fiveHoursAgo);
  });

  afterEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('names the one section that could not load and still shows the others', async () => {
    stubWyag({ items: [sectionsLoadedItem], dataWarnings: ['competitionResultsUnavailable'] });
    renderWYAG();

    expect(await screen.findByText('Luna reached weanling stage')).toBeInTheDocument();
    expect(screen.getByText('Your show results could not load just now.')).toBeInTheDocument();
  });

  it('shows one plain line per section that failed', async () => {
    stubWyag({
      items: [sectionsLoadedItem],
      dataWarnings: ['messagesUnavailable', 'marketSalesUnavailable'],
    });
    renderWYAG();

    expect(await screen.findByText('Your messages could not load just now.')).toBeInTheDocument();
    expect(screen.getByText('Your market sales could not load just now.')).toBeInTheDocument();
    expect(screen.getByText('Luna reached weanling stage')).toBeInTheDocument();
  });

  it('falls back to a generic line for a section name it does not know', async () => {
    stubWyag({ items: [sectionsLoadedItem], dataWarnings: ['someNewSectionUnavailable'] });
    renderWYAG();

    expect(
      await screen.findByText('Part of this summary could not load just now.')
    ).toBeInTheDocument();
  });

  it('does not say "nothing new" when a section failed and nothing else loaded', async () => {
    stubWyag({ items: [], dataWarnings: ['clubActivityUnavailable'] });
    renderWYAG();

    expect(await screen.findByText('Club activity could not load just now.')).toBeInTheDocument();
    expect(screen.queryByText(/resting peacefully/)).not.toBeInTheDocument();
  });

  it('shows no could-not-load line when the summary is fully loaded', async () => {
    stubWyag({ items: [sectionsLoadedItem] });
    renderWYAG();

    expect(await screen.findByText('Luna reached weanling stage')).toBeInTheDocument();
    expect(screen.queryByText(partialLossLine, { exact: false })).not.toBeInTheDocument();
  });
});
