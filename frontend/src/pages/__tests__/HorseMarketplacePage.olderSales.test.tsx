/**
 * HorseMarketplacePage Sale History: older sales (Equoria-r8uzh).
 *
 * The server sends the history a page at a time with a `pageInfo` cursor. The
 * tab used to keep only the list, so sales past the first page could not be
 * reached. Real hooks over the real apiClient; only the HTTP boundary is
 * stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import HorseMarketplacePage from '../HorseMarketplacePage';

const olderButton = { name: 'Show older sales' };

function sale(id: number, horseName: string) {
  return {
    id,
    horseName,
    type: 'sold' as const,
    counterparty: 'TestFixture-Buyer',
    salePrice: 1000 + id,
    soldAt: '2026-04-01T12:00:00Z',
  };
}

const newestPage = {
  success: true,
  data: [sale(3, 'TestFixture-Newest'), sale(2, 'TestFixture-Middle')],
  pageInfo: { nextCursor: 'c1:older', hasMore: true },
};

const oldestPage = {
  success: true,
  data: [sale(1, 'TestFixture-Oldest')],
  pageInfo: { nextCursor: null, hasMore: false },
};

/** Every cursor the page asked the history with, in order; `null` is page one. */
let asked: Array<string | null>;
let queryClient: QueryClient;

/** `answer` decides each history response from the cursor the page sent. */
function serveHistory(answer: (cursor: string | null) => Response) {
  server.use(
    http.get('*/api/v1/marketplace/history', ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      asked.push(cursor);
      return answer(cursor);
    })
  );
}

const failure = () =>
  HttpResponse.json({ success: false, message: 'database exploded' }, { status: 500 });

async function openHistory() {
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HorseMarketplacePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await user.click(screen.getByTestId('tab-history'));
  await screen.findByText('TestFixture-Newest');
  return user;
}

describe('HorseMarketplacePage Sale History: older sales (Equoria-r8uzh)', () => {
  beforeEach(() => {
    asked = [];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    server.use(
      http.get('*/api/v1/auth/profile', () =>
        HttpResponse.json({
          success: true,
          data: { user: { id: 1, username: 'tester', role: 'user', money: 10_000 } },
        })
      ),
      http.get('*/api/v1/marketplace/search', () =>
        HttpResponse.json({
          success: true,
          data: { horses: [], pagination: { page: 1, totalPages: 1, total: 0 } },
        })
      )
    );
  });

  it('loads the next page and reaches the oldest sale once, then offers nothing more', async () => {
    serveHistory((cursor) => HttpResponse.json(cursor ? oldestPage : newestPage));
    const user = await openHistory();
    expect(screen.queryByText('TestFixture-Oldest')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', olderButton));

    expect(await screen.findByText('TestFixture-Oldest')).toBeInTheDocument();
    expect(screen.getAllByText('TestFixture-Oldest')).toHaveLength(1);
    expect(screen.getAllByText('TestFixture-Newest')).toHaveLength(1);
    expect(screen.getAllByText('TestFixture-Middle')).toHaveLength(1);
    expect(screen.queryByRole('button', olderButton)).not.toBeInTheDocument();
    expect(asked).toEqual([null, 'c1:older']);
  });

  it('offers no button when the first page is the whole history', async () => {
    serveHistory(() =>
      HttpResponse.json({ ...newestPage, pageInfo: { nextCursor: null, hasMore: false } })
    );
    await openHistory();

    expect(screen.queryByRole('button', olderButton)).not.toBeInTheDocument();
  });

  it('keeps the sales shown when the next page fails, and the same button fetches it again', async () => {
    let broken = true;
    serveHistory((cursor) => {
      if (!cursor) return HttpResponse.json(newestPage);
      return broken ? failure() : HttpResponse.json(oldestPage);
    });
    const user = await openHistory();

    await user.click(screen.getByRole('button', olderButton));

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load older sales.");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(screen.getByText('TestFixture-Newest')).toBeInTheDocument();
    expect(screen.getByText('TestFixture-Middle')).toBeInTheDocument();

    broken = false;
    await user.click(screen.getByRole('button', olderButton));

    expect(await screen.findByText('TestFixture-Oldest')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // The retry asked for the missing page only, not the whole list again.
    expect(asked).toEqual([null, 'c1:older', 'c1:older']);
  });

  it('keeps the list when a refresh of it fails', async () => {
    let broken = false;
    serveHistory(() => (broken ? failure() : HttpResponse.json(newestPage)));
    await openHistory();

    broken = true;
    // What a purchase does: every marketplace query is asked again.
    await queryClient.invalidateQueries({ queryKey: ['marketplace'] });
    await waitFor(() => expect(asked).toHaveLength(2));
    await waitFor(() =>
      expect(queryClient.getQueryState(['marketplace', 'history'])?.status).toBe('error')
    );

    expect(screen.getByText('TestFixture-Newest')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('moves the keyboard to the first older sale when the last page takes the button away', async () => {
    serveHistory((cursor) => HttpResponse.json(cursor ? oldestPage : newestPage));
    const user = await openHistory();

    screen.getByRole('button', olderButton).focus();
    await user.keyboard('{Enter}');
    await screen.findByText('TestFixture-Oldest');

    expect(screen.queryByRole('button', olderButton)).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveTextContent('TestFixture-Oldest');
    expect(document.activeElement).not.toHaveTextContent('TestFixture-Middle');
  });
});
