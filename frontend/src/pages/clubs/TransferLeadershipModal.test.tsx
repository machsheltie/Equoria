/**
 * Transfer Leadership in a club with more members than one page (Equoria-1g867): every member
 * can be reached and chosen, the choice stays while more are read, and a list that did not load
 * says so instead of "No other members". The real modal, hooks and api-client; MSW stubs the
 * HTTP boundary with a small club of three members a page.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import type { ClubMembership } from '@/lib/api-client';
import { TransferLeadershipModal } from './TransferLeadershipModal';

const club5 = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api/v1/clubs/5`;
const pageSize = 3;
const president = { id: 'p-1', username: 'Rider 1' };
/** The club's own fields as the server sends them (clubAnswerFields pins the names). */
const club = {
  id: 5,
  name: 'Moonriders',
  type: 'discipline',
  category: 'Dressage',
  description: 'Night riders.',
  leaderId: president.id,
  leader: president,
  createdAt: '2026-01-01T00:00:00Z',
};
/** As GET /clubs/mine sends it: the count of members is `_count`, not `memberCount`. */
const membership = {
  id: 1,
  clubId: club.id,
  userId: president.id,
  role: 'president',
  joinedAt: club.createdAt,
  club: { ...club, _count: { members: 8 } },
} as unknown as ClubMembership;
const nobodyElse = 'No other members to transfer leadership to.';

/** The ids of the club's members on the "server", and the cursors it was asked for. */
let stored: number[];
let asked: (string | null)[];
/** Answers a request instead of the club, while it gives something. */
let instead: (cursor: string | null) => Response | undefined | Promise<Response | undefined>;
let handedTo: string[];
/** Whose a membership is, where the player has another number than the membership. */
let playerOf: Record<number, number>;

function answer(cursor: string | null) {
  const from = stored.filter((id) => id > Number(cursor ?? 0));
  const shown = from.slice(0, pageSize);
  const hasMore = from.length > pageSize;
  return HttpResponse.json({
    success: true,
    data: {
      club: {
        ...club,
        members: shown.map((id) => ({
          id,
          clubId: club.id,
          userId: `p-${playerOf[id] ?? id}`,
          role: id === 1 ? 'president' : 'member',
          joinedAt: club.createdAt,
          user: { id: `p-${playerOf[id] ?? id}`, username: `Rider ${playerOf[id] ?? id}` },
        })),
      },
      pageInfo: { hasMore, nextCursor: hasMore ? String(shown.at(-1)) : null },
    },
  });
}

const gone = () =>
  HttpResponse.json({ success: false, message: 'Club not found' }, { status: 404 });
const broken = () => HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
const nextPageBroken = (cursor: string | null) => (cursor ? broken() : undefined);

beforeEach(() => {
  stored = [1, 2, 3, 4, 5, 6, 7, 8];
  asked = [];
  handedTo = [];
  playerOf = {};
  instead = () => undefined;
  server.use(
    http.get(club5, async ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      asked.push(cursor);
      return (await instead(cursor)) ?? answer(cursor);
    }),
    http.patch(`${club5}/transfer-leadership`, async ({ request }) => {
      handedTo.push(((await request.json()) as { newPresidentId: string }).newPresidentId);
      return HttpResponse.json({ success: true });
    })
  );
});

afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
});

function open() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <TransferLeadershipModal membership={membership} onClose={() => undefined} />
    </QueryClientProvider>
  );
  return queryClient;
}

const select = () => screen.queryByRole('combobox', { name: 'New president' });
const more = () => screen.queryByRole('button', { name: 'Show more members' });
const confirm = () => screen.getByRole('button', { name: 'Confirm Transfer' });
const mayBeOld = () => screen.queryByText(/^This list may be out of date\./);
const tryAgain = () => screen.queryByRole('button', { name: 'Try Again' });
const notFound = () => screen.queryByText("We couldn't find what you were looking for.");
const didNotLoad = () => screen.queryByText(/More members didn't load\./);
const shownIds = () =>
  within(select()!)
    .getAllByRole('option')
    .slice(1)
    .map((option) => Number(/^Rider (\d+) /.exec(option.textContent!)![1]));
const shows = (...ids: number[]) =>
  waitFor(() => {
    expect(select()).toBeInTheDocument();
    expect(shownIds()).toEqual(ids);
  });
const readAgain = (queryClient: QueryClient) =>
  act(() => queryClient.invalidateQueries({ queryKey: ['clubs', 5] }));

async function pressByKeyboard(control: HTMLElement | null) {
  act(() => control!.focus());
  await userEvent.setup().keyboard('{Enter}');
}

describe('TransferLeadershipModal: a page of members at a time', () => {
  it('reads on to every member, and hands over to one of the last page', async () => {
    const user = userEvent.setup();
    open();
    await shows(2, 3);
    await user.click(more()!);
    await shows(2, 3, 4, 5, 6);
    await user.click(more()!);
    await shows(2, 3, 4, 5, 6, 7, 8);
    expect(more()).toBeNull();
    expect(asked).toEqual([null, '3', '6']);

    await user.selectOptions(select()!, 'p-8');
    await user.click(confirm());
    expect(await screen.findByText('Leadership transferred successfully.')).toBeInTheDocument();
    expect(handedTo).toEqual(['p-8']);
  });

  it('offers no more members in a club that fits one page', async () => {
    stored = [1, 2, 3];
    open();
    await shows(2, 3);
    expect(more()).toBeNull();
    expect(didNotLoad()).toBeNull();
  });

  it('keeps the choice while more members load, and after', async () => {
    const user = userEvent.setup();
    open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    await user.click(more()!);
    expect(select()).toHaveValue('p-3');
    await shows(2, 3, 4, 5, 6);
    expect(select()).toHaveValue('p-3');
    expect(confirm()).toBeEnabled();
  });

  it('keeps the keyboard on the button while there is more, then on the list', async () => {
    open();
    await shows(2, 3);
    await pressByKeyboard(more());
    await shows(2, 3, 4, 5, 6);
    expect(more()).toHaveFocus();
    await pressByKeyboard(more());
    await shows(2, 3, 4, 5, 6, 7, 8);
    await waitFor(() => expect(select()).toHaveFocus());
  });
});

describe('TransferLeadershipModal: when members do not load', () => {
  it('says that it is loading, not that there is nobody else', async () => {
    instead = async () => {
      await delay('infinite');
      return undefined;
    };
    open();
    expect(screen.getByRole('status', { name: 'Loading members' })).toBeInTheDocument();
    expect(screen.queryByText(nobodyElse)).toBeNull();
    expect(select()).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('says so when the first page fails, and tries again', async () => {
    instead = broken;
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Something went wrong on our end/);
    expect(screen.queryByText(nobodyElse)).toBeNull();
    instead = () => undefined;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try Again' }));
    await shows(2, 3);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says there is nobody else only when that is so', async () => {
    stored = [1];
    open();
    expect(await screen.findByText(nobodyElse)).toBeInTheDocument();
    expect(more()).toBeNull();
  });

  it('keeps the members and the choice when the next page fails, and tries it again', async () => {
    const user = userEvent.setup();
    instead = nextPageBroken;
    open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-2');
    await user.click(more()!);
    await waitFor(() => expect(didNotLoad()).toBeInTheDocument());
    await shows(2, 3);
    expect(select()).toHaveValue('p-2');

    instead = () => undefined;
    await user.click(more()!);
    await shows(2, 3, 4, 5, 6);
    expect(didNotLoad()).toBeNull();
    expect(select()).toHaveValue('p-2');
  });

  it('keeps them when a read again fails, says so, and tries again', async () => {
    const user = userEvent.setup();
    const queryClient = open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    instead = broken;
    await readAgain(queryClient);
    await waitFor(() => expect(mayBeOld()).toHaveTextContent(/Something went wrong on our end/));
    await shows(2, 3);
    expect(select()).toHaveValue('p-3');
    expect(confirm()).toBeEnabled();

    stored = [1, 3, 4, 5];
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    await shows(3, 4);
    expect(mayBeOld()).toBeNull();
    expect(select()).toHaveValue('p-3');
    // The button went with its words.
    expect(select()).toHaveFocus();
  });

  it('cannot hand over to a member who is no longer on the list', async () => {
    const user = userEvent.setup();
    const queryClient = open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    stored = [1, 2, 4, 5];
    await readAgain(queryClient);
    await shows(2, 4);
    expect(confirm()).toBeDisabled();
  });

  it('keeps them through a read again after a failed page, whether it works or not', async () => {
    const user = userEvent.setup();
    instead = nextPageBroken;
    const queryClient = open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-2');
    await user.click(more()!);
    await waitFor(() => expect(didNotLoad()).toBeInTheDocument());

    for (const again of [broken, nextPageBroken]) {
      instead = again;
      const before = asked.length;
      await readAgain(queryClient);
      expect(asked.length).toBeGreaterThan(before);
      await shows(2, 3);
      expect(select()).toHaveValue('p-2');
      expect(more()).toBeInTheDocument();
      // That read was not the one for more members.
      expect(didNotLoad()).toBeNull();
      if (again === broken) {
        await waitFor(() => expect(mayBeOld()).toBeInTheDocument());
      } else {
        await waitFor(() => expect(mayBeOld()).toBeNull());
      }
    }
  });

  it('tells of no failure while more members are still loading', async () => {
    const queryClient = open();
    await shows(2, 3);
    instead = broken;
    await readAgain(queryClient);
    instead = async () => {
      await delay('infinite');
      return undefined;
    };
    await userEvent.setup().click(more()!);
    await waitFor(() => expect(more()).toHaveAttribute('aria-busy', 'true'));
    expect(didNotLoad()).toBeNull();
  });
});

describe('TransferLeadershipModal: a club that is gone', () => {
  const nothingLeft = () => {
    expect(select()).toBeNull();
    expect(more()).toBeNull();
    expect(screen.queryByText(nobodyElse)).toBeNull();
    expect(confirm()).toBeDisabled();
  };

  it('takes the members away until a read succeeds, whatever fails in between', async () => {
    const queryClient = open();
    await shows(2, 3);
    await userEvent.setup().selectOptions(select()!, 'p-3');
    instead = gone;
    await readAgain(queryClient);
    await waitFor(() => expect(notFound()).toBeInTheDocument());
    nothingLeft();

    for (const fails of [broken, () => HttpResponse.error()]) {
      instead = fails;
      await readAgain(queryClient);
      await waitFor(() => expect(tryAgain()).toBeInTheDocument());
      nothingLeft();
    }

    instead = () => undefined;
    await userEvent.setup().click(tryAgain()!);
    await shows(2, 3);
  });

  it('takes them away at once when "Show more members" finds it gone', async () => {
    open();
    await shows(2, 3);
    instead = gone;
    await userEvent.setup().click(more()!);
    await waitFor(() => expect(notFound()).toBeInTheDocument());
    nothingLeft();
    expect(didNotLoad()).toBeNull();
  });
});

describe('TransferLeadershipModal: offline', () => {
  const goOffline = () => {
    instead = () => HttpResponse.error();
    act(() => onlineManager.setOnline(false));
  };
  const comeBack = () => {
    instead = () => undefined;
    act(() => onlineManager.setOnline(true));
  };

  it('says what happened at the button, and reads the members again when it is back', async () => {
    const user = userEvent.setup();
    open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    goOffline();
    await user.click(more()!);
    await waitFor(() => expect(didNotLoad()).toHaveTextContent(/Check your connection/));
    expect(select()).toHaveValue('p-3');

    const before = asked.length;
    comeBack();
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    await shows(2, 3);
    expect(select()).toHaveValue('p-3');
  });

  it('says what happened when it opens offline', async () => {
    goOffline();
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Check your connection/);
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });
});

describe('TransferLeadershipModal: a list that changed', () => {
  const hasLeft = (name: string) => screen.queryByText(`${name} has left the club.`);
  const notListed = (name: string) => screen.queryByText(`${name} is no longer on this list.`);
  const inWindow = () =>
    expect(screen.getByTestId('transfer-leadership-modal')).toContainElement(
      document.activeElement as HTMLElement
    );

  it.each([404, 409])('reads the members again when the hand-over answers %i', async (status) => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${club5}/transfer-leadership`, () =>
        HttpResponse.json({ success: false, message: 'raw server words' }, { status })
      )
    );
    open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    stored = [1, 2, 4, 5];
    await user.click(confirm());
    // The window has no button that reloads, so the words ask for none.
    expect(
      await screen.findByText("Leadership couldn't be transferred to that member.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Reload/)).toBeNull();
    await shows(2, 4);
    // There are more pages: the page cannot know that Rider 3 has left.
    expect(notListed('Rider 3')).toBeInTheDocument();
    expect(hasLeft('Rider 3')).toBeNull();
    expect(confirm()).toBeDisabled();
  });

  it('does not say a member left whom the server will not list', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${club5}/transfer-leadership`, () =>
        HttpResponse.json(
          { success: false, message: 'raw server words', code: 'memberNotListed' },
          { status: 409 }
        )
      )
    );
    open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    // The whole club fits the page now, and the member refused is not on it.
    stored = [1, 2, 4];
    await user.click(confirm());
    await shows(2, 4);
    expect(
      screen.getByText("Leadership couldn't be transferred to that member.")
    ).toBeInTheDocument();
    expect(notListed('Rider 3')).toBeInTheDocument();
    expect(hasLeft('Rider 3')).toBeNull();
    expect(confirm()).toBeDisabled();
  });

  it('says who left until somebody else is chosen', async () => {
    const user = userEvent.setup();
    const queryClient = open();
    await shows(2, 3);
    await user.selectOptions(select()!, 'p-3');
    expect(hasLeft('Rider 3')).toBeNull();
    // Every member fits the page read, so the one missing has left.
    stored = [1, 2, 4];
    await readAgain(queryClient);
    await shows(2, 4);
    expect(hasLeft('Rider 3')).toBeInTheDocument();
    await user.selectOptions(select()!, 'p-4');
    expect(hasLeft('Rider 3')).toBeNull();
  });

  it('does not say that a member who came back past the pages read has left', async () => {
    const queryClient = open();
    await shows(2, 3);
    await userEvent.setup().selectOptions(select()!, 'p-3');
    stored = [1, 2, 4, 5, 6, 7, 8, 9];
    playerOf = { 9: 3 };
    await readAgain(queryClient);
    await shows(2, 4);
    expect(notListed('Rider 3')).toBeInTheDocument();
    expect(hasLeft('Rider 3')).toBeNull();
    expect(confirm()).toBeDisabled();
  });

  it('says nobody left when the club itself is gone', async () => {
    const queryClient = open();
    await shows(2, 3);
    await userEvent.setup().selectOptions(select()!, 'p-3');
    instead = gone;
    await readAgain(queryClient);
    await waitFor(() => expect(notFound()).toBeInTheDocument());
    expect(hasLeft('Rider 3')).toBeNull();
  });

  it('lists a player once who left and came back between two pages', async () => {
    const user = userEvent.setup();
    open();
    await shows(2, 3);
    stored = [1, 3, 4, 5, 6, 7, 8, 9];
    playerOf = { 9: 2 };
    await user.click(more()!);
    await shows(2, 3, 4, 5, 6);
    await user.click(more()!);
    await shows(3, 4, 5, 6, 7, 8, 2);
    await user.selectOptions(select()!, 'p-2');
    await user.click(confirm());
    expect(await screen.findByText('Leadership transferred successfully.')).toBeInTheDocument();
    expect(handedTo).toEqual(['p-2']);
  });

  it('keeps saying the list may be old when more members are read after that', async () => {
    const queryClient = open();
    await shows(2, 3);
    instead = broken;
    await readAgain(queryClient);
    await waitFor(() => expect(mayBeOld()).toBeInTheDocument());
    instead = () => undefined;
    await pressByKeyboard(more());
    await shows(2, 3, 4, 5, 6);
    expect(mayBeOld()).toBeInTheDocument();
    await pressByKeyboard(tryAgain());
    await waitFor(() => expect(mayBeOld()).toBeNull());
    await shows(2, 3, 4, 5, 6);
  });

  it('finishes a read again when more members are asked for meanwhile', async () => {
    const queryClient = open();
    await shows(2, 3);
    stored = [1, 3, 4, 5, 6, 7];
    // The first page is held until the button has been pressed, however slow the machine is.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    instead = async (cursor) => {
      if (!cursor) await held;
      return undefined;
    };
    const before = asked.length;
    act(() => void queryClient.invalidateQueries({ queryKey: ['clubs', 5] }));
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
    await pressByKeyboard(more());
    expect(more()).toHaveAttribute('aria-busy', 'true');
    release();
    await shows(3, 4, 5, 6, 7);
  });

  it('keeps the keyboard in the window through Try Again, and puts it on the list', async () => {
    instead = broken;
    open();
    await waitFor(() => expect(tryAgain()).toBeInTheDocument());
    for (const next of [broken, () => undefined]) {
      instead = async () => {
        await delay(50);
        return next();
      };
      await pressByKeyboard(tryAgain());
      await waitFor(() =>
        expect(screen.getByRole('status', { name: 'Loading members' })).toBeInTheDocument()
      );
      inWindow();
      if (next === broken) await waitFor(() => expect(tryAgain()).toBeInTheDocument());
      inWindow();
    }
    await shows(2, 3);
    await waitFor(() => expect(select()).toHaveFocus());
  });

  it('keeps the keyboard in the window when more members find the club gone', async () => {
    open();
    await shows(2, 3);
    instead = gone;
    await pressByKeyboard(more());
    await waitFor(() => expect(notFound()).toBeInTheDocument());
    await waitFor(inWindow);
  });

  it.each([
    ['a president alone in the club', [1]],
    ['the others gone by then', [1, 2, 3]],
  ])('keeps the keyboard in the window after Try Again: %s', async (_who, before) => {
    stored = before;
    const queryClient = open();
    await waitFor(() => expect(confirm()).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading members' })).toBeNull()
    );
    instead = broken;
    await readAgain(queryClient);
    await waitFor(() => expect(mayBeOld()).toBeInTheDocument());
    stored = [1];
    instead = () => undefined;
    await pressByKeyboard(tryAgain());
    const words = await screen.findByText(nobodyElse);
    await waitFor(() => expect(mayBeOld()).toBeNull());
    // The part of the window that holds the words: nothing else is left to stand on.
    await waitFor(() => expect(words.parentElement).toHaveFocus());
  });

  it('says how many are shown each time more members came', async () => {
    open();
    await shows(2, 3);
    expect(screen.queryByText(/ shown\.$/)).toBeNull();
    await pressByKeyboard(more());
    expect(await screen.findByText('5 members shown.')).toHaveAttribute('role', 'status');
    await pressByKeyboard(more());
    expect(await screen.findByText('7 members shown.')).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).toBeNull();
  });
});
