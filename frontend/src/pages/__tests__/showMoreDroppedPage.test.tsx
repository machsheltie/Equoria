/**
 * "Show more" says so when its page was dropped (Equoria-ciene).
 *
 * Another read of the same list cancels the page the player asked for; nothing is added.
 * The page is not asked for again by itself: a line at the button says to press again.
 * Keeping the keyboard's place through the same drop is showMoreKeepsPlace.test.tsx.
 *
 * Real pages, hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { ClubVoteResults } from '../clubs/ClubVoteResults';
import NewsPage from '../NewsPage';
import MessagesPage from '../MessagesPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const api = (path: string) => `${base}/api/v1${path}`;
const ok = (data: JsonBodyType) => HttpResponse.json({ success: true, data });
const boom = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });

function show(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ id: '7', username: 'Tester', money: 5000 }}>
        <MemoryRouter>{ui}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

/** The older page: each ask waits until the test lets it go, or lets it fail. */
function heldPage() {
  const asks: ((fails: boolean) => void)[] = [];
  return {
    asked: () => asks.length,
    async answer(body: () => Response) {
      const fails = await new Promise<boolean>((resolve) => asks.push(resolve));
      return fails ? boom() : body();
    },
    release: () => asks[asks.length - 1](false),
    fail: () => asks[asks.length - 1](true),
  };
}

async function press(user: UserEvent, held: ReturnType<typeof heldPage>, button: HTMLElement) {
  const before = held.asked();
  await user.click(button);
  await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
  await waitFor(() => expect(held.asked()).toBe(before + 1));
}

const letter = (id: number) => ({
  id,
  senderId: 'user-2',
  sender: { id: 'user-2', username: 'breeder99' },
  recipientId: 'user-7',
  recipient: { id: 'user-7', username: 'Tester' },
  subject: `Letter ${id}`,
  content: 'Words.',
  isRead: true,
  createdAt: new Date(Date.UTC(2026, 6, 1, 0, id)).toISOString(),
});

const newsEntry = (id: number, day: string) => ({
  id,
  postType: 'clubNews',
  title: `Entry ${id}`,
  body: '',
  tiles: [],
  authorName: null,
  authorRoleLabel: null,
  linkPath: null,
  publishAt: `${day}T04:02:00.000Z`,
  gameDate: day,
  endsAt: null,
  lastGameDate: null,
});

const clubPage = (more: string | null) => ({ nextCursor: more, hasMore: more !== null });

const REFRESHED = 'The list was just refreshed. Press again for more.';

/** Newer entries arrive while the page asked for is on its way, as above. */
const droppedCases = [
  {
    list: 'Messages',
    queryKey: ['messages', 'inbox'],
    path: '/messages/inbox',
    cursor: 'cursor',
    ui: () => <MessagesPage />,
    button: 'Show older',
    first: () => ({ messages: [letter(3)], pageInfo: clubPage('two') }),
    older: () => ({ messages: [letter(2)], pageInfo: clubPage('three') }),
  },
  {
    list: 'News',
    queryKey: ['news'],
    path: '/news',
    cursor: 'before',
    ui: () => <NewsPage />,
    button: 'Walk further back',
    first: () => ({
      today: '2026-10-23',
      items: [newsEntry(1, '2026-10-23')],
      nextCursor: 'two',
      ahead: [],
    }),
    older: () => ({
      today: '2026-10-23',
      items: [newsEntry(3, '2026-10-22')],
      nextCursor: 'three',
      ahead: [],
    }),
  },
  {
    list: 'Past President votes',
    queryKey: ['clubs'],
    path: '/clubs/101/vote-results',
    cursor: 'cursor',
    ui: () => <ClubVoteResults clubId={101} clubName="Dressage Club" />,
    button: 'Show more past votes',
    first: () => ({
      results: [{ electionId: 3, month: '2027-01', winnerName: 'Bea', votes: 3, runoff: false }],
      pageInfo: clubPage('older'),
    }),
    older: () => ({
      results: [{ electionId: 2, month: '2026-12', winnerName: 'Ada', votes: 3, runoff: false }],
      pageInfo: clubPage('oldest'),
    }),
  },
];

describe.each(droppedCases)('$list: a page dropped by a refresh is said', (c) => {
  /** Shows the list with more to load; `refreshFails` makes the next first-page read fail. */
  async function open() {
    const held = heldPage();
    const state = { refreshFails: false, reads: 0 };
    server.use(
      http.get(api('/messages/sent'), () => ok({ messages: [] })),
      http.get(api('/messages/unread-count'), () => ok({ count: 0 })),
      http.get(api('/users/me/game-notifications'), () =>
        ok({ notifications: [], unreadCount: 0 })
      ),
      http.get(api(c.path), ({ request }) => {
        if (new URL(request.url).searchParams.get(c.cursor))
          return held.answer(() => ok(c.older()));
        state.reads += 1;
        return state.refreshFails ? boom() : ok(c.first());
      })
    );
    const user = userEvent.setup();
    const client = show(c.ui());
    const button = await screen.findByRole('button', { name: c.button });
    const refresh = async () => {
      const reads = state.reads;
      await client.invalidateQueries({ queryKey: c.queryKey });
      expect(state.reads).toBeGreaterThan(reads);
      expect(client.isFetching({ queryKey: c.queryKey })).toBe(0);
    };
    return { held, state, user, button, refresh };
  }

  it('says so once, politely, asks nothing by itself, and stops at the next press', async () => {
    const { held, user, button, refresh } = await open();
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();

    await press(user, held, button);
    await refresh();

    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    const line = await screen.findByText(REFRESHED);
    expect(line).toHaveAttribute('role', 'status');
    expect(screen.getAllByText(REFRESHED)).toHaveLength(1);
    expect(button).toHaveFocus();
    expect(held.asked()).toBe(1);

    await press(user, held, button);
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
    held.release();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('says nothing after a page that arrived', async () => {
    const { held, user, button } = await open();
    await press(user, held, button);
    held.release();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('says nothing when the page fails', async () => {
    const { held, user, button } = await open();
    await press(user, held, button);
    held.fail();
    await screen.findByText(/didn't load|couldn't load/i);
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });

  it('says nothing when the refresh that dropped the page fails too', async () => {
    const { held, state, user, button, refresh } = await open();
    await press(user, held, button);
    state.refreshFails = true;
    await refresh();
    expect(screen.queryByText(REFRESHED)).not.toBeInTheDocument();
  });
});
