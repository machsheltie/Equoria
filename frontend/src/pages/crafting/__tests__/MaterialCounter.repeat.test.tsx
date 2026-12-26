/**
 * Pressing Buy again after an answer was lost is not charged again (Equoria-7apqc). The
 * page names each press with a key and keeps it until the shop says it is bought. The
 * stubbed shop in materialShop.testHelpers remembers paid keys, as the server does.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { BUY, buyButton, ok, openShop, renderPage, row } from './materialShop.testHelpers';

beforeEach(() => window.sessionStorage.clear());

/** The first purchase is saved and its answer lost; another tab's craft then uses one leather. */
function shopThatLosesTheFirstAnswer() {
  let lost = false;
  const books: ReturnType<typeof openShop> = openShop({
    answer: (saved) => {
      if (lost) return ok(saved);
      lost = true;
      books.shelf.leather -= 1;
      return HttpResponse.error();
    },
  });
  return books;
}

async function pressBuy(user: ReturnType<typeof userEvent.setup>) {
  const leather = await row('Leather');
  await user.click(buyButton(leather));
  await waitFor(() => expect(buyButton(leather)).toBeEnabled());
  return leather;
}

describe('pressing Buy again', () => {
  it('after a lost answer and a craft in another tab: the same key, one charge, and it shows as bought', async () => {
    const books = shopThatLosesTheFirstAnswer();
    const user = userEvent.setup();
    renderPage();
    const leather = await pressBuy(user);
    expect(within(leather).getByRole('alert')).toBeInTheDocument();
    await pressBuy(user);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You now have 2 leather.');
    expect(books.keys[0]).toBeTruthy();
    expect(books.keys).toEqual([books.keys[0], books.keys[0]]);
    expect(books).toMatchObject({ charges: 1, money: 980 });
    // That press is settled: the next one buys more.
    await pressBuy(user);
    expect(leather).toHaveTextContent('You have 3');
    expect(books.keys[2]).not.toBe(books.keys[0]);
    expect(books).toMatchObject({ charges: 2, money: 960 });
  });

  it('after leaving the workshop and coming back: still the same key', async () => {
    const books = shopThatLosesTheFirstAnswer();
    const user = userEvent.setup();
    const visit = renderPage();
    await pressBuy(user);
    visit.unmount();
    renderPage();
    await pressBuy(user);
    expect(books.keys).toEqual([books.keys[0], books.keys[0]]);
    expect(books.charges).toBe(1);
  });

  it('after a purchase the shop answered: a new key and a new charge', async () => {
    const books = openShop();
    const user = userEvent.setup();
    renderPage();
    await pressBuy(user);
    const leather = await pressBuy(user);
    expect(leather).toHaveTextContent('You have 4');
    expect(new Set(books.keys).size).toBe(2);
    expect(books.charges).toBe(2);
  });

  it('after a lost answer the page found out for itself: a new key and a new charge', async () => {
    let lost = false;
    const books = openShop({
      answer: (saved) => {
        if (lost) return ok(saved);
        lost = true;
        return HttpResponse.error();
      },
    });
    const user = userEvent.setup();
    renderPage();
    const leather = await pressBuy(user);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await pressBuy(user);
    expect(leather).toHaveTextContent('You have 4');
    expect(new Set(books.keys).size).toBe(2);
    expect(books.charges).toBe(2);
  });

  it('after the request never arrived: the same key, and it sells', async () => {
    const books = openShop();
    const neverArrived: (string | null)[] = [];
    server.use(
      http.post(
        BUY,
        ({ request }) => {
          neverArrived.push(request.headers.get('Idempotency-Key'));
          return HttpResponse.error();
        },
        { once: true }
      )
    );
    const user = userEvent.setup();
    renderPage();
    await pressBuy(user);
    const leather = await pressBuy(user);
    expect(leather).toHaveTextContent('You have 3');
    expect(neverArrived[0]).toBeTruthy();
    expect(books.keys).toEqual(neverArrived);
    expect(books.charges).toBe(1);
  });

  it('a shop that says it failed (503) is believed, though another tab bought as much', async () => {
    const books = openShop();
    server.use(
      http.post(
        BUY,
        () => {
          books.shelf.leather += 1;
          return HttpResponse.json({ success: false, message: 'server words' }, { status: 503 });
        },
        { once: true }
      )
    );
    const user = userEvent.setup();
    renderPage();
    const leather = await pressBuy(user);
    expect(within(leather).getByRole('alert')).toBeInTheDocument();
    expect(leather).toHaveTextContent('You have 3');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(books.charges).toBe(0);
  });

  it('is not called bought when it never arrived and another tab bought as much', async () => {
    const books = openShop();
    const neverArrived: (string | null)[] = [];
    server.use(
      http.post(
        BUY,
        ({ request }) => {
          neverArrived.push(request.headers.get('Idempotency-Key'));
          books.shelf.leather += 1;
          return HttpResponse.error();
        },
        { once: true }
      )
    );
    const user = userEvent.setup();
    renderPage();
    const leather = await pressBuy(user);
    expect(within(leather).getByRole('alert')).toHaveTextContent(
      'Your shelf just changed. Here is what you have now.'
    );
    expect(leather).toHaveTextContent('You have 3');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    // The page asked the shop about that same press, and only that.
    expect(books.keys).toEqual(neverArrived);
    expect(books.charges).toBe(0);
  });

  it('with another quantity: a purchase of its own', async () => {
    const books = shopThatLosesTheFirstAnswer();
    const user = userEvent.setup();
    renderPage();
    const leather = await pressBuy(user);
    await user.click(within(leather).getByRole('button', { name: 'One more leather' }));
    await pressBuy(user);
    expect(leather).toHaveTextContent('You have 4');
    expect(new Set(books.keys).size).toBe(2);
    expect(books).toMatchObject({ charges: 2, money: 940 });
  });
});
