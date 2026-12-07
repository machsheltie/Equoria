/**
 * Reporting a direct message, and muting or blocking its writer, from the open
 * message (Equoria-10fyr, owner ruling BF-09B-10).
 *
 * The real panel, hooks and api-client; MSW stubs the HTTP boundary. A player may
 * report a message they received (the q382 reasons; Other needs a note), never one
 * they sent; the message then says it was reported. Mute and Block sit beside it
 * for the other player; a steward gets neither.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { MessageDetailPanel } from '../MessageDetailPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const message40 = `${base}/api/v1/messages/40`;
const report40 = `${base}/api/v1/messages/40/report`;

const received = {
  id: 40,
  senderId: 'p-rider',
  sender: { id: 'p-rider', username: 'Rider' },
  recipientId: '1',
  recipient: { id: '1', username: 'TestUser' },
  subject: 'Your mare',
  content: 'Sell her to me or else',
  isRead: false,
  createdAt: '2026-12-07T09:00:00Z',
  reportedByMe: false,
};
const sent = {
  ...received,
  senderId: '1',
  sender: { id: '1', username: 'TestUser' },
  recipientId: 'p-rider',
  recipient: { id: 'p-rider', username: 'Rider' },
};

function renderPanel(role: 'user' | 'moderator' = 'user') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ id: 1, role }}>
        <MemoryRouter>
          <MessageDetailPanel messageId={40} onClose={() => undefined} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('MessageDetailPanel: report, mute and block', () => {
  it('reports a received message for a reason; the message then says it was reported', async () => {
    let body: unknown = null;
    let current = received;
    server.use(
      http.get(message40, () => HttpResponse.json({ message: current })),
      http.post(report40, async ({ request }) => {
        body = await request.json();
        current = { ...received, reportedByMe: true };
        return HttpResponse.json({ messageId: 40, reportedByMe: true }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderPanel();
    const panel = await screen.findByTestId('message-detail-40');
    await user.click(await within(panel).findByRole('button', { name: 'Report' }));
    const reasons = within(panel).getByRole('group', {
      name: 'Why are you reporting this message?',
    });
    await user.click(within(reasons).getByRole('radio', { name: 'Rude or bullying' }));
    await user.click(within(panel).getByRole('button', { name: 'Send report' }));

    expect(
      await within(panel).findByText('Reported. A moderator will take a look.')
    ).toBeInTheDocument();
    expect(body).toEqual({ reason: 'rudeOrBullying' });
  });

  it('shows an already reported message as reported, with no Report button', async () => {
    server.use(
      http.get(message40, () => HttpResponse.json({ message: { ...received, reportedByMe: true } }))
    );
    renderPanel();
    const panel = await screen.findByTestId('message-detail-40');
    expect(
      await within(panel).findByText('Reported. A moderator will take a look.')
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Report' })).toBeNull();
  });

  it('says so in words when the message is no longer there', async () => {
    server.use(
      http.get(message40, () => HttpResponse.json({ message: received })),
      http.post(report40, () =>
        HttpResponse.json(
          { success: false, code: 'messageReportMessage', message: 'raw server words' },
          { status: 404 }
        )
      )
    );
    const user = userEvent.setup();
    renderPanel();
    const panel = await screen.findByTestId('message-detail-40');
    await user.click(await within(panel).findByRole('button', { name: 'Report' }));
    await user.click(within(panel).getByRole('radio', { name: 'Spam or selling' }));
    await user.click(within(panel).getByRole('button', { name: 'Send report' }));
    expect(await within(panel).findByText('This message is no longer here.')).toBeInTheDocument();
    expect(screen.queryByText('raw server words')).toBeNull();
  });

  it('offers no Report on a message the player sent, but Mute and Block for the other player', async () => {
    server.use(http.get(message40, () => HttpResponse.json({ message: sent })));
    renderPanel();
    const panel = await screen.findByTestId('message-detail-40');
    expect(await within(panel).findByRole('button', { name: 'Block' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Mute' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Report' })).toBeNull();
  });

  it('blocks the writer of a received message in one click', async () => {
    let players: Array<Record<string, string>> = [];
    server.use(
      http.get(message40, () => HttpResponse.json({ message: received })),
      http.get(`${base}/api/v1/player-blocks`, () => HttpResponse.json({ players })),
      http.put(`${base}/api/v1/player-blocks/p-rider`, () => {
        players = [
          { userId: 'p-rider', username: 'Rider', kind: 'block', since: '2026-12-07T10:00:00Z' },
        ];
        return HttpResponse.json({ userId: 'p-rider', kind: 'block' });
      })
    );
    const user = userEvent.setup();
    renderPanel();
    const panel = await screen.findByTestId('message-detail-40');
    await user.click(await within(panel).findByRole('button', { name: 'Block' }));
    expect(
      await within(panel).findByText(
        'You blocked Rider. Their posts are hidden and their messages will not reach you.'
      )
    ).toBeInTheDocument();
  });

  it('gives a steward Report on a received message but no Mute or Block', async () => {
    server.use(http.get(message40, () => HttpResponse.json({ message: received })));
    renderPanel('moderator');
    const panel = await screen.findByTestId('message-detail-40');
    expect(await within(panel).findByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Block' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Mute' })).toBeNull();
  });
});
