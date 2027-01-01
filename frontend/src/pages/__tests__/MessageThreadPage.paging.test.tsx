/**
 * The thread page a page of posts at a time (Equoria-1g867): reading on both ways, the newest
 * replies and the first post reached at once, a link that opens at one post, and a reply that is
 * shown wherever it landed. The real page, links, hooks and api-client; MSW stubs the HTTP
 * boundary with a small thread server of three posts a page.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import StaffForumReports from '@/components/staff/StaffForumReports';
import { GameNotifRow } from '@/pages/messages/GameNotifRow';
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

function answer(query: URLSearchParams) {
  const shown = pageFor(query);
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
const toFirst = () => screen.queryByRole('link', { name: 'Go to the first post' });
const cannotBeShown = () => screen.queryByText("That reply can't be shown.");
const readAgain = (queryClient: QueryClient) =>
  act(() => queryClient.invalidateQueries({ queryKey: ['forum', 'thread', 7] }));

async function pressByKeyboard(control: HTMLElement | null) {
  act(() => control!.focus());
  await userEvent.setup().keyboard('{Enter}');
}

describe('MessageThreadPage: a page of posts at a time', () => {
  it('opens at the first post and says how many posts there are in all', async () => {
    open();
    await shows(1, 2, 3);
    expect(screen.getByText('10 posts · General')).toBeInTheDocument();
    expect(more()).toBeInTheDocument();
    expect(toNewest()).toBeInTheDocument();
    expect(earlier()).toBeNull();
    expect(toFirst()).toBeNull();
    expect(within(screen.getByTestId('post-1')).getByText('OP')).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('shows none of this on a thread that fits one page', async () => {
    stored = [1, 2, 3];
    open();
    await shows(1, 2, 3);
    for (const control of [more(), earlier(), toNewest(), toFirst(), cannotBeShown()]) {
      expect(control).toBeNull();
    }
  });

  it('reads on to the last reply by keyboard, each post once, the place on the first new one', async () => {
    stored = [1, 2, 3, 4, 5, 6, 7];
    open();
    await shows(1, 2, 3);
    await pressByKeyboard(more());
    await shows(1, 2, 3, 4, 5, 6);
    await placeOn(4);
    await pressByKeyboard(more());
    await shows(1, 2, 3, 4, 5, 6, 7);
    await placeOn(7);
    expect(more()).toBeNull();
    expect(toNewest()).toBeNull();
  });

  it('keeps the posts and says so when more replies fail, and loads them at the next press', async () => {
    open();
    await shows(1, 2, 3);
    instead = broken;
    await pressByKeyboard(more());
    expect(await screen.findByText(/^More replies didn't load\. \S/)).toBeInTheDocument();
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(more()).toHaveFocus();
    expect(screen.getByTestId('reply-box')).toBeInTheDocument();
    instead = () => undefined;
    await pressByKeyboard(more());
    await shows(1, 2, 3, 4, 5, 6);
    expect(screen.queryByText(/didn't load/)).toBeNull();
  });

  it('keeps the keyboard in the thread when the later replies are gone', async () => {
    open();
    await shows(1, 2, 3);
    stored = [1, 2, 3];
    instead = (query) =>
      query.has('cursor')
        ? emptyPage({ hasMore: false, nextCursor: null, hasPrevious: true, previousCursor: '4' })
        : undefined;
    await pressByKeyboard(more());
    await waitFor(() => expect(more()).toBeNull());
    await placeOn(3);
  });

  it('shows only that the thread is hidden once a later page says so', async () => {
    open('?post=5');
    await shows(5, 6, 7);
    instead = () => HttpResponse.json({ threadHidden: true });
    await pressByKeyboard(more());
    expect(await screen.findByTestId('hidden-thread-note')).toBeInTheDocument();
    expect(shownIds()).toEqual([]);
    expect(screen.queryByText('Winter stories')).toBeNull();
    for (const control of [more(), earlier(), toNewest(), toFirst()]) {
      expect(control).toBeNull();
    }
  });

  it('goes to the newest replies, and back to the first post', async () => {
    open();
    await shows(1, 2, 3);
    await pressByKeyboard(toNewest());
    await shows(8, 9, 10);
    await placeOn(10);
    expect(more()).toBeNull();
    expect(toNewest()).toBeNull();
    expect(earlier()).toBeInTheDocument();
    await pressByKeyboard(toFirst());
    await shows(1, 2, 3);
    await placeOn(1);
  });
});

describe('MessageThreadPage: opened at one post', () => {
  it('starts with that post, and reads earlier ones above it', async () => {
    open('?post=5');
    await shows(5, 6, 7);
    await placeOn(5);
    expect(cannotBeShown()).toBeNull();
    expect(screen.queryByText('OP')).toBeNull();
    expect(more()).toBeInTheDocument();
    expect(toFirst()).toBeInTheDocument();

    await pressByKeyboard(earlier());
    await shows(2, 3, 4, 5, 6, 7);
    await placeOn(2);
    expect(screen.queryByText('OP')).toBeNull();
    await pressByKeyboard(earlier());
    await shows(1, 2, 3, 4, 5, 6, 7);
    await placeOn(1);
    expect(earlier()).toBeNull();
    expect(toFirst()).toBeNull();
    expect(within(screen.getByTestId('post-1')).getByText('OP')).toBeInTheDocument();
  });

  it('keeps the posts and says so when earlier replies fail', async () => {
    open('?post=5');
    await shows(5, 6, 7);
    instead = broken;
    await pressByKeyboard(earlier());
    expect(await screen.findByText(/^Earlier replies didn't load\. \S/)).toBeInTheDocument();
    expect(screen.queryByText(/More replies didn't load/)).toBeNull();
    expect(shownIds()).toEqual([5, 6, 7]);
    expect(earlier()).toHaveFocus();
  });

  it('keeps the posts when every earlier one is gone, also after the next read', async () => {
    const queryClient = open('?post=5');
    await shows(5, 6, 7);
    stored = [5, 6, 7, 8];
    instead = (query) =>
      query.has('before')
        ? emptyPage({ hasMore: true, nextCursor: '4', hasPrevious: false, previousCursor: null })
        : undefined;
    await pressByKeyboard(earlier());
    await waitFor(() => expect(earlier()).toBeNull());
    await placeOn(5);
    await readAgain(queryClient);
    await shows(5, 6, 7);
  });

  it('says so when that reply cannot be shown, and shows what follows it', async () => {
    stored = [1, 2, 3, 6, 7, 8, 9];
    open('?post=5');
    await shows(6, 7, 8);
    expect(cannotBeShown()).toBeInTheDocument();
  });

  it('takes the keyboard once, not at every read', async () => {
    const queryClient = open('?post=5');
    await shows(5, 6, 7);
    await placeOn(5);
    act(() => screen.getByTestId('reply-input').focus());
    // The linked post goes too: the player has seen it, so nothing is said about a link.
    stored = stored.filter((id) => id !== 5);
    await readAgain(queryClient);
    await shows(6, 7, 8);
    expect(screen.getByTestId('reply-input')).toHaveFocus();
    expect(cannotBeShown()).toBeNull();
  });

  it('offers a steward "Remove the thread" on the first post only, never in the middle', async () => {
    const user = userEvent.setup();
    open('?post=5', 'moderator');
    await shows(5, 6, 7);
    const moderate = (id: number) =>
      user.click(
        within(screen.getByTestId(`post-${id}`)).getByRole('button', { name: 'Moderate' })
      );
    await moderate(5);
    expect(screen.getByRole('button', { name: 'Remove post' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove the thread' })).toBeNull();
    await pressByKeyboard(toFirst());
    await shows(1, 2, 3);
    await moderate(1);
    expect(screen.getByRole('button', { name: 'Remove the thread' })).toBeInTheDocument();
  });

  it('takes the post from the link itself when the address names none', async () => {
    open('', 'user', { postId: 5 });
    await shows(5, 6, 7);
    await placeOn(5);
  });

  it('follows the address when both name a place', async () => {
    open('?post=8', 'user', { postId: 5 });
    await shows(8, 9, 10);
    await placeOn(8);
  });

  it.each([
    ['nothing', {}],
    ['a word', { postId: 'five' }],
    ['zero', { postId: 0 }],
    ['half a number', { postId: 5.5 }],
    ['a number past the largest id', { postId: 2147483648 }],
    ['a list', { postId: [5] }],
    ['text instead of a state', 'postId'],
  ])('opens at the first post when the link carries %s', async (_what, state) => {
    open('', 'user', state);
    await shows(1, 2, 3);
    expect(asked).toEqual(['']);
    expect(cannotBeShown()).toBeNull();
  });
});

const reply = {
  id: '77',
  type: 'forumReply',
  isRead: false,
  createdAt: when,
  payload: { message: 'Bramble replied to your thread.', threadId: 7, postId: 8 },
};
const report = {
  id: 5,
  reason: 'rudeOrBullying',
  note: null,
  createdAt: when,
  reporter: { id: 'p-1', username: 'Bramble' },
  post: { id: 8, content: 'Rude', status: 'published', author: willow, thread },
};

describe.each([
  {
    link: 'the bell notice',
    name: 'Open the thread',
    role: 'user' as const,
    from: <GameNotifRow notif={reply} />,
  },
  {
    link: "a steward's report",
    name: 'Winter stories',
    role: 'moderator' as const,
    from: <StaffForumReports onCheckinRequired={() => undefined} />,
  },
])('MessageThreadPage: opened from $link', ({ name, role, from }) => {
  const inBrowser = () =>
    within7(
      (routes) => (
        <BrowserRouter>
          <Routes>
            <Route path="/start" element={from} />
            {routes}
          </Routes>
        </BrowserRouter>
      ),
      role
    );
  const follow = async () => userEvent.setup().click(await screen.findByRole('link', { name }));

  beforeEach(() => {
    window.history.pushState(null, '', '/start');
    server.use(
      http.get(`${api}/staff/forum/reports`, () =>
        HttpResponse.json({ reports: [report], nextAfter: null })
      )
    );
  });

  it('starts at the post, which is not on the first page', async () => {
    inBrowser();
    await follow();
    await shows(8, 9, 10);
    await placeOn(8);
    expect(window.location.pathname + window.location.search).toBe('/message-board/7');
  });

  it('opens at the post again after a reload', async () => {
    const first = inBrowser();
    await follow();
    await shows(8, 9, 10);
    first.unmount();
    inBrowser();
    await shows(8, 9, 10);
    await placeOn(8);
  });

  it('goes to the first post, and back to the linked one', async () => {
    inBrowser();
    await follow();
    await shows(8, 9, 10);
    await pressByKeyboard(toFirst());
    await shows(1, 2, 3);
    await placeOn(1);
    act(() => window.history.back());
    await shows(8, 9, 10);
  });

  it('goes elsewhere in the thread without being pulled back, and back and forward again', async () => {
    stored.push(11, 12, 13);
    inBrowser();
    await follow();
    await shows(8, 9, 10);
    await pressByKeyboard(toNewest());
    await shows(11, 12, 13);
    await placeOn(13);
    await pressByKeyboard(toFirst());
    await shows(1, 2, 3);
    act(() => window.history.back());
    await shows(11, 12, 13);
    act(() => window.history.back());
    await shows(8, 9, 10);
    act(() => window.history.back());
    expect(await screen.findByRole('link', { name })).toBeInTheDocument();
    act(() => window.history.forward());
    await shows(8, 9, 10);
  });
});

describe('MessageThreadPage: after a page that failed', () => {
  afterEach(() => onlineManager.setOnline(true));

  const note = () => screen.queryByLabelText(/What is wrong/);
  /** More replies fail, and a report on post 2 is begun. */
  async function failAndBeginReport() {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = broken;
    await pressByKeyboard(more());
    expect(await screen.findByText(/^More replies didn't load\./)).toBeInTheDocument();
    const user = userEvent.setup();
    const post = within(screen.getByTestId('post-2'));
    await user.click(post.getByRole('button', { name: 'Report' }));
    await user.click(post.getByRole('radio', { name: 'Other' }));
    await user.type(note()!, 'Unkind words');
    return queryClient;
  }
  const allKept = () => {
    expect(shownIds()).toEqual([1, 2, 3]);
    expect(note()).toHaveValue('Unkind words');
    expect(screen.queryByText('Could not load thread')).toBeNull();
  };

  it('keeps the posts and an open report while they are read again, and after', async () => {
    const queryClient = await failAndBeginReport();
    instead = async () => {
      await delay(100);
      return undefined;
    };
    const before = asked.length;
    act(() => void queryClient.invalidateQueries({ queryKey: ['forum', 'thread', 7] }));
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    allKept();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    allKept();
    expect(screen.queryByText(/didn't load/)).toBeNull();
  });

  it('keeps them when that read fails too', async () => {
    const queryClient = await failAndBeginReport();
    await readAgain(queryClient);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    allKept();
  });

  it('takes the posts away when the next read says the thread is gone', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    instead = () => HttpResponse.json({ message: 'Thread not found' }, { status: 404 });
    await readAgain(queryClient);
    expect(await screen.findByText('Could not load thread')).toBeInTheDocument();
    expect(shownIds()).toEqual([]);
  });

  it.each([
    { way: 'earlier', fails: more, loads: earlier, words: /^Earlier replies didn't load/ },
    { way: 'later', fails: earlier, loads: more, words: /^More replies didn't load/ },
  ])('says nothing failed while $way replies load', async ({ fails, loads, words }) => {
    open('?post=5');
    await shows(5, 6, 7);
    instead = broken;
    await pressByKeyboard(fails());
    expect(await screen.findByText(/didn't load/)).toBeInTheDocument();
    instead = async () => {
      await delay(100);
      return broken();
    };
    await pressByKeyboard(loads());
    await waitFor(() => expect(loads()).toHaveAttribute('aria-busy', 'true'));
    expect(screen.queryByText(/didn't load/)).toBeNull();
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(shownIds()).toEqual([5, 6, 7]);
  });

  it.each([
    { way: 'later', button: more, words: /^More replies didn't load\. \S/ },
    { way: 'earlier', button: earlier, words: /^Earlier replies didn't load\. \S/ },
  ])('says so when $way replies are asked for offline', async ({ button, words }) => {
    open('?post=5');
    await shows(5, 6, 7);
    instead = () => HttpResponse.error();
    act(() => onlineManager.setOnline(false));
    await pressByKeyboard(button());
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(shownIds()).toEqual([5, 6, 7]);
  });

  it('reads the thread again when the connection is back', async () => {
    const queryClient = open();
    await shows(1, 2, 3);
    act(() => onlineManager.setOnline(false));
    await queryClient.invalidateQueries({ queryKey: ['forum', 'thread', 7], refetchType: 'none' });
    stored = [1, 2, 3, 4];
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText('4 posts · General')).toBeInTheDocument();
  });
});

describe('MessageThreadPage: a reply shows wherever it landed', () => {
  async function sendReply() {
    const user = userEvent.setup();
    await user.type(screen.getByTestId('reply-input'), 'Mine too');
    await user.click(screen.getByTestId('submit-reply'));
  }

  it('opens the newest replies, at the new one, when it is past the posts loaded', async () => {
    open();
    await shows(1, 2, 3);
    await sendReply();
    await shows(9, 10, 11);
    await placeOn(11);
    expect(screen.getByTestId('reply-input')).toHaveValue('');
  });

  it('does so too from the newest replies, with earlier ones loaded above them', async () => {
    open('?at=newest');
    await shows(8, 9, 10);
    await pressByKeyboard(earlier());
    await shows(5, 6, 7, 8, 9, 10);
    await sendReply();
    await shows(9, 10, 11);
    await placeOn(11);
  });

  it('stays where the player is when the page already shows it', async () => {
    stored = [1, 2];
    open();
    await shows(1, 2);
    await sendReply();
    await shows(1, 2, 3);
    expect(asked.every((query) => query === '')).toBe(true);
  });
});
