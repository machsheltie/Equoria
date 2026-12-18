/**
 * MessagesPage — older pages of the inbox (Equoria-19gtz, audit F5)
 *
 * The server pages a message box 50 at a time and returns `pageInfo.nextCursor`.
 * Before this fix the page only ever requested the first page, so older
 * messages could not be opened. These tests render the real page against the
 * real hooks and React Query, with only the HTTP boundary stubbed by MSW.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import MessagesPage from '../MessagesPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const INBOX = `${base}/api/v1/messages/inbox`;
const SENT = `${base}/api/v1/messages/sent`;
const UNREAD = `${base}/api/v1/messages/unread-count`;
const GAMENOTIFS = `${base}/api/v1/users/me/game-notifications`;

/** A message as the server returns it; subject carries the id so rows are countable. */
function message(id: number) {
  return {
    id,
    senderId: 'user-2',
    sender: { id: 'user-2', username: 'breeder99' },
    recipientId: 'user-7',
    recipient: { id: 'user-7', username: 'MsgTester' },
    subject: `Letter ${id}`,
    content: `Body of letter ${id}`,
    tag: undefined,
    isRead: false,
    // Newer ids are newer timestamps, so the server's order is newest first.
    createdAt: new Date(Date.UTC(2026, 6, 1, 0, id)).toISOString(),
  };
}

/** Page 1 holds the newest messages (ids 6..4); page 2 holds the rest (3..1). */
const PAGE_ONE = [6, 5, 4].map(message);
const PAGE_TWO = [3, 2, 1].map(message);

function stubInboxPages(options: { failPageTwoTimes?: number } = {}) {
  let pageTwoFailuresLeft = options.failPageTwoTimes ?? 0;
  server.use(
    http.get(INBOX, ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor === null) {
        return HttpResponse.json({
          success: true,
          data: {
            messages: PAGE_ONE,
            total: 6,
            page: 1,
            pageInfo: { nextCursor: 'cursor-page-2', hasMore: true },
          },
        });
      }
      if (cursor === 'cursor-page-2') {
        if (pageTwoFailuresLeft > 0) {
          pageTwoFailuresLeft -= 1;
          return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
        }
        return HttpResponse.json({
          success: true,
          data: {
            messages: PAGE_TWO,
            total: 6,
            page: 2,
            pageInfo: { nextCursor: null, hasMore: false },
          },
        });
      }
      return HttpResponse.json({ success: false, message: 'bad cursor' }, { status: 400 });
    })
  );
}

function stubBenign() {
  server.use(
    http.get(SENT, () => HttpResponse.json({ success: true, data: { messages: [] } })),
    http.get(UNREAD, () => HttpResponse.json({ success: true, data: { count: 0 } })),
    http.get(GAMENOTIFS, () =>
      HttpResponse.json({ success: true, data: { notifications: [], unreadCount: 0 } })
    )
  );
}

describe('MessagesPage — older inbox pages (Equoria-19gtz)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    stubBenign();
  });

  afterEach(() => {
    queryClient.clear();
  });

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: '7', username: 'MsgTester' }}>
          <MemoryRouter initialEntries={['/messages']}>
            <MessagesPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  /** Subject lines of the inbox list, top to bottom. */
  const listedSubjects = () => {
    const list = screen.getByTestId('message-list');
    return within(list)
      .queryAllByText(/^Letter \d+$/)
      .map((el) => el.textContent);
  };

  it('shows the first page, then Show older loads the next page once, newest first', async () => {
    stubInboxPages();
    const user = userEvent.setup();
    renderPage();

    await waitFor(() => expect(listedSubjects()).toEqual(['Letter 6', 'Letter 5', 'Letter 4']));

    const showOlder = await screen.findByTestId('older-messages-button');
    await user.click(showOlder);

    await waitFor(() =>
      expect(listedSubjects()).toEqual([
        'Letter 6',
        'Letter 5',
        'Letter 4',
        'Letter 3',
        'Letter 2',
        'Letter 1',
      ])
    );
    // Every message appears exactly once.
    const subjects = listedSubjects();
    expect(new Set(subjects).size).toBe(subjects.length);
  });

  it('removes the Show older control once the last page is loaded', async () => {
    stubInboxPages();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByTestId('older-messages-button'));
    await waitFor(() => expect(listedSubjects()).toHaveLength(6));

    expect(screen.queryByTestId('older-messages-button')).not.toBeInTheDocument();
  });

  it('keeps the rows on a failed older read and offers Show older again to retry', async () => {
    stubInboxPages({ failPageTwoTimes: 1 });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByTestId('older-messages-button'));

    // The failure is reported beside the button, in plain words.
    expect(await screen.findByText(/couldn't load older messages/i)).toBeInTheDocument();
    // The rows already on screen stay.
    expect(listedSubjects()).toEqual(['Letter 6', 'Letter 5', 'Letter 4']);

    // The control is still there; pressing it again retries the same older page.
    await user.click(screen.getByTestId('older-messages-button'));
    await waitFor(() => expect(listedSubjects()).toHaveLength(6));
    expect(screen.queryByText(/couldn't load older messages/i)).not.toBeInTheDocument();
  });
});
