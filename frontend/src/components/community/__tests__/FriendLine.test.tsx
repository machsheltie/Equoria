/**
 * The friend line on a player's profile (Equoria-korit.2), and the quiet no: whatever the other
 * player decided, their asker sees the same line.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import type { FriendLists } from '@/lib/api/friends';
import PublicPlayerProfilePage from '@/pages/PublicPlayerProfilePage';
import { askedDay, base, friendsServer, friendsUrl, refusal, today } from './friendsServer';

function renderProfile(lists: Partial<FriendLists> = {}, username = 'Moonrider') {
  const friends = friendsServer(lists);
  server.use(
    ...friends.handlers,
    http.get(`${base}/api/v1/users/public/:username`, () =>
      HttpResponse.json({
        success: true,
        data: {
          player: { username, stableName: null, bio: null, level: 4, horseCount: 0, horses: [] },
        },
      })
    )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/players/${username}`]}>
        <Routes>
          <Route path="/players/:username" element={<PublicPlayerProfilePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  /** The lists change from outside, as when a friend notice arrives. */
  const hear = (now: Partial<FriendLists>) =>
    act(async () => {
      server.use(...friendsServer(now).handlers);
      await client.invalidateQueries({ queryKey: ['friends'] });
    });
  return { ...friends, hear };
}

const them = (day = askedDay) => [{ username: 'Moonrider', askedAt: day }];
const button = (name: string) => screen.findByRole('button', { name });
const line = () => screen.findByRole('group', { name: 'You and Moonrider' });

// The day the lists are of: a date of another year is written with its year.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(today) }));
afterEach(() => void vi.useRealTimers());

describe('FriendLine', () => {
  it('asks in one click, then says when, and can take it back', async () => {
    const user = userEvent.setup();
    const { asked } = renderProfile();

    await user.click(await button('Ask to be friends'));

    expect(await screen.findByText('You asked Moonrider on December 26.')).toBeVisible();
    expect(await line()).toHaveFocus();
    await new Promise((resolve) => setTimeout(resolve, 450));
    await user.click(await button('Withdraw your request to Moonrider'));

    expect(await screen.findByText('You took back your request to Moonrider.')).toBeVisible();
    expect(await button('Ask to be friends')).toBeVisible();
    expect(asked).toEqual(['ask Moonrider', 'withdraw Moonrider']);
  });

  it('answers a player who asked', async () => {
    const user = userEvent.setup();
    renderProfile({ received: them() });

    expect(await screen.findByText('Moonrider asked to be friends.')).toBeVisible();
    expect(await button('Decline Moonrider')).toBeVisible();
    await user.click(await button('Accept Moonrider'));

    expect(await screen.findByText('Friends since December 26.')).toBeVisible();
    expect(await button('Remove Moonrider')).toBeVisible();
  });

  it('is not there on your own profile', async () => {
    renderProfile({}, 'testuser');
    expect(await screen.findByTestId('public-player-profile-page')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('group')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Ask to be friends' })).toBeNull();
  });

  it('guesses nothing while the list loads, and says so when it fails', async () => {
    const user = userEvent.setup();
    renderProfile({ received: them() });
    server.use(
      http.get(friendsUrl, () => HttpResponse.json({ success: false }, { status: 500 }), {
        once: true,
      })
    );

    expect((await line()).textContent).toBe('');
    expect(await screen.findByText('Friends are unavailable right now.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ask to be friends' })).toBeNull();
    await user.click(await button('Try Again'));

    expect(await button('Accept Moonrider')).toBeVisible();
    expect(await line()).toHaveFocus();
  });

  it('puts the date in place of the button when it is too soon to ask again', async () => {
    const user = userEvent.setup();
    renderProfile();
    server.use(
      http.post(`${friendsUrl}/Moonrider/ask`, () =>
        // Midnight Eastern of January 2.
        refusal(409, 'friendAskWait', { canAskAt: '2027-01-02T05:00:00.000Z' })
      )
    );

    await user.click(await button('Ask to be friends'));

    expect(await screen.findByText('You can ask this player again on January 2.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ask to be friends' })).toBeNull()
    );
  });

  it.each([
    [403, 'friendBlockedByOther', 'This player isn’t taking your friend requests.'],
    [409, 'friendAsksFull', 'You have 20 requests waiting. Withdraw one, or wait for an answer.'],
    [409, 'friendOtherListFull', 'This player’s friends list is full.'],
  ])('refusal %s %s: the reason beside a button that stays', async (status, code, words) => {
    const user = userEvent.setup();
    renderProfile();
    server.use(http.post(`${friendsUrl}/Moonrider/ask`, () => refusal(status, code)));

    await user.click(await button('Ask to be friends'));

    expect(await screen.findByText(words)).toBeVisible();
    expect(await button('Ask to be friends')).toBeEnabled();
  });

  it('says where to unblock a player you blocked', async () => {
    const user = userEvent.setup();
    renderProfile();
    server.use(http.post(`${friendsUrl}/Moonrider/ask`, () => refusal(403, 'friendYouBlocked')));

    await user.click(await button('Ask to be friends'));

    expect(
      await screen.findByText(/You have blocked this player\. Unblock them to ask\./)
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute(
      'href',
      '/settings?section=blocked'
    );
  });

  it('reads the lists again when the line turns out to be old', async () => {
    const user = userEvent.setup();
    renderProfile({ received: them() });
    server.use(
      http.post(`${friendsUrl}/Moonrider/accept`, () => {
        // Moonrider took the request back in the meantime.
        server.use(...friendsServer().handlers);
        return refusal(409, 'friendRequestGone');
      })
    );

    await user.click(await button('Accept Moonrider'));

    expect(await screen.findByText('That request is no longer waiting.')).toBeVisible();
    expect(await button('Ask to be friends')).toBeVisible();
    expect(screen.queryByText('Moonrider asked to be friends.')).toBeNull();
  });

  it('becomes friends at once when you ask someone you turned down', async () => {
    const user = userEvent.setup();
    renderProfile();
    server.use(
      http.post(`${friendsUrl}/Moonrider/ask`, () => {
        // The lists are never read again: the answer alone has to put them right.
        server.use(http.get(friendsUrl, () => new Promise<never>(() => {})));
        return HttpResponse.json({ success: true, data: { username: 'Moonrider', since: today } });
      })
    );

    await user.click(await button('Ask to be friends'));

    expect(await screen.findByText('Friends since December 26.')).toBeVisible();
    expect(await button('Remove Moonrider')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ask to be friends' })).toBeNull();
  });

  it('takes focus for the press only, not again when the lists change later', async () => {
    const user = userEvent.setup();
    const { hear } = renderProfile();

    await user.click(await button('Ask to be friends'));
    expect(await button('Withdraw your request to Moonrider')).toBeVisible();
    expect(await line()).toHaveFocus();
    // The player has gone on to read the rest of the page.
    act(() => (document.activeElement as HTMLElement).blur());
    await hear({ friends: [{ username: 'Moonrider', since: today }] });

    expect(await button('Remove Moonrider')).toBeVisible();
    expect(await line()).not.toHaveFocus();
  });

  it('drops a refusal once its button is gone', async () => {
    const user = userEvent.setup();
    const { hear } = renderProfile();
    server.use(
      http.post(`${friendsUrl}/Moonrider/ask`, () =>
        refusal(409, 'friendAskWait', { canAskAt: '2027-01-02T05:00:00.000Z' })
      )
    );
    await user.click(await button('Ask to be friends'));
    expect(await screen.findByText('You can ask this player again on January 2.')).toBeVisible();

    await hear({ received: them() });

    expect(await button('Accept Moonrider')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    // And it does not come back when the button does.
    await hear({});
    expect(await button('Ask to be friends')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['friendRequestGone', 'Accept Moonrider', 'accept', { received: them() }, {}],
    [
      'friendAlready',
      'Ask to be friends',
      'ask',
      {},
      { friends: [{ username: 'Moonrider', since: today }] },
    ],
  ])(
    '%s says why the buttons changed, until they change again',
    async (code, press, action, before, after) => {
      const user = userEvent.setup();
      const { hear } = renderProfile(before);
      server.use(
        http.post(`${friendsUrl}/Moonrider/${action}`, () => {
          server.use(...friendsServer(after).handlers);
          return refusal(409, code);
        })
      );

      await user.click(await button(press));

      await waitFor(() => expect(screen.queryByRole('button', { name: press })).toBeNull());
      expect(screen.getByRole('alert')).toBeVisible();
      await hear(before);
      expect(await button(press)).toBeVisible();
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    }
  );
});
