/**
 * "Show more" keeps the keyboard's place (Equoria-r4j5y).
 *
 * The riders for hire, the club lists, News and Messages disabled their button while the
 * next page loaded, and a browser takes the focus off a disabled button. Now the busy
 * button keeps the focus and refuses a second press, and the first new entry takes the
 * focus once it is there, so the last page does not lose it with the button.
 *
 * jsdom does not drop focus from a disabled button, so the attributes are judged here;
 * the real browser is tests/e2e/show-older-messages-keyboard.spec.ts.
 *
 * Real pages, hooks and api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import RiderList from '@/components/rider/RiderList';
import { riderPoolKey } from '@/hooks/api/useStaffPool';
import { ClubVoteResults } from '../clubs/ClubVoteResults';
import ClubsPage from '../ClubsPage';
import NewsPage from '../NewsPage';
import MessagesPage from '../MessagesPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const api = (path: string) => `${base}/api/v1${path}`;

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

const ok = (data: JsonBodyType) => HttpResponse.json({ success: true, data });
const boom = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });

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
type Held = ReturnType<typeof heldPage>;

/** Presses the button by keyboard and checks that it waits as a busy button should. */
async function pressAndWait(user: UserEvent, held: Held, button: HTMLElement) {
  const before = held.asked();
  button.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
  await waitFor(() => expect(held.asked()).toBe(before + 1));
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toBeDisabled();
  expect(button).toHaveFocus();
  expect(button).toHaveAccessibleName(/show|walk/i);
  await user.keyboard('{Enter}');
  await user.keyboard(' ');
  await user.click(button);
  expect(held.asked()).toBe(before + 1);
}

// ─── Messages ────────────────────────────────────────────────────────────────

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

function serveMessages(held: Held) {
  server.use(
    http.get(api('/messages/inbox'), ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      const page = (ids: number[], nextCursor: string | null) => () =>
        ok({ messages: ids.map(letter), pageInfo: { nextCursor, hasMore: !!nextCursor } });
      if (!cursor) return page([3], 'two')();
      return held.answer(cursor === 'two' ? page([2], 'three') : page([1], null));
    }),
    http.get(api('/messages/sent'), () => ok({ messages: [] })),
    http.get(api('/messages/unread-count'), () => ok({ count: 0 })),
    http.get(api('/users/me/game-notifications'), () => ok({ notifications: [], unreadCount: 0 }))
  );
}

const row = (id: number) => within(screen.getByTestId(`message-${id}`)).getByRole('button');

describe('Messages: "Show older"', () => {
  it('keeps the keyboard while it loads, then gives it to the first new message', async () => {
    const held = heldPage();
    serveMessages(held);
    const user = userEvent.setup();
    show(<MessagesPage />);
    const older = await screen.findByRole('button', { name: 'Show older' });

    await pressAndWait(user, held, older);
    held.release();
    await waitFor(() => expect(row(2)).toHaveFocus());

    await pressAndWait(user, held, screen.getByRole('button', { name: 'Show older' }));
    held.release();
    // The button went with the last page.
    await waitFor(() => expect(row(1)).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument();
  });

  it('keeps the keyboard on the button when the older page fails', async () => {
    const held = heldPage();
    serveMessages(held);
    const user = userEvent.setup();
    show(<MessagesPage />);
    const older = await screen.findByRole('button', { name: 'Show older' });

    await pressAndWait(user, held, older);
    held.fail();
    await screen.findByText(/couldn't load older messages/i);
    expect(older).toHaveFocus();
    expect(older).not.toHaveAttribute('aria-disabled');
  });

  it('leaves the keyboard where the player has moved it', async () => {
    const held = heldPage();
    serveMessages(held);
    const user = userEvent.setup();
    show(<MessagesPage />);
    const older = await screen.findByRole('button', { name: 'Show older' });

    await pressAndWait(user, held, older);
    const elsewhere = row(3);
    elsewhere.focus();
    held.release();
    await screen.findByTestId('message-2');
    expect(elsewhere).toHaveFocus();
  });
});

// ─── News ────────────────────────────────────────────────────────────────────

const newsEntry = (id: number, day: string, postType = 'clubNews') => ({
  id,
  postType,
  title: `Entry ${id}`,
  body: '',
  tiles: [],
  authorName: null,
  authorRoleLabel: null,
  linkPath: id === 2 ? '/clubs' : null,
  publishAt: `${day}T04:02:00.000Z`,
  gameDate: day,
  endsAt: null,
  lastGameDate: null,
});

function serveNews(held: Held) {
  server.use(
    http.get(api('/news'), ({ request }) => {
      const before = new URL(request.url).searchParams.get('before');
      const page = (items: unknown[], nextCursor: string | null) => () =>
        ok({ today: '2026-10-23', items, nextCursor, ahead: [] });
      if (!before) return page([newsEntry(1, '2026-10-23')], 'two')();
      return held.answer(
        before === 'two'
          ? page([newsEntry(2, '2026-10-22'), newsEntry(3, '2026-10-22')], 'three')
          : page([newsEntry(4, '2026-10-20', 'headAdminLetter')], null)
      );
    })
  );
}

const walk = () => screen.getByRole('button', { name: 'Walk further back' });

describe('News: "Walk further back"', () => {
  it('keeps the keyboard while it loads, then gives it to the first new entry', async () => {
    const held = heldPage();
    serveNews(held);
    const user = userEvent.setup();
    show(<NewsPage />);
    await screen.findByText('Entry 1');

    await pressAndWait(user, held, walk());
    held.release();
    await waitFor(() => expect(screen.getByText('Entry 2').closest('li')).toHaveFocus());

    await pressAndWait(user, held, walk());
    held.release();
    // A framed post, and the button went with the last page.
    await waitFor(() => expect(screen.getByRole('article', { name: 'Entry 4' })).toHaveFocus());
  });

  it('keeps the keyboard on the button when the older page fails', async () => {
    const held = heldPage();
    serveNews(held);
    const user = userEvent.setup();
    show(<NewsPage />);
    await screen.findByText('Entry 1');
    const button = walk();

    await pressAndWait(user, held, button);
    held.fail();
    await screen.findByText(/earlier nights didn't load/i);
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-disabled');
  });
});

// ─── Riders for hire ─────────────────────────────────────────────────────────

const rider = (id: number) => ({
  id,
  firstName: `Rider${id}`,
  lastName: 'Vale',
  name: `Rider${id} Vale`,
  personality: 'daring',
  personalityLabel: 'daring',
  starLevel: 'rookie',
  bio: null,
  weeklyRate: 100,
});
const riders = Array.from({ length: 201 }, (_, index) => rider(index + 1));

function serveRiders(held: Held) {
  server.use(
    http.get(api('/riders/free-agents'), ({ request }) => {
      const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
      const page = () => ok({ riders: riders.slice(offset, offset + 100), total: riders.length });
      return offset === 0 ? page() : held.answer(page);
    })
  );
}

const showMoreRiders = () => screen.getByRole('button', { name: 'Show More' });
const riderName = (id: number) => screen.getByRole('heading', { name: `Rider${id} Vale` });

describe('Riders for hire: "Show More"', () => {
  it('keeps the keyboard while it loads, then gives it to the first new rider', async () => {
    const held = heldPage();
    serveRiders(held);
    const user = userEvent.setup();
    show(<RiderList />);
    await screen.findByText('Showing 100 of 201 riders.');

    await pressAndWait(user, held, showMoreRiders());
    held.release();
    await waitFor(() => expect(riderName(101)).toHaveFocus());

    await pressAndWait(user, held, showMoreRiders());
    held.release();
    await waitFor(() => expect(riderName(201)).toHaveFocus());
  });

  it('gives the keyboard to "Try Again" when the next page fails, and on from there', async () => {
    const held = heldPage();
    serveRiders(held);
    const user = userEvent.setup();
    show(<RiderList />);
    await screen.findByText('Showing 100 of 201 riders.');

    await pressAndWait(user, held, showMoreRiders());
    held.fail();
    // "Show More" gives way to "Try Again" here, so that is where the place goes.
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    await waitFor(() => expect(retry).toHaveFocus());

    await user.keyboard('{Enter}');
    await waitFor(() => expect(held.asked()).toBe(2));
    held.release();
    await waitFor(() => expect(riderName(101)).toHaveFocus());
  });
});

// ─── Club lists ──────────────────────────────────────────────────────────────

const club = (id: number) => ({
  id,
  name: `Club number ${id}`,
  type: 'discipline',
  category: 'Dressage',
  description: 'A club.',
  memberCount: 3,
  createdAt: '2026-01-01T00:00:00Z',
  leader: { id: 'user-9', username: 'clublead' },
});
const clubPage = (more: string | null) => ({ nextCursor: more, hasMore: more !== null });
const noMemberships = () => ok({ memberships: [], pageInfo: clubPage(null) });

describe('Club lists: "Show more"', () => {
  it('the club grid keeps the keyboard, then gives it to the first new club', async () => {
    const held = heldPage();
    server.use(
      http.get(api('/clubs'), ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('type') !== 'discipline')
          return ok({ clubs: [], pageInfo: clubPage(null) });
        if (!url.searchParams.get('cursor'))
          return ok({ clubs: [club(1)], pageInfo: clubPage('two') });
        return held.answer(() => ok({ clubs: [club(2)], pageInfo: clubPage(null) }));
      }),
      http.get(api('/clubs/mine'), noMemberships)
    );
    const user = userEvent.setup();
    show(<ClubsPage />);

    const more = await screen.findByRole('button', { name: 'Show more clubs' });
    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() => expect(screen.getByTestId('club-card-2')).toHaveFocus());
  });

  it('the club grid keeps the keyboard on the button when the next page fails', async () => {
    const held = heldPage();
    server.use(
      http.get(api('/clubs'), ({ request }) => {
        if (!new URL(request.url).searchParams.get('cursor'))
          return ok({ clubs: [club(1)], pageInfo: clubPage('two') });
        return held.answer(() => ok({ clubs: [], pageInfo: clubPage(null) }));
      }),
      http.get(api('/clubs/mine'), noMemberships)
    );
    const user = userEvent.setup();
    show(<ClubsPage />);

    const more = await screen.findByRole('button', { name: 'Show more clubs' });
    await pressAndWait(user, held, more);
    held.fail();
    await screen.findByText(/more clubs didn't load/i);
    expect(more).toHaveFocus();
    expect(more).not.toHaveAttribute('aria-disabled');
  });

  it('My Club gives the keyboard to the first new membership', async () => {
    const held = heldPage();
    const member = (id: number) => ({
      id,
      club: club(id),
      role: 'member',
      joinedAt: '2026-02-01T00:00:00Z',
    });
    server.use(
      http.get(api('/clubs'), () => ok({ clubs: [], pageInfo: clubPage(null) })),
      http.get(api('/clubs/mine'), ({ request }) => {
        if (!new URL(request.url).searchParams.get('cursor'))
          return ok({ memberships: [member(8)], pageInfo: clubPage('two') });
        return held.answer(() => ok({ memberships: [member(9)], pageInfo: clubPage(null) }));
      }),
      http.get(api('/clubs/:id/elections'), () => ok({ elections: [], pageInfo: clubPage(null) })),
      http.get(api('/clubs/:id/vote-results'), () => ok({ results: [], pageInfo: clubPage(null) }))
    );
    const user = userEvent.setup();
    show(<ClubsPage />);
    await user.click(await screen.findByTestId('tab-my-club'));

    const more = await screen.findByRole('button', { name: 'Show more of your clubs' });
    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() => expect(screen.getByTestId('my-club-9').parentElement).toHaveFocus());
  });

  it('past President votes give the keyboard to the first older vote', async () => {
    const held = heldPage();
    const line = (electionId: number, winnerName: string) => ({
      electionId,
      month: '2027-01',
      winnerName,
      votes: 3,
      runoff: false,
    });
    server.use(
      http.get(api('/clubs/101/vote-results'), ({ request }) => {
        if (!new URL(request.url).searchParams.get('cursor'))
          return ok({ results: [line(2, 'Bea')], pageInfo: clubPage('older') });
        return held.answer(() => ok({ results: [line(1, 'Ada')], pageInfo: clubPage(null) }));
      })
    );
    const user = userEvent.setup();
    show(<ClubVoteResults clubId={101} clubName="Dressage Club" />);

    const more = await screen.findByRole('button', { name: 'Show more past votes' });
    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() =>
      expect(screen.getByText('Ada won with 3 votes.').closest('li')).toHaveFocus()
    );
  });
});

// ─── Another read of the same list while the page is on its way ──────────────

/**
 * The live stream, an answered hire or a News Desk write has the list read again. That
 * cancels the page the player asked for, and can bring a new entry of its own.
 */
describe('a list read again while the next page loads', () => {
  it('Messages: a new letter does not take the keyboard, the next older page does', async () => {
    const held = heldPage();
    let newest = [3];
    server.use(
      http.get(api('/messages/sent'), () => ok({ messages: [] })),
      http.get(api('/messages/unread-count'), () => ok({ count: 0 })),
      http.get(api('/users/me/game-notifications'), () =>
        ok({ notifications: [], unreadCount: 0 })
      ),
      http.get(api('/messages/inbox'), ({ request }) =>
        new URL(request.url).searchParams.get('cursor')
          ? held.answer(() => ok({ messages: [letter(2)], pageInfo: clubPage(null) }))
          : ok({ messages: newest.map(letter), pageInfo: clubPage('two') })
      )
    );
    const user = userEvent.setup();
    const client = show(<MessagesPage />);
    const older = await screen.findByRole('button', { name: 'Show older' });

    await pressAndWait(user, held, older);
    newest = [9, 3];
    void client.invalidateQueries({ queryKey: ['messages', 'inbox'] });
    await screen.findByTestId('message-9');
    await waitFor(() => expect(older).not.toHaveAttribute('aria-busy'));
    expect(older).toHaveFocus();

    await pressAndWait(user, held, older);
    held.release();
    await waitFor(() => expect(row(2)).toHaveFocus());
  });

  it('Messages: a new letter drawn together with the older page does not take its place', async () => {
    const held = heldPage();
    serveMessages(held);
    const user = userEvent.setup();
    const client = show(<MessagesPage />);
    await pressAndWait(user, held, await screen.findByRole('button', { name: 'Show older' }));

    client.setQueryData(['messages', 'inbox'], {
      pages: [
        { messages: [letter(9), letter(3)], pageInfo: clubPage('two') },
        { messages: [letter(2)], pageInfo: clubPage('three') },
      ],
      pageParams: [null, 'two'],
    });
    await screen.findByTestId('message-9');
    await waitFor(() => expect(row(2)).toHaveFocus());
  });

  it('News: a new post does not take the keyboard', async () => {
    const held = heldPage();
    let newest = [newsEntry(1, '2026-10-23')];
    server.use(
      http.get(api('/news'), ({ request }) => {
        const page = (items: JsonBodyType[], nextCursor: string | null) => () =>
          ok({ today: '2026-10-23', items, nextCursor, ahead: [] });
        return new URL(request.url).searchParams.get('before')
          ? held.answer(page([newsEntry(3, '2026-10-22')], null))
          : page(newest, 'two')();
      })
    );
    const user = userEvent.setup();
    const client = show(<NewsPage />);
    await screen.findByText('Entry 1');
    const button = walk();

    await pressAndWait(user, held, button);
    newest = [newsEntry(8, '2026-10-23', 'headAdminLetter'), ...newest];
    void client.invalidateQueries({ queryKey: ['news'] });
    await screen.findByText('Entry 8');
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    expect(button).toHaveFocus();

    await pressAndWait(user, held, button);
    held.release();
    await waitFor(() => expect(screen.getByText('Entry 3').closest('li')).toHaveFocus());
  });

  it('the club grid: a new club does not take the keyboard', async () => {
    const held = heldPage();
    let first = [club(1)];
    server.use(
      http.get(api('/clubs'), ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('type') !== 'discipline')
          return ok({ clubs: [], pageInfo: clubPage(null) });
        if (!url.searchParams.get('cursor')) return ok({ clubs: first, pageInfo: clubPage('two') });
        return held.answer(() => ok({ clubs: [club(2)], pageInfo: clubPage(null) }));
      }),
      http.get(api('/clubs/mine'), noMemberships)
    );
    const user = userEvent.setup();
    const client = show(<ClubsPage />);
    const more = await screen.findByRole('button', { name: 'Show more clubs' });

    await pressAndWait(user, held, more);
    first = [club(5), club(1)];
    void client.invalidateQueries({ queryKey: ['clubs'] });
    await screen.findByTestId('club-card-5');
    await waitFor(() => expect(more).not.toHaveAttribute('aria-busy'));
    expect(more).toHaveFocus();

    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() => expect(screen.getByTestId('club-card-2')).toHaveFocus());
  });

  it('My Club: a club joined elsewhere does not take the keyboard', async () => {
    const held = heldPage();
    const member = (id: number) => ({
      id,
      club: club(id),
      role: 'member',
      joinedAt: '2026-02-01T00:00:00Z',
    });
    let first = [member(8)];
    server.use(
      http.get(api('/clubs'), () => ok({ clubs: [], pageInfo: clubPage(null) })),
      http.get(api('/clubs/mine'), ({ request }) =>
        new URL(request.url).searchParams.get('cursor')
          ? held.answer(() => ok({ memberships: [member(9)], pageInfo: clubPage(null) }))
          : ok({ memberships: first, pageInfo: clubPage('two') })
      ),
      http.get(api('/clubs/:id/elections'), () => ok({ elections: [], pageInfo: clubPage(null) })),
      http.get(api('/clubs/:id/vote-results'), () => ok({ results: [], pageInfo: clubPage(null) }))
    );
    const user = userEvent.setup();
    const client = show(<ClubsPage />);
    await user.click(await screen.findByTestId('tab-my-club'));
    const more = await screen.findByRole('button', { name: 'Show more of your clubs' });

    await pressAndWait(user, held, more);
    first = [member(5), member(8)];
    void client.invalidateQueries({ queryKey: ['clubs'] });
    await screen.findByTestId('my-club-5');
    await waitFor(() => expect(more).not.toHaveAttribute('aria-busy'));
    expect(more).toHaveFocus();

    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() => expect(screen.getByTestId('my-club-9').parentElement).toHaveFocus());
  });

  it('past President votes: a vote decided just now does not take the keyboard', async () => {
    const held = heldPage();
    const line = (electionId: number, winnerName: string) => ({
      electionId,
      month: '2027-01',
      winnerName,
      votes: 3,
      runoff: false,
    });
    let first = [line(2, 'Bea')];
    server.use(
      http.get(api('/clubs/101/vote-results'), ({ request }) =>
        new URL(request.url).searchParams.get('cursor')
          ? held.answer(() => ok({ results: [line(1, 'Ada')], pageInfo: clubPage(null) }))
          : ok({ results: first, pageInfo: clubPage('older') })
      )
    );
    const user = userEvent.setup();
    const client = show(<ClubVoteResults clubId={101} clubName="Dressage Club" />);
    const more = await screen.findByRole('button', { name: 'Show more past votes' });

    await pressAndWait(user, held, more);
    first = [line(3, 'Cleo'), line(2, 'Bea')];
    void client.invalidateQueries({ queryKey: ['clubs'] });
    await screen.findByText('Cleo won with 3 votes.');
    await waitFor(() => expect(more).not.toHaveAttribute('aria-busy'));
    expect(more).toHaveFocus();

    await pressAndWait(user, held, more);
    held.release();
    await waitFor(() =>
      expect(screen.getByText('Ada won with 3 votes.').closest('li')).toHaveFocus()
    );
  });

  /** The riders for hire, where somebody can join the front of the list. */
  function serveMovingRiders(held: Held) {
    const list = { riders: [...riders] };
    server.use(
      http.get(api('/riders/free-agents'), ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
        const page = () =>
          ok({ riders: list.riders.slice(offset, offset + 100), total: list.riders.length });
        return offset === 0 ? page() : held.answer(page);
      })
    );
    return list;
  }

  it('riders for hire: a new rider does not take the keyboard', async () => {
    const held = heldPage();
    const list = serveMovingRiders(held);
    const user = userEvent.setup();
    const client = show(<RiderList />);
    await screen.findByText('Showing 100 of 201 riders.');
    const more = showMoreRiders();

    await pressAndWait(user, held, more);
    list.riders = [rider(900), ...riders];
    void client.invalidateQueries({ queryKey: riderPoolKey });
    await screen.findByText('Showing 100 of 202 riders.');
    await waitFor(() => expect(more).not.toHaveAttribute('aria-busy'));
    expect(more).toHaveFocus();

    await pressAndWait(user, held, more);
    held.release();
    // The new rider moved number 100 to the page just asked for.
    await waitFor(() => expect(riderName(100)).toHaveFocus());
  });

  it('riders by name: a read that replaces "Try Again" gives its place to "Show More"', async () => {
    const held = heldPage();
    const list = serveMovingRiders(held);
    const user = userEvent.setup();
    const client = show(<RiderList />);
    await screen.findByText('Showing 100 of 201 riders.');
    // Any order but the server's own asks for the rest by itself.
    await user.selectOptions(screen.getByLabelText('Sort By'), 'name');
    await waitFor(() => expect(held.asked()).toBe(1));
    held.fail();
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    retry.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(held.asked()).toBe(2));

    list.riders = [{ ...rider(900), name: 'Aaron Vale' }, ...riders];
    void client.invalidateQueries({ queryKey: riderPoolKey });
    await screen.findByRole('heading', { name: 'Aaron Vale' });
    await waitFor(() => expect(showMoreRiders()).toHaveFocus());
  });

  it('riders for hire: a second failure ends the press, and a later new rider stays put', async () => {
    const held = heldPage();
    const list = serveMovingRiders(held);
    const user = userEvent.setup();
    const client = show(<RiderList />);
    await screen.findByText('Showing 100 of 201 riders.');
    await pressAndWait(user, held, showMoreRiders());
    held.fail();
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    await waitFor(() => expect(retry).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(held.asked()).toBe(2));
    held.fail();
    await waitFor(() => expect(client.isFetching({ queryKey: riderPoolKey })).toBe(0));
    expect(retry).toHaveFocus();

    list.riders = [rider(900), ...riders];
    void client.invalidateQueries({ queryKey: riderPoolKey });
    await screen.findByText('Showing 100 of 202 riders.');
    expect(riderName(900)).not.toHaveFocus();
  });
});
