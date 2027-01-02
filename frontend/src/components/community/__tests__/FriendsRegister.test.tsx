/**
 * The friends register on Player Search (Equoria-korit.2): each state in its own words, one click
 * per action, the reason on the line when one fails, and focus that stays with the player.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { server } from '@/test/msw/server';
import type { FriendLists } from '@/lib/api/friends';
import { FriendsRegister } from '../FriendsRegister';
import { askedDay, friendsServer, friendsUrl, refusal, today } from './friendsServer';

function renderRegister(lists: Partial<FriendLists> = {}, ...first: HttpHandler[]) {
  const friends = friendsServer(lists);
  server.use(...first, ...friends.handlers);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <input aria-label="Search" />
        <FriendsRegister />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return Object.assign(friends, { client });
}

const asks = (...names: string[]) => names.map((username) => ({ username, askedAt: askedDay }));
const friendsOf = (...names: string[]) =>
  names.map((username) => ({ username, since: '2024-12-05T17:00:00.000Z' }));
const button = (name: string) => screen.findByRole('button', { name });
const section = (name: string) => screen.findByRole('region', { name });

// The day the lists are of: a date of another year is written with its year.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(today) }));
afterEach(() => void vi.useRealTimers());

describe('FriendsRegister', () => {
  it('goes to the Friends heading when a whole part goes from under the focus', async () => {
    let lists: FriendLists = { friends: [], received: asks('Moonrider', 'Juniper'), sent: [] };
    const { client } = renderRegister(
      {},
      http.get(friendsUrl, () => HttpResponse.json({ success: true, data: lists }))
    );
    const first = await screen.findByRole('link', { name: 'Moonrider' });
    act(() => first.focus());

    // Both requests were taken back.
    lists = { ...lists, received: [] };
    await act(() => client.invalidateQueries({ queryKey: ['friends'] }));

    await waitFor(() => expect(first).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Friends' })).toHaveFocus();
  });

  it('does not follow a name for an Enter that is still held down', async () => {
    renderRegister({ friends: friendsOf('Amberley') });
    const name = await screen.findByRole('link', { name: 'Amberley' });
    // A repeat of a held key is refused; a fresh press is left to the browser.
    expect(fireEvent.keyDown(name, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(name, { key: 'Enter' })).toBe(true);
  });

  it('shows the requests to answer, the friends and the requests made, in that order', async () => {
    renderRegister({
      received: asks('Moonrider'),
      friends: friendsOf('Amberley', 'Star'),
      sent: asks('Juniper'),
    });

    const waiting = await section('Waiting for your answer');
    // The whole words of the date, so a year added to it is seen.
    expect(within(waiting).getByText('Asked December 3')).toBeVisible();
    expect(within(waiting).getByRole('link', { name: 'Moonrider' })).toHaveAttribute(
      'href',
      '/players/Moonrider'
    );
    expect(within(waiting).getByRole('button', { name: 'Decline Moonrider' })).toBeVisible();
    const friends = await section('Friends');
    expect(
      within(friends)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Amberley', 'Star']);
    expect(friends).toHaveTextContent('since December 5, 2024');
    expect(await section('You asked')).toHaveTextContent('Juniper');
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Waiting for your answer',
      'Friends',
      'You asked',
    ]);
  });

  it('says how to begin when nobody is on any list', async () => {
    renderRegister();
    expect(
      await screen.findByText('No names here yet. Find a player above and ask from their profile.')
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Waiting for your answer' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'You asked' })).toBeNull();
  });

  it('is loading, then failed with a working Try Again, and never looks empty', async () => {
    const user = userEvent.setup();
    renderRegister(
      { friends: friendsOf('Star') },
      http.get(friendsUrl, () => HttpResponse.json({ success: false }, { status: 500 }), {
        once: true,
      })
    );
    expect(screen.getByRole('status', { name: 'Loading your friends' })).toBeInTheDocument();
    expect(screen.queryByText(/no names here/i)).toBeNull();

    expect(await screen.findByText('Your friends list could not be loaded.')).toBeVisible();
    expect(screen.queryByText(/no names here/i)).toBeNull();
    await user.click(await button('Try Again'));

    expect(await screen.findByRole('link', { name: 'Star' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Friends' })).toHaveFocus();
  });

  it.each([
    ['Accept Moonrider', 'accept Moonrider', 'You and Moonrider are friends.'],
    ['Decline Moonrider', 'decline Moonrider', 'You turned down Moonrider’s request.'],
    ['Remove Star', 'remove Star', 'Star is no longer on your friends list.'],
    [
      'Withdraw your request to Juniper',
      'withdraw Juniper',
      'You took back your request to Juniper.',
    ],
  ])('%s: one click does it and says so', async (name, sent, words) => {
    const user = userEvent.setup();
    const { asked } = renderRegister({
      received: asks('Moonrider'),
      friends: friendsOf('Star'),
      sent: asks('Juniper'),
    });

    await user.click(await button(name));

    expect(await screen.findByText(words)).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
    expect(asked).toEqual([sent]);
  });

  it('puts an accepted player among the friends', async () => {
    const user = userEvent.setup();
    renderRegister({ received: asks('Moonrider'), friends: friendsOf('Amberley', 'Star') });

    await user.click(await button('Accept Moonrider'));

    await waitFor(async () =>
      expect(
        within(await section('Friends'))
          .getAllByRole('link')
          .map((link) => link.textContent)
      ).toEqual(['Amberley', 'Moonrider', 'Star'])
    );
    expect(screen.queryByRole('heading', { name: 'Waiting for your answer' })).toBeNull();
  });

  it('moves focus to the next name, then to the heading when no name is left', async () => {
    const user = userEvent.setup();
    renderRegister({ received: asks('Moonrider', 'Juniper') });

    (await button('Decline Moonrider')).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('link', { name: 'Juniper' })).toHaveFocus());

    await new Promise((resolve) => setTimeout(resolve, 450));
    (await button('Decline Juniper')).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Friends' })).toHaveFocus());
  });

  it('leaves focus alone when the player has gone on to something else', async () => {
    const user = userEvent.setup();
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    renderRegister(
      { friends: friendsOf('Amberley', 'Star') },
      // Waits, then leaves the answer to the friends server.
      http.delete(`${friendsUrl}/Amberley`, async () => {
        await held;
      })
    );

    await user.click(await button('Remove Amberley'));
    expect(await button('Remove Amberley')).toHaveAttribute('aria-busy', 'true');
    screen.getByRole('textbox', { name: 'Search' }).focus();
    answer();

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Amberley' })).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus();
  });

  it('a double click takes one friend off, not the one who moves up under the pointer', async () => {
    const user = userEvent.setup();
    const { asked } = renderRegister({ friends: friendsOf('Amberley', 'Star') });

    await user.click(await button('Remove Amberley'));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Amberley' })).toBeNull());
    await user.click(await button('Remove Star'));

    expect(asked).toEqual(['remove Amberley']);
    expect(screen.getByRole('link', { name: 'Star' })).toBeVisible();
  });

  it('gives the reason on the line that failed, and that line can be tried again', async () => {
    const user = userEvent.setup();
    renderRegister({ received: asks('Moonrider', 'Juniper') });
    server.use(http.post(`${friendsUrl}/Moonrider/accept`, () => refusal(409, 'friendListFull')));

    (await button('Accept Moonrider')).focus();
    await user.keyboard('{Enter}');

    const line = (await screen.findByText('Your friends list is full.')).closest('li')!;
    expect(line).toHaveTextContent('Moonrider');
    expect(screen.queryByText('The server’s own words')).toBeNull();
    expect(await button('Accept Moonrider')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Juniper' })).toBeVisible();
  });

  it('a request that is gone keeps its line and its reason, without the buttons', async () => {
    const user = userEvent.setup();
    renderRegister({ received: asks('Moonrider') });
    server.use(
      http.post(`${friendsUrl}/Moonrider/accept`, () => refusal(409, 'friendRequestGone'))
    );

    await user.click(await button('Accept Moonrider'));

    expect(await screen.findByText('That request is no longer waiting.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Accept Moonrider' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Moonrider' })).toHaveFocus();
  });
});
