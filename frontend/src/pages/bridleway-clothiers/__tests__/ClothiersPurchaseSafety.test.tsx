/**
 * Bridleway Clothiers never charges twice for one purchase, and never leaves the shop stuck
 * (Equoria-e31ko.18): the key each purchase carries, the limit on every wait, a refusal shown
 * at once, and the words and keyboard focus when the rack changes under her.
 */

import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager } from '@tanstack/react-query';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import {
  OWN,
  PURCHASE,
  STOREFRONT,
  base,
  black,
  blackButton,
  bought,
  findPiece,
  gate,
  jacket,
  navy,
  navyButton,
  newClient,
  ok,
  openShop,
  pressAndHold,
  refusedWith,
  renderPage,
  shopWithBooks,
} from './clothiersShop.testHelpers';

const catalogOfColors = (colors: string[]) =>
  ok({ price: 500, pieces: [{ item: jacket, colors }] });
const noPieces = () => ok({ price: 500, pieces: [] });
const never = () => new Promise<never>(() => {});

describe('Bridleway Clothiers names each purchase, so the server can refuse a repeat (Equoria-e31ko.18)', () => {
  /** The server's side of the key: a purchase it has already saved is not charged again. */
  function shopThatRemembers() {
    const keys: (string | null)[] = [];
    const books = { charges: 0, entries: [] as Record<string, string>[], keys };
    const saved = gate();
    openShop();
    server.use(
      http.get(OWN, () => ok({ avatar: null, entries: books.entries })),
      http.post(PURCHASE, async ({ request }) => {
        const { item, color } = (await request.json()) as { item: string; color: string };
        const key = request.headers.get('Idempotency-Key');
        const isRepeat = keys.includes(key);
        keys.push(key);
        if (isRepeat) {
          await saved.opened;
          return ok({ item, color, cost: 500, remainingMoney: 4500 });
        }
        books.charges += 1;
        void saved.opened.then(() => {
          books.entries = [
            { id: 'attirefixture01', itemId: item, color, itemLabel: 'x', colorLabel: 'x' },
          ];
        });
        return HttpResponse.error();
      })
    );
    return { books, save: () => saved.open() };
  }

  it('sends the same key when she presses again before the first purchase was saved', async () => {
    const { books, save } = shopThatRemembers();
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    await user.click(blackButton()!);
    // The answer is lost and the wardrobe is read before the server has saved: Buy returns.
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach the stable/i);
    await user.click(blackButton()!);
    await waitFor(() => expect(books.keys).toHaveLength(2));
    save();
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(books.keys).toEqual([`first:${jacket}:${black}`, `first:${jacket}:${black}`]);
    expect(books.charges).toBe(1);
  });

  it('sends another key for another color', async () => {
    openShop();
    const keys: (string | null)[] = [];
    server.use(
      http.post(PURCHASE, ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        return refusedWith(400);
      })
    );
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    await user.click(blackButton()!);
    await waitFor(() => expect(keys).toHaveLength(1));
    await waitFor(() => expect(navyButton()).toBeEnabled());
    await user.click(navyButton()!);
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys).toEqual([`first:${jacket}:${black}`, `first:${jacket}:${navy}`]);
  });
});

describe('Bridleway Clothiers when the connection goes silent (Equoria-e31ko.18)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    authSessionState.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    authSessionState.clear();
  });
  const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
  const typist = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

  it('stops waiting for a purchase after 20 seconds, reads the wardrobe and sells again', async () => {
    const books = shopWithBooks(never);
    renderPage();
    await findPiece();
    await typist().click(navyButton()!);
    await waitFor(() => expect(books.charges).toBe(1));
    books.entries = [];
    await pass(15);
    expect(blackButton()).toBeDisabled();
    expect(navyButton()).toBeDisabled();
    await pass(6);
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach the stable/i);
    expect(blackButton()).toBeEnabled();
    expect(navyButton()).toBeEnabled();
  });

  it('never sends a purchase she was already told had failed', async () => {
    const books = shopWithBooks(bought);
    const token = gate();
    server.use(
      http.get(`${base}/api/v1/auth/csrf-token`, async () => {
        await token.opened;
        return HttpResponse.json({ csrfToken: 'late' });
      })
    );
    renderPage();
    await findPiece();
    await typist().click(blackButton()!);
    await pass(21);
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach the stable/i);
    token.open();
    await pass(1);
    expect(books.charges).toBe(0);
  });

  it.each([
    ['a client that never retries', newClient],
    ["the app's own client, which retries failed reads", createAppQueryClient],
  ])(
    'stops waiting for the wardrobe after 20 seconds and offers Try Again, with %s',
    async (_label, makeClient) => {
      const books = shopWithBooks(() => HttpResponse.error());
      renderPage(makeClient());
      await findPiece();
      server.use(http.get(OWN, never));
      await typist().click(blackButton()!);
      await waitFor(() => expect(books.charges).toBe(1));
      await pass(15);
      expect(blackButton()).toBeDisabled();
      await pass(6);
      const failed = await screen.findByTestId('bridleway-clothiers-wardrobe-error');
      expect(failed).toHaveTextContent("Your wardrobe didn't load");
      expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
      server.use(http.get(OWN, () => ok({ avatar: null, entries: books.entries })));
      await typist().click(within(failed).getByRole('button', { name: 'Try Again' }));
      expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
      expect(navyButton()).toBeEnabled();
      expect(books.charges).toBe(1);
    }
  );

  it('does not count the time the device is offline', async () => {
    const books = shopWithBooks(() => {
      onlineManager.setOnline(false);
      return HttpResponse.error();
    });
    renderPage();
    await findPiece();
    await typist().click(blackButton()!);
    await waitFor(() => expect(onlineManager.isOnline()).toBe(false));
    await pass(60);
    expect(blackButton()).toBeDisabled();
    expect(screen.queryByTestId('bridleway-clothiers-wardrobe-error')).not.toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(books.charges).toBe(1);
  });

  it('shows a refusal at once and keeps selling, even if nothing else answers', async () => {
    openShop();
    renderPage();
    await findPiece();
    server.use(
      http.post(PURCHASE, () => refusedWith(409)),
      http.get(OWN, never),
      http.get(STOREFRONT, never)
    );
    await typist().click(blackButton()!);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("That piece isn't on sale right now.");
    expect(blackButton()).toBeEnabled();
    expect(navyButton()).toBeEnabled();
    await pass(60);
    expect(alert).toBeInTheDocument();
  });
});

describe('Bridleway Clothiers when the rack changes during a purchase (Equoria-e31ko.18)', () => {
  it('shows the refusal above Coming soon, with focus on it, when every piece has left', async () => {
    const { held } = await pressAndHold(() => refusedWith(409));
    server.use(http.get(STOREFRONT, noPieces));
    held.open();
    const soon = await screen.findByTestId('bridleway-clothiers-coming-soon');
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("That piece isn't on sale right now.");
    expect(alert.compareDocumentPosition(soon)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expect(document.activeElement).toContainElement(alert));
    expect(document.body).not.toHaveFocus();
  });

  it('follows the refusal with focus when the color leaves the rack a moment later', async () => {
    const { held } = await pressAndHold(() => refusedWith(409));
    const list = gate();
    server.use(
      http.get(STOREFRONT, async () => {
        await list.opened;
        return catalogOfColors([navy]);
      })
    );
    held.open();
    await screen.findByRole('alert');
    await waitFor(() => expect(blackButton()).toHaveFocus());
    list.open();
    await waitFor(() => expect(blackButton()).not.toBeInTheDocument());
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("That piece isn't on sale right now.");
    await waitFor(() => expect(document.activeElement).toContainElement(alert));
  });

  it('says a saved piece is hers, not that the shop could not be reached, when it has left the rack', async () => {
    const { held } = await pressAndHold(() => HttpResponse.error());
    server.use(http.get(STOREFRONT, noPieces));
    held.open();
    await screen.findByTestId('bridleway-clothiers-coming-soon');
    const owned = await screen.findByText('That piece is in your wardrobe.');
    await waitFor(() => expect(owned).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a player who returns mid-purchase why nothing can be bought, until it is finished', async () => {
    const words = 'Your last purchase is still being finished. You can buy again in a moment.';
    const answer = gate();
    const books = shopWithBooks(async () => {
      await answer.opened;
      return bought();
    });
    const qc = newClient();
    const user = userEvent.setup();
    const visit = renderPage(qc);
    await findPiece();
    await user.click(blackButton()!);
    await waitFor(() => expect(books.charges).toBe(1));
    // The button she pressed says it is busy; the words are for a visit with no such button.
    expect(screen.queryByText(words)).not.toBeInTheDocument();
    visit.unmount();
    renderPage(qc);
    await findPiece();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(navyButton()).toBeDisabled();
    answer.open();
    await waitFor(() => expect(navyButton()).toBeEnabled());
    expect(screen.queryByText(words)).not.toBeInTheDocument();
  });
});
