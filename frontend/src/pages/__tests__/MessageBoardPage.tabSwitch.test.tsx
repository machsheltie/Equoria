/**
 * MessageBoardPage section-tab switching tests (Equoria-o5hub.30)
 *
 * MessageBoardPage was e2e-only (community.spec.ts). Its section tabs drive
 * useThreads(activeSection) — switching sections changes the visible thread list.
 * This is RTL-testable against the existing MSW /forum/threads handler (which
 * filters by ?section=): general has 2 threads, sales has 1. No vi.mock of our
 * API client (CLAUDE.md §3).
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import React from 'react';
import MessageBoardPage from '../MessageBoardPage';

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MessageBoardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('MessageBoardPage — section tab switching (Equoria-o5hub.30)', () => {
  it('defaults to the General section showing its threads', async () => {
    renderPage();
    // General section fixtures from the default MSW forum handler.
    expect(await screen.findByText('Welcome to Equoria Forums')).toBeInTheDocument();
    expect(screen.getByText('Tips for training young foals')).toBeInTheDocument();
    // The sales-only thread is not in General.
    expect(
      screen.queryByText('Thoroughbred stallion for stud — excellent stats')
    ).not.toBeInTheDocument();
  });

  it('names the politics and religion ban on every board (Equoria-qpt5q, Q-DESK-909)', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByText('No politics or religion on any board.')).toBeInTheDocument();

    await user.click(screen.getByTestId('section-tab-sales'));

    expect(screen.getByText('No politics or religion on any board.')).toBeInTheDocument();
  });

  it('keeps clear space between the board description and that rule (Equoria-11r88)', () => {
    renderPage();
    // jsdom has no layout: the space itself comes from this authored class
    // (styles/messageBoard.css) and was measured in a browser at 360, 390 and 768 px.
    const about = screen.getByTestId('board-about');
    expect(about).toHaveClass('message-board__about');
    expect(about.children).toHaveLength(2);
    expect(about).toContainElement(screen.getByText('No politics or religion on any board.'));
  });

  it('switching to the Sales section shows sales threads and hides general threads', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Welcome to Equoria Forums');

    await user.click(screen.getByTestId('section-tab-sales'));

    await waitFor(() => {
      expect(
        screen.getByText('Thoroughbred stallion for stud — excellent stats')
      ).toBeInTheDocument();
      expect(screen.queryByText('Welcome to Equoria Forums')).not.toBeInTheDocument();
    });
  });

  it('has a Clubs board with its own name and description (Equoria-qpt5q, Q-DESK-909)', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Welcome to Equoria Forums');

    const tab = screen.getByRole('tab', { name: /clubs/i });
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    await user.click(tab);

    expect(screen.getByText('Find your club or welcome new members')).toBeInTheDocument();
    expect(await screen.findByText('No threads yet in Clubs')).toBeInTheDocument();

    await user.click(screen.getByTestId('new-post-button'));
    expect(await screen.findByText('New Thread in Clubs')).toBeInTheDocument();
  });

  it('switching to a section with no threads shows the honest empty state', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Welcome to Equoria Forums');

    // The default handler has no 'venting' threads.
    await user.click(screen.getByTestId('section-tab-venting'));

    await waitFor(() => {
      expect(screen.getByText(/no threads yet in venting/i)).toBeInTheDocument();
    });
  });
});

describe('MessageBoardPage: the new thread boxes (Equoria-usyx5)', () => {
  it.each([
    ['title', 'new-thread-title', 200],
    ['post', 'new-thread-content', 63206],
  ])('counts an emoji in the %s as one, as the server does', async (_what, testId, max) => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('new-post-button'));
    const box = await screen.findByTestId(testId);
    await user.click(box);
    await user.paste('🐎'.repeat(max + 1));
    expect(box).toHaveValue('🐎'.repeat(max));
  });
});
