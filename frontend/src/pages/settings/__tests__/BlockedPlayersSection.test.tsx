/**
 * BlockedPlayersSection: the players this player muted or blocked, each with a
 * one-click undo (Equoria-10fyr, owner ruling BF-09B-10).
 *
 * The real section, hooks and api-client; MSW stubs the HTTP boundary. Loading,
 * error (with a working Try Again), empty and the list are four distinct states.
 *
 * Fix round 1 (orchestrator ruling on review 1, M-2): each undo button's accessible
 * name now carries the player's name ("Unmute Willow"; was "Unmute").
 *
 * Equoria-sj8f3 (Stacey's answers Q-DESK-488..491, 2026-12-07): the explainer says a
 * block works both ways and stops messages both ways; only a mute goes untold.
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { BlockedPlayersSection } from '../BlockedPlayersSection';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const blocksUrl = `${base}/api/v1/player-blocks`;

const muted = { userId: 'p-1', username: 'Willow', kind: 'mute', since: '2026-12-07T09:00:00Z' };
const blocked = {
  userId: 'p-2',
  username: 'Bramble',
  kind: 'block',
  since: '2026-12-06T09:00:00Z',
};

function renderSection() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <BlockedPlayersSection />
    </QueryClientProvider>
  );
}

describe('BlockedPlayersSection', () => {
  afterEach(() => void vi.useRealTimers());

  it('names each row by the player and the kind as two words (Equoria-r4j5y)', async () => {
    server.use(http.get(blocksUrl, () => HttpResponse.json({ players: [muted, blocked] })));
    renderSection();
    expect(await screen.findByTestId('blocked-player-p-1')).toHaveAccessibleName('Willow Muted');
    expect(screen.getByTestId('blocked-player-p-2')).toHaveAccessibleName('Bramble Blocked');
  });

  it('stops waiting for a list that is never read again after an undo (Equoria-r4j5y)', async () => {
    let cleared = false;
    server.use(
      http.get(blocksUrl, async () => {
        if (cleared) await delay('infinite');
        return HttpResponse.json({ players: [muted, blocked] });
      }),
      http.delete(`${blocksUrl}/p-2`, () => {
        cleared = true;
        return HttpResponse.json({ userId: 'p-2', kind: null });
      })
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderSection();
    await user.click(await screen.findByRole('button', { name: 'Unblock Bramble' }));
    const other = screen.getByRole('button', { name: 'Unmute Willow' });
    expect(other).toBeDisabled();

    await act(() => vi.advanceTimersByTimeAsync(20_000));

    expect(other).toBeEnabled();
    // The server answered the Unblock, so the row is not left saying Blocked.
    expect(screen.queryByTestId('blocked-player-p-2')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a list that answers after the wait was given up (Equoria-r4j5y)', async () => {
    let cleared = false;
    let answer = () => {};
    const late = new Promise<void>((resolve) => (answer = resolve));
    const newcomer = { ...muted, userId: 'p-3', username: 'Clover' };
    server.use(
      http.get(blocksUrl, async () => {
        if (!cleared) return HttpResponse.json({ players: [muted, blocked] });
        await late;
        return HttpResponse.json({ players: [muted, newcomer] });
      }),
      http.delete(`${blocksUrl}/p-2`, () => {
        cleared = true;
        return HttpResponse.json({ userId: 'p-2', kind: null });
      })
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderSection();
    await user.click(await screen.findByRole('button', { name: 'Unblock Bramble' }));
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.queryByTestId('blocked-player-p-3')).toBeNull();

    answer();

    expect(await screen.findByTestId('blocked-player-p-3')).toHaveTextContent('Clover');
  });

  it('explains that a block works both ways and only a mute goes untold', async () => {
    server.use(http.get(blocksUrl, () => HttpResponse.json({ players: [] })));
    renderSection();
    const section = await screen.findByTestId('settings-blocked');
    expect(section).toHaveTextContent(
      "Muting hides a player's forum threads and posts from you, and they are never told."
    );
    expect(section).toHaveTextContent(
      "Blocking works both ways: neither of you sees the other's forum threads and posts, and neither of you can message the other."
    );
    expect(section).not.toHaveTextContent('their new messages will not reach you');
  });

  it('lists each muted or blocked player with the matching undo, and undoes one', async () => {
    let players = [muted, blocked];
    let clearedId: string | null = null;
    server.use(
      http.get(blocksUrl, () => HttpResponse.json({ players })),
      http.delete(`${blocksUrl}/:userId`, ({ params }) => {
        clearedId = String(params.userId);
        players = players.filter((p) => p.userId !== clearedId);
        return HttpResponse.json({ userId: clearedId, kind: null });
      })
    );
    const user = userEvent.setup();
    renderSection();

    const willow = await screen.findByTestId('blocked-player-p-1');
    expect(willow).toHaveTextContent('Willow');
    expect(willow).toHaveTextContent('Muted');
    expect(within(willow).getByRole('button', { name: 'Unmute Willow' })).toBeInTheDocument();
    const bramble = screen.getByTestId('blocked-player-p-2');
    expect(bramble).toHaveTextContent('Blocked');

    await user.click(within(bramble).getByRole('button', { name: 'Unblock Bramble' }));
    expect(clearedId).toBe('p-2');
    expect(await screen.findByTestId('blocked-player-p-1')).toBeInTheDocument();
    await screen.findByText('Willow');
    expect(screen.queryByTestId('blocked-player-p-2')).toBeNull();
  });

  it('says plainly when nobody is muted or blocked', async () => {
    server.use(http.get(blocksUrl, () => HttpResponse.json({ players: [] })));
    renderSection();
    expect(await screen.findByText('You have not muted or blocked anyone.')).toBeInTheDocument();
  });

  it('shows an error with a Try Again that refetches, never an empty list', async () => {
    let calls = 0;
    server.use(
      http.get(blocksUrl, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : HttpResponse.json({ players: [muted] });
      })
    );
    const user = userEvent.setup();
    renderSection();
    expect(await screen.findByText('Could not load your list')).toBeInTheDocument();
    expect(screen.queryByText('You have not muted or blocked anyone.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByTestId('blocked-player-p-1')).toBeInTheDocument();
  });
});
