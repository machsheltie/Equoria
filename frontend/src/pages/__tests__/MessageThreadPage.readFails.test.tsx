/**
 * The thread page when a read fails (Equoria-1g867): posts already loaded, and anything being
 * written among them, stay with words and a Try Again; a thread that is gone stays away until a
 * read succeeds; a first load that fails has its Retry. The real page, hooks and api-client; MSW
 * stubs the HTTP boundary with a small thread server of three posts a page.
 */

import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import MessageThreadPage from '../MessageThreadPage';

const api = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api/v1`;
const thread7 = `${api}/forum/threads/7`;
const pageSize = 3;
const when = '2026-12-29T10:00:00Z';
const willow = { id: 'p-willow', username: 'Willow' };
const thread = {
  id: 7,
  section: 'general',
  title: 'Winter stories',
  author: willow,
  tags: [],
  isPinned: false,
  status: 'published',
  viewCount: 1,
  replyCount: 0,
  lastActivityAt: when,
  createdAt: when,
};
const postOf = (id: number) => ({
  id,
  threadId: 7,
  author: willow,
  content: `Story ${id}`,
  createdAt: when,
  status: 'published',
  reportedByMe: false,
});

/** The thread's post ids on the "server", and the queries it was asked. */
let stored: number[];
let asked: string[];
/** Answers a request instead of the thread, while it gives something. */
let instead: (query: URLSearchParams) => Response | undefined | Promise<Response | undefined>;

function pageFor(query: URLSearchParams) {
  const number = (name: string) => Number(query.get(name));
  const newest = stored.slice(-pageSize);
  if (query.has('cursor')) return stored.filter((id) => id > number('cursor')).slice(0, pageSize);
  if (query.has('before')) return stored.filter((id) => id < number('before')).slice(-pageSize);
  if (query.has('post')) {
    const from = stored.filter((id) => id >= number('post')).slice(0, pageSize);
    return from.length > 0 ? from : newest;
  }
  return query.get('at') === 'newest' ? newest : stored.slice(0, pageSize);
}

const answer = (query: URLSearchParams) => answerOf(pageFor(query));

function answerOf(shown: number[]) {
  const hasMore = shown.at(-1) !== stored.at(-1);
  const hasPrevious = shown[0] !== stored[0];
  return HttpResponse.json({
    thread,
    posts: shown.map(postOf),
    postCount: stored.length,
    hiddenPostCount: 0,
    horseCard: null,
    pageInfo: {
      hasMore,
      nextCursor: hasMore ? String(shown.at(-1)) : null,
      hasPrevious,
      previousCursor: hasPrevious ? String(shown[0]) : null,
    },
  });
}

const emptyPage = (pageInfo: object) =>
  HttpResponse.json({ thread, posts: [], postCount: stored.length, horseCard: null, pageInfo });
const broken = () => HttpResponse.json({ message: 'boom' }, { status: 500 });

beforeEach(() => {
  stored = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  asked = [];
  instead = () => undefined;
  server.use(
    http.get(thread7, async ({ request }) => {
      const query = new URL(request.url).searchParams;
      asked.push(query.toString());
      return (await instead(query)) ?? answer(query);
    }),
    http.post(`${thread7}/posts`, () => {
      const id = stored.at(-1)! + 1;
      stored.push(id);
      return HttpResponse.json({ post: postOf(id) }, { status: 201 });
    })
  );
});

function within7(
  router: (routes: React.ReactNode) => React.ReactElement,
  role: 'user' | 'moderator'
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider userOverrides={{ id: '1', role }}>
        {router(<Route path="/message-board/:threadId" element={<MessageThreadPage />} />)}
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { ...view, queryClient };
}

const open = (address = '', role: 'user' | 'moderator' = 'user', state?: unknown) =>
  within7(
    (routes) => (
      <MemoryRouter initialEntries={[{ pathname: '/message-board/7', search: address, state }]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    ),
    role
  ).queryClient;

const shownIds = () =>
  screen.queryAllByText(/^Story \d+$/).map((text) => Number(text.textContent!.slice(6)));
const shows = (...ids: number[]) => waitFor(() => expect(shownIds()).toEqual(ids));
const placeOn = (id: number) =>
  waitFor(() => expect(screen.getByTestId(`post-${id}`)).toHaveFocus());
const more = () => screen.queryByRole('button', { name: 'Show more replies' });
const earlier = () => screen.queryByRole('button', { name: 'Show earlier replies' });
const toNewest = () => screen.queryByRole('link', { name: 'Go to the newest replies' });
const readAgain = (queryClient: QueryClient) =>
  act(() => queryClient.invalidateQueries({ queryKey: ['forum', 'thread', 7] }));

async function pressByKeyboard(control: HTMLElement | null) {
  act(() => control!.focus());
  await userEvent.setup().keyboard('{Enter}');
}

describe('MessageThreadPage: a read again that fails, and a thread that is gone', () => {
  const outOfDate = () => screen.queryByText(/^This list may be out of date\. \S/);
  const tryAgain = () =>
    within(screen.getByTestId('thread-reload')).getByRole('button', { name: 'Try Again' });
  const isOutOfDate = () => waitFor(() => expect(outOfDate()).toBeInTheDocument());
  const couldNotLoad = () => screen.findByText('Could not load thread');
  const retry = () => screen.getByRole('button', { name: 'Retry' });
  const note = () => screen.queryByLabelText(/What is wrong/);
  const gone = () => HttpResponse.json({ message: 'Thread not found' }, { status: 404 });
  const settled = (queryClient: QueryClient) =>
    waitFor(() => expect(queryClient.isFetching()).toBe(0));

  /** Blocking Willow works, and from then on the server leaves their posts out. */
  function blockingWorks() {
    let players: object[] = [];
    server.use(
      http.get(`${api}/player-blocks`, () => HttpResponse.json({ players })),
      http.put(`${api}/player-blocks/p-willow`, () => {
        players = [{ userId: 'p-willow', username: 'Willow', kind: 'block', since: when }];
        return HttpResponse.json({ userId: 'p-willow', kind: 'block' });
      })
    );
  }
  const blockWillow = async () =>
    userEvent
      .setup()
      .click(
        await within(screen.getByTestId('post-2')).findByRole('button', { name: 'Block Willow' })
      );
  const withoutWillow = () =>
    emptyPage({ hasMore: false, nextCursor: null, hasPrevious: false, previousCursor: null });

  async function beginReport(id: number) {
    const user = userEvent.setup();
    const post = within(screen.getByTestId(`post-${id}`));
    await user.click(post.getByRole('button', { name: 'Report' }));
    await user.click(post.getByRole('radio', { name: 'Other' }));
    await user.type(note()!, 'Unkind words');
  }
  async function sendReply() {
    const user = userEvent.setup();
    await user.type(screen.getByTestId('reply-input'), 'Mine too');
    await user.click(screen.getByTestId('submit-reply'));
  }

  it('says the posts may be old when the read after a block fails, and reads them at Try Again', async () => {
    blockingWorks();
    open();
    await shows(1, 2, 3);
    await beginReport(1);
    instead = () => HttpResponse.json({ message: 'raw server words' }, { status: 429 });
    await blockWillow();
    await isOutOfDate();
    expect(outOfDate()).toHaveTextContent(/too many requests/);
    expect(screen.queryByText('raw server words')).toBeNull();
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(note()).toHaveValue('Unkind words');
    instead = withoutWillow;
    await pressByKeyboard(tryAgain());
    await shows();
    await waitFor(() => expect(outOfDate()).toBeNull());
  });

  it('says so when the read after a steward removed a post fails', async () => {
    server.use(
      http.post(`${api}/staff/forum/posts/2/remove`, () => HttpResponse.json({ removed: 'post' }))
    );
    const user = userEvent.setup();
    open('', 'moderator');
    await shows(1, 2, 3);
    const post = within(screen.getByTestId('post-2'));
    await user.click(post.getByRole('button', { name: 'Moderate' }));
    await user.type(post.getByLabelText(/Reason/), 'Rude');
    instead = broken;
    await user.click(post.getByRole('button', { name: 'Remove post' }));
    await isOutOfDate();
    expect(post.getByLabelText(/Reason/)).toHaveValue('Rude');
    stored = stored.filter((id) => id !== 2);
    instead = () => undefined;
    await user.click(tryAgain());
    await shows(1, 3, 4);
    await waitFor(() => expect(outOfDate()).toBeNull());
  });

  it('keeps the keyboard in place through Try Again, and says a second failure too', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    const first = outOfDate();
    instead = async () => {
      await delay(50);
      return broken();
    };
    await pressByKeyboard(tryAgain());
    expect(screen.getByRole('button', { name: 'Trying Again...' })).toHaveFocus();
    expect(outOfDate()).toBeInTheDocument();
    await waitFor(() => expect(outOfDate()).not.toBe(first));
    await waitFor(() => expect(tryAgain()).toHaveFocus());
    instead = () => undefined;
    await userEvent.setup().keyboard('{Enter}');
    await waitFor(() => expect(outOfDate()).toBeNull());
    await placeOn(1);
  });

  it('puts the keyboard on a post that is still there when that read took some away', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    stored = stored.filter((id) => id !== 1);
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    await shows(2, 3, 4);
    await placeOn(2);
  });

  it('keeps saying so while more replies are read, until the posts themselves are', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    await pressByKeyboard(more());
    expect(await screen.findByText(/^More replies didn't load\./)).toBeInTheDocument();
    expect(outOfDate()).toBeInTheDocument();
    instead = () => undefined;
    await pressByKeyboard(more());
    await shows(1, 2, 3, 4, 5, 6);
    expect(outOfDate()).toBeInTheDocument();
    await readAgain(queryClient);
    await waitFor(() => expect(outOfDate()).toBeNull());
    await shows(1, 2, 3, 4, 5, 6);
  });

  it('does not say so of another part of the thread, which was read well', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    instead = () => undefined;
    await pressByKeyboard(toNewest());
    await shows(8, 9, 10);
    expect(outOfDate()).toBeNull();
  });

  it('finishes the read after a block when more replies are asked for meanwhile', async () => {
    blockingWorks();
    open();
    await shows(1, 2, 3);
    const before = asked.length;
    instead = async (query) => {
      if (query.has('cursor')) return undefined;
      await delay(100);
      return answerOf([4, 5, 6]);
    };
    await blockWillow();
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    await pressByKeyboard(more());
    expect(more()).toHaveAttribute('aria-busy', 'true');
    await shows(4, 5, 6, 7, 8, 9);
  });

  it.each([
    { how: 'the server fails', next: broken },
    { how: 'the connection is down', next: () => HttpResponse.error() },
    {
      how: 'there are too many requests',
      next: () => HttpResponse.json({ message: 'slow' }, { status: 429 }),
    },
  ])(
    'keeps a gone thread away when $how at the next read, until one succeeds',
    async ({ next }) => {
      const queryClient = open();
      await shows(1, 2, 3);
      instead = gone;
      await readAgain(queryClient);
      await couldNotLoad();
      expect(shownIds()).toEqual([]);
      const isAway = async () => {
        await settled(queryClient);
        expect(shownIds()).toEqual([]);
        await couldNotLoad();
        expect(screen.queryByText('Winter stories')).toBeNull();
        expect(screen.queryByTestId('reply-box')).toBeNull();
        expect(outOfDate()).toBeNull();
      };
      instead = next;
      await userEvent.setup().click(retry());
      await isAway();
      await readAgain(queryClient);
      await isAway();
      instead = () => undefined;
      await userEvent.setup().click(retry());
      await shows(1, 2, 3);
    }
  );

  it.each([
    { way: 'more', button: more },
    { way: 'earlier', button: earlier },
  ])(
    'takes the posts away at once when $way replies say the thread is gone',
    async ({ button }) => {
      open('?post=5');
      await shows(5, 6, 7);
      instead = gone;
      await pressByKeyboard(button());
      await couldNotLoad();
      expect(shownIds()).toEqual([]);
      expect(screen.queryByTestId('reply-box')).toBeNull();
      instead = () => undefined;
      await userEvent.setup().click(retry());
      await shows(5, 6, 7);
    }
  );

  it('does not bring a gone thread back from a part of it seen before', async () => {
    window.history.pushState(null, '', '/message-board/7');
    within7(
      (routes) => (
        <BrowserRouter>
          <Routes>{routes}</Routes>
        </BrowserRouter>
      ),
      'user'
    );
    await shows(1, 2, 3);
    await pressByKeyboard(toNewest());
    await shows(8, 9, 10);
    instead = gone;
    await pressByKeyboard(earlier());
    await couldNotLoad();
    instead = broken;
    act(() => window.history.back());
    await waitFor(() => expect(window.location.search).toBe(''));
    await couldNotLoad();
    expect(shownIds()).toEqual([]);
  });

  it('keeps an open report when the read after a reply fails, also once it is read', async () => {
    open();
    await shows(1, 2, 3);
    await beginReport(2);
    instead = broken;
    await sendReply();
    await isOutOfDate();
    expect(screen.getByTestId('reply-input')).toHaveValue('');
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(note()).toHaveValue('Unkind words');
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    expect(await screen.findByText('11 posts · General')).toBeInTheDocument();
    await waitFor(() => expect(outOfDate()).toBeNull());
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(note()).toHaveValue('Unkind words');
    expect(asked.some((query) => query.includes('newest'))).toBe(false);
  });

  it('goes to the reply once the thread is read when nothing else is being written', async () => {
    open();
    await shows(1, 2, 3);
    instead = broken;
    await sendReply();
    await isOutOfDate();
    expect(shownIds()).toEqual([1, 2, 3]);
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    await shows(9, 10, 11);
    await placeOn(11);
  });

  const hidden = () => HttpResponse.json({ threadHidden: true });
  const hiddenNote = () => screen.queryByTestId('hidden-thread-note');

  it('says a hidden thread may have changed when the read again fails, and opens it at Try Again', async () => {
    instead = hidden;
    const queryClient = open();
    await waitFor(() => expect(hiddenNote()).toBeInTheDocument());
    expect(outOfDate()).toBeNull();
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    expect(hiddenNote()).toBeInTheDocument();
    instead = hidden;
    await pressByKeyboard(tryAgain());
    await waitFor(() => expect(outOfDate()).toBeNull());
    await waitFor(() => expect(hiddenNote()).toHaveFocus());
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    await shows(1, 2, 3);
    await waitFor(() => expect(outOfDate()).toBeNull());
    expect(hiddenNote()).toBeNull();
    await placeOn(1);
  });

  it('finishes a second read that begins while more replies wait for the first', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    /** The posts each read from the start brings; the later one takes longer. */
    const reads = [
      [2, 3, 4],
      [4, 5, 6],
    ];
    instead = async (query) => {
      if (query.has('cursor')) return undefined;
      const shown = reads.shift()!;
      await delay(reads.length > 0 ? 100 : 250);
      return answerOf(shown);
    };
    const again = () => queryClient.invalidateQueries({ queryKey: ['forum', 'thread', 7] });
    act(() => void again());
    await waitFor(() => expect(reads).toHaveLength(1));
    await pressByKeyboard(more());
    act(() => void again());
    await waitFor(() => expect(reads).toHaveLength(0));
    expect(more()).toHaveAttribute('aria-busy', 'true');
    await shows(4, 5, 6, 7, 8, 9);
  });

  function openInBrowser() {
    window.history.pushState(null, '', '/message-board/7');
    return within7(
      (routes) => (
        <BrowserRouter>
          <Routes>{routes}</Routes>
        </BrowserRouter>
      ),
      'user'
    ).queryClient;
  }

  it('reads old posts again for a player who comes back, also after more replies loaded', async () => {
    const queryClient = openInBrowser();
    await shows(1, 2, 3);
    instead = broken;
    await readAgain(queryClient);
    await isOutOfDate();
    instead = () => undefined;
    await pressByKeyboard(more());
    await shows(1, 2, 3, 4, 5, 6);
    await pressByKeyboard(toNewest());
    await shows(8, 9, 10);
    stored = stored.filter((id) => id !== 2);
    act(() => window.history.back());
    await shows(1, 3, 4, 5, 6, 7);
  });

  it('stays where the player went after a reply whose read failed', async () => {
    open('?post=5');
    await shows(5, 6, 7);
    instead = broken;
    await sendReply();
    await isOutOfDate();
    instead = () => undefined;
    await pressByKeyboard(screen.getByRole('link', { name: 'Go to the first post' }));
    await shows(1, 2, 3);
    await placeOn(1);
    expect(await screen.findByText('11 posts · General')).toBeInTheDocument();
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(asked.some((query) => query.includes('newest'))).toBe(false);
  });

  it('does not take a player away from a second reply once the first one is read', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await sendReply();
    await isOutOfDate();
    await userEvent.setup().type(screen.getByTestId('reply-input'), 'And another thing');
    instead = () => undefined;
    await readAgain(queryClient);
    expect(await screen.findByText('11 posts · General')).toBeInTheDocument();
    await settled(queryClient);
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(screen.getByTestId('reply-input')).toHaveValue('And another thing');
    expect(screen.getByTestId('reply-input')).toHaveFocus();
    expect(asked.some((query) => query.includes('newest'))).toBe(false);
  });

  it('says a first load failed, with a Retry that loads it', async () => {
    instead = broken;
    open();
    await couldNotLoad();
    expect(screen.queryByText('This thread may have been removed.')).toBeNull();
    expect(outOfDate()).toBeNull();
    expect(screen.queryByTestId('reply-box')).toBeNull();
    instead = () => undefined;
    await userEvent.setup().click(retry());
    await shows(1, 2, 3);
    expect(screen.queryByText('Could not load thread')).toBeNull();
    expect(outOfDate()).toBeNull();
  });
});
