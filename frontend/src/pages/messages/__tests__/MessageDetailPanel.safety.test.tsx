/**
 * Reporting a direct message, and muting or blocking its writer, from the open
 * message (Equoria-10fyr, owner ruling BF-09B-10).
 *
 * The real panel, hooks and api-client; MSW stubs the HTTP boundary. A player may
 * report a message they received (the q382 reasons; Other needs a note), never one
 * they sent; the message then says it was reported. Mute and Block sit beside it
 * for the other player; a steward gets neither.
 *
 * Fix round 1 (orchestrator ruling on review 1, M-2/M-3): each button's accessible
 * name now carries the other player's name ("Block Rider"; was "Block"), and a
 * message to or from a steward offers neither control. Absence checks match any
 * Mute/Block name, so they cannot pass vacuously on the new names.
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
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

// Any Mute/Unmute or Block/Unblock button, whoever it names.
const anyMute = /^(un)?mute\b/i;
const anyBlock = /^(un)?block\b/i;

/**
 * `knownBlockList`: the player's (empty) list of muted and blocked players is
 * already loaded, so Mute and Block would show at once with the message; an
 * absence check then cannot pass merely because the list was still loading.
 */
function renderPanel(
  role: 'user' | 'moderator' = 'user',
  { knownBlockList = false }: { knownBlockList?: boolean } = {}
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (knownBlockList) qc.setQueryData(['player-blocks'], { players: [] });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ id: '1', role }}>
        <MemoryRouter>
          <MessageDetailPanel messageId={40} onClose={() => undefined} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('MessageDetailPanel: report, mute and block', () => {
  afterEach(() => void vi.useRealTimers());

  it('stops waiting for a list that is never read again after Unblock (Equoria-r4j5y)', async () => {
    let cleared = false;
    server.use(
      http.get(message40, () => HttpResponse.json({ message: received })),
      http.get(`${base}/api/v1/player-blocks`, async () => {
        if (cleared) await delay('infinite');
        return HttpResponse.json({
          players: [
            { userId: 'p-rider', username: 'Rider', kind: 'block', since: '2026-12-07T10:00:00Z' },
          ],
        });
      }),
      http.delete(`${base}/api/v1/player-blocks/p-rider`, () => {
        cleared = true;
        return HttpResponse.json({ userId: 'p-rider', kind: null });
      })
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPanel();
    const unblock = await screen.findByRole('button', { name: 'Unblock Rider' });
    await user.click(unblock);
    expect(unblock).toBeDisabled();

    await act(() => vi.advanceTimersByTimeAsync(20_000));

    expect(screen.getByRole('button', { name: 'Block Rider' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Mute Rider' })).toBeEnabled();
    // The server answered the Unblock, so nothing goes on saying they are blocked.
    expect(screen.queryByText(/^You blocked Rider/)).toBeNull();
  });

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
    expect(await within(panel).findByRole('button', { name: 'Block Rider' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Mute Rider' })).toBeInTheDocument();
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
    await user.click(await within(panel).findByRole('button', { name: 'Block Rider' }));
    expect(
      await within(panel).findByText(
        'You blocked Rider. Their posts are hidden and their messages will not reach you.'
      )
    ).toBeInTheDocument();
  });

  it('tells a screen reader once, without an alert, when Mute and Block cannot load (Equoria-z13w4)', async () => {
    server.use(
      http.get(message40, () => HttpResponse.json({ message: received })),
      http.get(`${base}/api/v1/player-blocks`, () =>
        HttpResponse.json({ success: false, message: 'raw server words' }, { status: 500 })
      )
    );
    renderPanel();
    const controls = await screen.findByTestId('player-safety-p-rider');
    expect(
      await within(controls).findByText('Mute and Block are unavailable right now.')
    ).toBeInTheDocument();
    expect(within(controls).getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    const said = screen
      .queryAllByRole('status')
      .filter((el) => el.textContent === 'Mute and Block are unavailable right now.');
    expect(said).toHaveLength(1);
    expect(screen.queryAllByRole('alert')).toEqual([]);
    expect(screen.queryByText('raw server words')).toBeNull();
  });

  it('gives a steward Report on a received message but no Mute or Block', async () => {
    server.use(http.get(message40, () => HttpResponse.json({ message: received })));
    // Equoria-sj8f3 (10fyr review-2 M-A): an already-loaded list, so the absence
    // check below cannot pass merely because the list was still loading.
    renderPanel('moderator', { knownBlockList: true });
    const panel = await screen.findByTestId('message-detail-40');
    expect(await within(panel).findByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: anyBlock })).toBeNull();
    expect(within(panel).queryByRole('button', { name: anyMute })).toBeNull();
  });

  it("offers a player Report but no Mute or Block on a steward's message", async () => {
    const fromSteward = {
      ...received,
      senderId: 'p-steward',
      sender: { id: 'p-steward', username: 'Hollis', isSteward: true },
      recipient: { id: '1', username: 'TestUser', isSteward: false },
    };
    server.use(http.get(message40, () => HttpResponse.json({ message: fromSteward })));
    renderPanel('user', { knownBlockList: true });
    const panel = await screen.findByTestId('message-detail-40');
    expect(await within(panel).findByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: anyBlock })).toBeNull();
    expect(within(panel).queryByRole('button', { name: anyMute })).toBeNull();
  });

  it('offers no Mute or Block on a message the player sent to a steward', async () => {
    const toSteward = {
      ...sent,
      recipientId: 'p-steward',
      sender: { id: '1', username: 'TestUser', isSteward: false },
      recipient: { id: 'p-steward', username: 'Hollis', isSteward: true },
    };
    server.use(http.get(message40, () => HttpResponse.json({ message: toSteward })));
    renderPanel('user', { knownBlockList: true });
    const panel = await screen.findByTestId('message-detail-40');
    expect(await within(panel).findByText('Sell her to me or else')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: anyBlock })).toBeNull();
    expect(within(panel).queryByRole('button', { name: anyMute })).toBeNull();
  });
});
