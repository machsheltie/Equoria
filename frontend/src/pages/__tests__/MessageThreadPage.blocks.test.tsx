/**
 * Muting and blocking a post's writer on the thread page (Equoria-10fyr, owner
 * ruling BF-09B-10).
 *
 * Boundary-level: the REAL page, hooks and api-client; only the network is stubbed
 * (MSW). A player may mute or block the writer of someone else's post, never their
 * own; stewards get neither (they see everyone). Doing it shows one plain line
 * (the visible change) and offers the undo. A refusal shows in words beside the
 * buttons. When the server left posts out for this player, the page says how many
 * and links to Muted & Blocked in Settings.
 *
 * Fix round 1 (orchestrator ruling on review 1, M-2/M-3/M-4/M-7): each button's
 * accessible name now carries the writer's name ("Block Starter"; was "Block"); a
 * steward's post offers neither control; a list that fails to load says so with
 * Try Again; the hidden-post note links to Settings. Absence checks match any
 * Mute/Block name, so they cannot pass vacuously on the new names.
 *
 * Equoria-sj8f3: the steward absence check now waits on an already-loaded list
 * (10fyr review-2 M-A, it could pass while the list was still loading); a list that
 * fails to load is said once quietly, not as an alert on every post (M-C); and a
 * direct link to a thread whose writer the player muted or blocked says only that it
 * is hidden, with a link to Settings (Stacey's answer Q-DESK-495 B).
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
import MessageThreadPage from '../MessageThreadPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const thread7 = `${base}/api/v1/forum/threads/7`;
const blocksUrl = `${base}/api/v1/player-blocks`;
const starterBlock = `${base}/api/v1/player-blocks/p-starter`;

const thread = {
  id: 7,
  section: 'general',
  title: 'Spring foals',
  author: { id: 'p-starter', username: 'Starter' },
  tags: [],
  isPinned: false,
  status: 'published',
  viewCount: 3,
  replyCount: 1,
  lastActivityAt: '2026-11-18T10:00:00Z',
  createdAt: '2026-11-18T09:00:00Z',
};
const theirs = {
  id: 71,
  threadId: 7,
  author: { id: 'p-starter', username: 'Starter' },
  content: 'Show me your foals',
  createdAt: '2026-11-18T09:00:00Z',
  status: 'published',
  reportedByMe: false,
};
const mine = {
  id: 72,
  threadId: 7,
  author: { id: '1', username: 'TestUser' },
  content: 'My colt',
  createdAt: '2026-11-18T09:30:00Z',
  status: 'published',
  reportedByMe: false,
};

// Any Mute/Unmute or Block/Unblock button, whoever it names.
const anyMute = /^(un)?mute\b/i;
const anyBlock = /^(un)?block\b/i;

/**
 * `knownBlockList`: the player's (empty) list of muted and blocked players is already
 * loaded, so Mute and Block would show at once with the post; an absence check then
 * cannot pass merely because the list was still loading.
 */
function renderThread(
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
        <MemoryRouter initialEntries={['/message-board/7']}>
          <Routes>
            <Route path="/message-board/:threadId" element={<MessageThreadPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('MessageThreadPage: muting and blocking a writer', () => {
  it("offers Mute and Block on someone else's post only", async () => {
    server.use(http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs, mine] })));
    renderThread();
    const other = await screen.findByTestId('post-71');
    expect(await within(other).findByRole('button', { name: 'Mute Starter' })).toBeInTheDocument();
    expect(within(other).getByRole('button', { name: 'Block Starter' })).toBeInTheDocument();
    const own = screen.getByTestId('post-72');
    expect(within(own).queryByRole('button', { name: anyMute })).toBeNull();
    expect(within(own).queryByRole('button', { name: anyBlock })).toBeNull();
  });

  it('gives a steward neither control', async () => {
    server.use(http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })));
    renderThread('moderator', { knownBlockList: true });
    const other = await screen.findByTestId('post-71');
    expect(within(other).queryByRole('button', { name: anyMute })).toBeNull();
    expect(within(other).queryByRole('button', { name: anyBlock })).toBeNull();
  });

  it("offers neither control on a steward's post, since a steward can't be muted or blocked", async () => {
    const stewardPost = {
      ...theirs,
      id: 73,
      author: { id: 'p-steward', username: 'Hollis', isSteward: true },
      content: 'Please keep it kind',
    };
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs, stewardPost] }))
    );
    renderThread();
    expect(
      await within(await screen.findByTestId('post-71')).findByRole('button', {
        name: 'Block Starter',
      })
    ).toBeInTheDocument();
    const steward = screen.getByTestId('post-73');
    expect(within(steward).queryByRole('button', { name: anyMute })).toBeNull();
    expect(within(steward).queryByRole('button', { name: anyBlock })).toBeNull();
  });

  it('says so with Try Again when the list of muted and blocked players cannot load', async () => {
    let calls = 0;
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })),
      http.get(blocksUrl, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'raw server words' }, { status: 500 })
          : HttpResponse.json({ players: [] });
      })
    );
    const user = userEvent.setup();
    renderThread();
    const post = await screen.findByTestId('post-71');
    expect(
      await within(post).findByText('Mute and Block are unavailable right now.')
    ).toBeInTheDocument();
    expect(screen.queryByText('raw server words')).toBeNull();
    await user.click(within(post).getByRole('button', { name: 'Try Again' }));
    expect(await within(post).findByRole('button', { name: 'Block Starter' })).toBeInTheDocument();
    expect(within(post).queryByText('Mute and Block are unavailable right now.')).toBeNull();
  });

  it('says it once, quietly, not as an alert on every post (10fyr review-2 M-C)', async () => {
    const second = { ...theirs, id: 74, content: 'And another thing' };
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs, second] })),
      http.get(blocksUrl, () =>
        HttpResponse.json({ success: false, message: 'raw server words' }, { status: 500 })
      )
    );
    renderThread();
    expect(
      await within(await screen.findByTestId('post-74')).findByText(
        'Mute and Block are unavailable right now.'
      )
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('alert')).toEqual([]);
  });

  it('tells a screen reader once for the whole page, then nothing once Try Again works (Equoria-z13w4)', async () => {
    const second = { ...theirs, id: 74, content: 'And another thing' };
    let calls = 0;
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs, second] })),
      http.get(blocksUrl, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'raw server words' }, { status: 500 })
          : HttpResponse.json({ players: [] });
      })
    );
    const user = userEvent.setup();
    renderThread();
    const post = await screen.findByTestId('post-74');
    await within(post).findByText('Mute and Block are unavailable right now.');
    const said = () =>
      screen
        .queryAllByRole('status')
        .filter((el) => el.textContent === 'Mute and Block are unavailable right now.');
    expect(said()).toHaveLength(1);
    expect(screen.queryAllByRole('alert')).toEqual([]);

    await user.click(within(post).getByRole('button', { name: 'Try Again' }));
    expect(await within(post).findByRole('button', { name: 'Block Starter' })).toBeInTheDocument();
    expect(said()).toEqual([]);
  });

  it('mutes the writer in one click, says so, and offers Unmute', async () => {
    let sent: unknown = null;
    let players: Array<Record<string, string>> = [];
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })),
      http.get(blocksUrl, () => HttpResponse.json({ players })),
      http.put(starterBlock, async ({ request }) => {
        sent = await request.json();
        players = [
          { userId: 'p-starter', username: 'Starter', kind: 'mute', since: '2026-12-07T10:00:00Z' },
        ];
        return HttpResponse.json({ userId: 'p-starter', kind: 'mute' });
      })
    );
    const user = userEvent.setup();
    renderThread();
    const post = await screen.findByTestId('post-71');
    await user.click(await within(post).findByRole('button', { name: 'Mute Starter' }));

    expect(
      await within(post).findByText('You muted Starter. Their posts are hidden from you.')
    ).toBeInTheDocument();
    expect(sent).toEqual({ kind: 'mute' });
    expect(within(post).getByRole('button', { name: 'Unmute Starter' })).toBeInTheDocument();
    expect(within(post).getByRole('button', { name: 'Block Starter' })).toBeInTheDocument();
  });

  it('blocks the writer and offers Unblock, which clears it', async () => {
    let players: Array<Record<string, string>> = [];
    let cleared = false;
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })),
      http.get(blocksUrl, () => HttpResponse.json({ players })),
      http.put(starterBlock, () => {
        players = [
          {
            userId: 'p-starter',
            username: 'Starter',
            kind: 'block',
            since: '2026-12-07T10:00:00Z',
          },
        ];
        return HttpResponse.json({ userId: 'p-starter', kind: 'block' });
      }),
      http.delete(starterBlock, () => {
        cleared = true;
        players = [];
        return HttpResponse.json({ userId: 'p-starter', kind: null });
      })
    );
    const user = userEvent.setup();
    renderThread();
    const post = await screen.findByTestId('post-71');
    await user.click(await within(post).findByRole('button', { name: 'Block Starter' }));
    expect(
      await within(post).findByText(
        'You blocked Starter. Their posts are hidden and their messages will not reach you.'
      )
    ).toBeInTheDocument();

    await user.click(within(post).getByRole('button', { name: 'Unblock Starter' }));
    expect(await within(post).findByRole('button', { name: 'Mute Starter' })).toBeInTheDocument();
    expect(cleared).toBe(true);
    expect(within(post).queryByText(/You blocked Starter/)).toBeNull();
  });

  it('says in words when the writer is a steward, never the server text', async () => {
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })),
      http.put(starterBlock, () =>
        HttpResponse.json(
          { success: false, code: 'playerBlockStaff', message: 'raw server words' },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    renderThread();
    const post = await screen.findByTestId('post-71');
    await user.click(await within(post).findByRole('button', { name: 'Block Starter' }));
    expect(
      await within(post).findByText('Stewards cannot be blocked or muted.')
    ).toBeInTheDocument();
    expect(screen.queryByText('raw server words')).toBeNull();
  });

  it('says how many posts are hidden from this player', async () => {
    server.use(
      http.get(thread7, () => HttpResponse.json({ thread, posts: [mine], hiddenPostCount: 2 }))
    );
    renderThread();
    const note = await screen.findByTestId('hidden-post-note');
    expect(note).toHaveTextContent(
      '2 posts are hidden because you muted or blocked their writers.'
    );
    expect(within(note).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings?section=blocked'
    );
  });

  it('a direct link to a thread whose writer the player muted or blocked says it is hidden (Q-DESK-495 B)', async () => {
    let replies = 0;
    server.use(
      http.get(thread7, () => HttpResponse.json({ success: true, data: { threadHidden: true } })),
      http.post(`${thread7}/posts`, () => {
        replies += 1;
        return HttpResponse.json({ success: true, data: { post: mine } }, { status: 201 });
      })
    );
    renderThread();
    const note = await screen.findByTestId('hidden-thread-note');
    expect(note).toHaveTextContent(
      'This thread is hidden because you muted or blocked its writer.'
    );
    expect(within(note).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings?section=blocked'
    );
    expect(screen.queryByText('Thread not found')).toBeNull();
    expect(screen.queryByText('Could not load thread')).toBeNull();
    expect(screen.queryByTestId('reply-box')).toBeNull();
    expect(replies).toBe(0);
  });

  it('says nothing about hidden posts when none are hidden', async () => {
    server.use(http.get(thread7, () => HttpResponse.json({ thread, posts: [theirs] })));
    renderThread();
    await screen.findByTestId('post-71');
    expect(screen.queryByTestId('hidden-post-note')).toBeNull();
  });
});
