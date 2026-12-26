/**
 * MessagesPage — the order of game notifications, and the words on the empty
 * list (Equoria-jiljw).
 *
 * The server sends notifications newest first (getGameNotifications orders by
 * createdAt descending), so the fixtures below are in that order. Only the HTTP
 * transport is stood in for; the page, hook and API client are real.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import MessagesPage from '../MessagesPage';

const GAMENOTIFS = '*/api/v1/users/me/game-notifications';

function statGain(id: string, createdAt: string) {
  return {
    id,
    type: 'statGain',
    isRead: true,
    createdAt,
    payload: { horseName: 'Juniper', stat: 'speed', amount: 1, feedName: 'Performance Feed' },
  };
}

const newest = statGain('newest', '2026-12-20T12:00:00.000Z');
const middle = statGain('middle', '2026-12-12T12:00:00.000Z');
const oldest = statGain('oldest', '2026-12-03T12:00:00.000Z');

/** Serve whatever `list` holds at the time of each request. */
function serve(list: ReturnType<typeof statGain>[]) {
  server.use(
    http.get(GAMENOTIFS, () =>
      HttpResponse.json({ success: true, data: { notifications: list, unreadCount: 0 } })
    )
  );
}

async function openNotifications() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MessagesPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await userEvent.setup().click(screen.getByTestId('tab-notifications'));
  return queryClient;
}

const rowIds = () =>
  screen.queryAllByTestId(/^game-notif-/).map((row) => row.getAttribute('data-testid'));

describe('MessagesPage — notification order (Equoria-jiljw)', () => {
  it('lists notifications newest first, in the order the server sends them', async () => {
    serve([newest, middle, oldest]);

    await openNotifications();

    await waitFor(() =>
      expect(rowIds()).toEqual(['game-notif-newest', 'game-notif-middle', 'game-notif-oldest'])
    );
  });

  it('puts a notification that arrives while the page is open at the top', async () => {
    const list = [middle, oldest];
    serve(list);
    const queryClient = await openNotifications();
    await waitFor(() => expect(rowIds()).toHaveLength(2));

    // The live stream refetches this same query when an event arrives.
    list.unshift(newest);
    await queryClient.invalidateQueries({ queryKey: ['game-notifications'] });

    await waitFor(() =>
      expect(rowIds()).toEqual(['game-notif-newest', 'game-notif-middle', 'game-notif-oldest'])
    );
  });

  it('says what kind of news the empty list will hold', async () => {
    serve([]);

    await openNotifications();

    expect(
      await screen.findByText(
        'Show results, sales and news about your horses, staff and clubs will appear here.'
      )
    ).toBeInTheDocument();
  });
});
