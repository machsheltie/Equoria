/**
 * StaffForumReports: direct messages players have reported share the q382 queue
 * with forum posts (Equoria-10fyr, owner ruling BF-09B-10). A message report shows
 * who reported a message from whom, why, and only that message; Mark resolved sends
 * the decision like any report.
 *
 * The real hooks over the real apiClient; MSW stubs the HTTP boundary.
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import StaffForumReports from '../StaffForumReports';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const reportsUrl = `${base}/api/v1/staff/forum/reports`;

const postReport = {
  id: 5,
  reason: 'rudeOrBullying',
  note: null,
  createdAt: '2026-12-07T09:00:00Z',
  reporter: { id: 'p-1', username: 'Willow' },
  post: {
    id: 71,
    content: 'You ride like a sack of oats',
    status: 'published',
    author: { id: 'p-2', username: 'Bramble' },
    thread: { id: 7, title: 'Spring foals' },
  },
  message: null,
};
const messageReport = {
  id: 6,
  reason: 'other',
  note: 'Threatening me',
  createdAt: '2026-12-07T09:30:00Z',
  reporter: { id: 'p-1', username: 'Willow' },
  post: null,
  message: {
    id: 40,
    subject: 'Your mare',
    content: 'Sell her to me or else',
    createdAt: '2026-12-07T09:20:00Z',
    sender: { id: 'p-3', username: 'Thistle' },
  },
};

describe('StaffForumReports: reported messages', () => {
  let queryClient: QueryClient;
  let waiting: Array<typeof postReport | typeof messageReport>;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    waiting = [postReport, messageReport];
    server.use(
      http.get(reportsUrl, () => HttpResponse.json({ reports: waiting, nextAfter: null }))
    );
  });

  const renderIt = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <StaffForumReports onCheckinRequired={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('lists a message report beside post reports with its sender, reason, note and words', async () => {
    renderIt();
    expect(await screen.findByTestId('forum-report-5')).toHaveTextContent(
      "Willow reported Bramble's post in Spring foals"
    );
    const row = screen.getByTestId('forum-report-6');
    expect(row).toHaveTextContent('Willow reported a message from Thistle titled “Your mare”');
    expect(row).toHaveTextContent('Other');
    expect(row).toHaveTextContent('Threatening me');
    expect(row).toHaveTextContent('Sell her to me or else');
    expect(within(row).queryByRole('link')).toBeNull();
  });

  it('resolves a message report and it leaves the list', async () => {
    let decided: string | null = null;
    server.use(
      http.post(`${reportsUrl}/6/resolve`, () => {
        decided = 'resolve';
        waiting = [postReport];
        return HttpResponse.json({ id: 6, status: 'resolved' });
      })
    );
    const user = userEvent.setup();
    renderIt();
    const row = await screen.findByTestId('forum-report-6');
    await user.click(within(row).getByRole('button', { name: 'Mark resolved' }));
    await waitFor(() => expect(screen.queryByTestId('forum-report-6')).toBeNull());
    expect(decided).toBe('resolve');
    expect(screen.getByTestId('forum-report-5')).toBeInTheDocument();
  });
});
