/**
 * Every place that shows a whole post or message starts a long one with "See more" and opens it
 * whole (Equoria-55eo6, Q-DESK-1274): the thread page, the open message, and the stewards' held and
 * reported lists. The real pages, hooks and api-client; MSW stubs the HTTP boundary.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import StaffForumReports from '@/components/staff/StaffForumReports';
import StaffHeldPosts from '@/components/staff/StaffHeldPosts';
import { MessageDetailPanel } from '@/pages/messages/MessageDetailPanel';
import { MessageRow } from '@/pages/messages/MessageRow';
import MessageThreadPage from '../MessageThreadPage';

const api = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api/v1`;
const ending = 'The end.';
const story = (length: number) =>
  'The grey mare trots home. '.repeat(3000).slice(0, length - ending.length) + ending;
const when = '2026-12-29T10:00:00Z';
const willow = { id: 'p-willow', username: 'Willow' };
const me = { id: '1', username: 'TestUser' };
const thread = { id: 7, title: 'Winter stories', section: 'general' };
const wholeThread = {
  ...thread,
  author: willow,
  tags: [],
  isPinned: false,
  status: 'published',
  viewCount: 1,
  replyCount: 0,
  lastActivityAt: when,
  createdAt: when,
};
const message = (id: number, content: string) => ({
  id,
  senderId: willow.id,
  sender: willow,
  recipientId: me.id,
  recipient: me,
  subject: 'Your mare',
  content,
  isRead: true,
  createdAt: when,
});
const noop = () => undefined;

function renderPage(page: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ id: me.id, role: 'user' }}>
        <MemoryRouter initialEntries={['/message-board/7']}>
          <Routes>
            <Route path="/message-board/:threadId" element={page} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

interface LongPlace {
  where: string;
  length: number;
  what: 'post' | 'message';
  address: string;
  answer: (content: string) => object;
  page: React.ReactNode;
  testId: string;
}

const places: LongPlace[] = [
  {
    where: 'a post in its thread',
    length: 63_206,
    what: 'post',
    address: '/forum/threads/7',
    answer: (content) => ({
      thread: wholeThread,
      posts: [
        { id: 71, threadId: 7, author: willow, content, createdAt: when, status: 'published' },
      ],
    }),
    page: <MessageThreadPage />,
    testId: 'post-71',
  },
  {
    where: 'an open message',
    length: 20_000,
    what: 'message',
    address: '/messages/40',
    answer: (content) => ({ message: message(40, content) }),
    page: <MessageDetailPanel messageId={40} onClose={noop} />,
    testId: 'message-detail-40',
  },
  {
    where: 'a held post',
    length: 63_206,
    what: 'post',
    address: '/staff/forum/held',
    answer: (content) => ({
      posts: [{ id: 72, content, createdAt: when, author: willow, thread, startsThread: false }],
      nextAfter: null,
    }),
    page: <StaffHeldPosts onCheckinRequired={noop} />,
    testId: 'held-post-72',
  },
  {
    where: 'a reported message',
    length: 20_000,
    what: 'message',
    address: '/staff/forum/reports',
    answer: (content) => ({
      reports: [
        {
          id: 5,
          reason: 'other',
          note: 'Please look',
          createdAt: when,
          reporter: { id: 'p-juniper', username: 'Juniper' },
          post: null,
          message: { id: 40, subject: 'Your mare', content, sender: willow },
        },
      ],
      nextAfter: null,
    }),
    page: <StaffForumReports onCheckinRequired={noop} />,
    testId: 'forum-report-5',
  },
];

describe('a long text', () => {
  it.each(places)(
    '$where opens whole with See more',
    async ({ length, what, address, answer, page, testId }) => {
      const content = story(length);
      server.use(http.get(`${api}${address}`, () => HttpResponse.json(answer(content))));
      const user = userEvent.setup();
      renderPage(page);
      const place = await screen.findByTestId(testId);
      const more = await within(place).findByRole('button', { name: `See more of this ${what}` });
      expect(place.textContent).not.toContain(ending);

      more.focus();
      await user.keyboard('{Enter}');

      expect(place.textContent?.includes(content)).toBe(true);
      expect(
        within(place).getByRole('button', { name: `See less of this ${what}` })
      ).toBeInTheDocument();
    }
  );
});

describe('a message in the list', () => {
  it('shows the start the server sent, without a second cut', () => {
    const start = `${'x'.repeat(119)}🐎`;
    renderPage(
      <MessageRow message={message(1, start)} isInbox isSelected={false} onSelect={noop} />
    );
    expect(screen.getByText(start)).toBeInTheDocument();
  });
});
