/**
 * Bridleway Clothiers reads the wardrobe again after a purchase whose answer was lost, and
 * sells nothing until then (Equoria-e31ko.18). That wait has one limit, 20 seconds in all: a
 * redraw, leaving and returning, or a retry never lengthens it. After it she can press again,
 * and is still charged once. The app's own client throughout, so failed reads are retried.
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
  black,
  blackButton,
  bought,
  findPiece,
  gate,
  jacket,
  navyButton,
  ok,
  refusedWith,
  renderPage,
  shopWithBooks,
} from './clothiersShop.testHelpers';

const never = () => new Promise<never>(() => {});
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const typist = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const wardrobeError = () => screen.queryByTestId('bridleway-clothiers-wardrobe-error');
const onlyBlackLeft = () => ok({ price: 500, pieces: [{ item: jacket, colors: [black] }] });
const lostAnswer = () => HttpResponse.error();

/** Answers the wardrobe reads in order; the last answer is given to every later read too. */
function wardrobeAnswers(...answers: (() => Response | Promise<Response>)[]) {
  const reads = { count: 0 };
  server.use(
    http.get(OWN, () => {
      const answer = answers[Math.min(reads.count, answers.length - 1)];
      reads.count += 1;
      return answer();
    })
  );
  return reads;
}

function expectTryAgain() {
  const failed = wardrobeError();
  expect(failed).toHaveTextContent("Your wardrobe didn't load");
  expect(failed).toHaveTextContent("Can't reach the stable");
  const again = within(failed!).getByRole('button', { name: 'Try Again' });
  expect(again).toBeEnabled();
  return again;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
  authSessionState.clear();
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  authSessionState.clear();
});

describe('the wait for the wardrobe ends after 20 seconds in all', () => {
  it('when the page redraws before a retry that goes silent', async () => {
    shopWithBooks(lostAnswer);
    renderPage(createAppQueryClient());
    await findPiece();
    const reads = wardrobeAnswers(lostAnswer, never);
    server.use(http.get(STOREFRONT, onlyBlackLeft));
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    await waitFor(() => expect(navyButton()).not.toBeInTheDocument());
    await pass(3);
    await waitFor(() => expect(reads.count).toBe(2));
    expect(wardrobeError()).not.toBeInTheDocument();
    await pass(18);
    expectTryAgain();
  });

  it('when the page redraws in the middle of a retry, and the next one goes silent', async () => {
    shopWithBooks(lostAnswer);
    renderPage(createAppQueryClient());
    await findPiece();
    const retry = gate();
    const rack = gate();
    const reads = wardrobeAnswers(
      lostAnswer,
      async () => {
        await retry.opened;
        return lostAnswer();
      },
      never
    );
    server.use(
      http.get(STOREFRONT, async () => {
        await rack.opened;
        return onlyBlackLeft();
      })
    );
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    await pass(2);
    await waitFor(() => expect(reads.count).toBe(2));
    rack.open();
    await waitFor(() => expect(navyButton()).not.toBeInTheDocument());
    retry.open();
    await pass(4);
    await waitFor(() => expect(reads.count).toBe(3));
    expect(wardrobeError()).not.toBeInTheDocument();
    await pass(15);
    expectTryAgain();
  });

  it('when she leaves the shop and comes back before a retry', async () => {
    shopWithBooks(lostAnswer);
    const qc = createAppQueryClient();
    const visit = renderPage(qc);
    await findPiece();
    const reads = wardrobeAnswers(lostAnswer, never);
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    visit.unmount();
    renderPage(qc);
    await findPiece();
    expect(screen.getByText(/your last purchase is still being finished/i)).toBeInTheDocument();
    await pass(3);
    await waitFor(() => expect(reads.count).toBe(2));
    await pass(18);
    expectTryAgain();
  });

  it('when she leaves and comes back while offline, counted from being online again', async () => {
    shopWithBooks(() => {
      onlineManager.setOnline(false);
      return lostAnswer();
    });
    const qc = createAppQueryClient();
    const visit = renderPage(qc);
    await findPiece();
    const reads = wardrobeAnswers(never);
    await typist().click(blackButton()!);
    await waitFor(() => expect(onlineManager.isOnline()).toBe(false));
    await pass(1);
    visit.unmount();
    renderPage(qc);
    await findPiece();
    await pass(60);
    expect(wardrobeError()).not.toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(reads.count).toBe(1));
    await pass(15);
    expect(wardrobeError()).not.toBeInTheDocument();
    await pass(6);
    expectTryAgain();
  });

  it('when a slow read fails late: the retry gets only what is left', async () => {
    shopWithBooks(lostAnswer);
    renderPage(createAppQueryClient());
    await findPiece();
    const slow = gate();
    const reads = wardrobeAnswers(async () => {
      await slow.opened;
      return lostAnswer();
    }, never);
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    await pass(16);
    slow.open();
    await pass(2);
    await waitFor(() => expect(reads.count).toBe(2));
    expect(wardrobeError()).not.toBeInTheDocument();
    await pass(3);
    expectTryAgain();
  });
});

describe('pressing again after the limit', () => {
  it('sends the same key and is charged once, after a line that stayed silent', async () => {
    const books = shopWithBooks(bought);
    const keys: (string | null)[] = [];
    let charges = 0;
    // The first purchase reaches the server, whose answer never comes. Whether it was saved
    // is unknown to her: the wardrobe does not show it until the repeat is answered.
    server.use(
      http.post(PURCHASE, ({ request }) => {
        const key = request.headers.get('Idempotency-Key');
        const isRepeat = keys.includes(key);
        keys.push(key);
        if (!isRepeat) {
          charges += 1;
          return never();
        }
        books.entries = [
          { id: 'attirefixture01', itemId: jacket, color: black, itemLabel: 'x', colorLabel: 'x' },
        ];
        return bought();
      })
    );
    const qc = createAppQueryClient();
    const visit = renderPage(qc);
    await findPiece();
    const reads = wardrobeAnswers(never);
    await typist().click(blackButton()!);
    await waitFor(() => expect(keys).toHaveLength(1));
    await pass(21);
    await waitFor(() => expect(reads.count).toBe(1));
    await pass(21);

    // Still silent: the words stay, and Try Again can be pressed as often as she likes.
    await typist().click(expectTryAgain());
    await waitFor(() => expect(reads.count).toBe(2));
    await pass(120);
    await typist().click(expectTryAgain());
    await waitFor(() => expect(reads.count).toBe(3));

    // Leaving and returning does not bring back the gray buttons.
    visit.unmount();
    renderPage(qc);
    await waitFor(() => expect(wardrobeError()).toBeInTheDocument());
    server.use(http.get(OWN, () => ok({ avatar: null, entries: books.entries })));
    await typist().click(expectTryAgain());
    await findPiece();
    expect(blackButton()).toBeEnabled();

    await typist().click(blackButton()!);
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(keys).toEqual([`first:${jacket}:${black}`, `first:${jacket}:${black}`]);
    expect(charges).toBe(1);
  });
});

describe('a refusal reads the wardrobe behind the scenes', () => {
  /** The first answer is lost and the wardrobe read misses the save; she can press again. */
  async function firstAnswerLost() {
    const books = shopWithBooks(lostAnswer);
    renderPage(createAppQueryClient());
    await findPiece();
    const reads = wardrobeAnswers(() => ok({ avatar: null, entries: [] }));
    await typist().click(blackButton()!);
    expect(await screen.findByRole('alert')).toHaveTextContent(/can't reach the stable/i);
    expect(reads.count).toBe(1);
    server.use(http.post(PURCHASE, () => refusedWith(429)));
    return books;
  }

  it('and shows a piece that was already saved and paid for', async () => {
    const books = await firstAnswerLost();
    const wardrobe = gate();
    wardrobeAnswers(async () => {
      await wardrobe.opened;
      return ok({ avatar: null, entries: books.entries });
    });
    await typist().click(blackButton()!);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/slow down/i));
    expect(blackButton()).toBeEnabled();
    wardrobe.open();
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(books.charges).toBe(1);
  });

  it('and keeps the refusal in view when that read fails', async () => {
    await firstAnswerLost();
    const reads = wardrobeAnswers(lostAnswer);
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    await pass(60);
    expect(screen.getByRole('alert')).toHaveTextContent(/slow down/i);
    expect(wardrobeError()).not.toBeInTheDocument();
    expect(blackButton()).toBeEnabled();
  });

  it('and drops an old answer that comes after a newer one', async () => {
    const books = await firstAnswerLost();
    const old = gate();
    const oldAnswered = vi.fn();
    const reads = wardrobeAnswers(
      async () => {
        await old.opened;
        oldAnswered();
        return ok({ avatar: null, entries: [] });
      },
      () => ok({ avatar: null, entries: books.entries })
    );
    await typist().click(blackButton()!);
    await waitFor(() => expect(reads.count).toBe(1));
    server.use(http.post(PURCHASE, lostAnswer));
    await typist().click(blackButton()!);
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    old.open();
    await waitFor(() => expect(oldAnswered).toHaveBeenCalled());
    await pass(1);
    expect(screen.getByText('In your wardrobe')).toBeInTheDocument();
  });
});
