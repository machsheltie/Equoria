/**
 * Pressing Craft again on an ordinary recipe after an answer was lost makes no second item
 * (Equoria-hmm14.4). The page names each press with a key and keeps it until the workshop
 * says it is made. The stubbed craft below remembers made keys, as the server does.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { CRAFT, ok, openShop, refused, renderPage, row } from './materialShop.testHelpers';

beforeEach(() => window.sessionStorage.clear());

/** The halter takes one leather. `answer` is what the browser hears for each request, from 1. */
function openWorkshop(answer: (_made: () => Response, _request: number) => Response) {
  const books = openShop();
  const crafts = { keys: [] as (string | null)[], made: 0 };
  const madeKeys = new Set<string>();
  server.use(
    http.post(CRAFT, ({ request }) => {
      const key = request.headers.get('Idempotency-Key');
      crafts.keys.push(key);
      const make = () => {
        if (!key || !madeKeys.has(key)) {
          crafts.made += 1;
          books.shelf.leather -= 1;
          books.money -= 75;
          if (key) madeKeys.add(key);
        }
        return ok({ newBalance: books.money });
      };
      return answer(make, crafts.keys.length);
    })
  );
  return { books, crafts };
}

const craftButton = () => screen.getByRole('button', { name: 'Craft for 75 EQ' });

async function pressCraft(user: ReturnType<typeof userEvent.setup>, presses: { keys: unknown[] }) {
  const before = presses.keys.length;
  await waitFor(() => expect(craftButton()).toBeEnabled());
  await user.click(craftButton());
  await waitFor(() => expect(presses.keys.length).toBe(before + 1));
  await waitFor(() => expect(craftButton()).toBeEnabled());
}

describe('pressing Craft again on an ordinary recipe', () => {
  it('after a lost answer: the same key, one item, one charge; the next press makes another', async () => {
    const { books, crafts } = openWorkshop((make, nth) => {
      const made = make();
      return nth === 1 ? (HttpResponse.error() as unknown as Response) : made;
    });
    books.shelf.leather = 3;
    const user = userEvent.setup();
    renderPage();
    await row('Leather');
    await pressCraft(user, crafts);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await pressCraft(user, crafts);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(crafts.keys[0]).toBeTruthy();
    expect(crafts.keys).toEqual([crafts.keys[0], crafts.keys[0]]);
    expect(crafts.made).toBe(1);
    expect(books).toMatchObject({ money: 925, shelf: { leather: 2 } });

    await pressCraft(user, crafts);
    expect(crafts.keys[2]).not.toBe(crafts.keys[0]);
    expect(crafts.made).toBe(2);
  });

  it('after the workshop said it failed (503): shown as failed, then the same key makes it', async () => {
    const { books, crafts } = openWorkshop((make, nth) => (nth === 1 ? refused('', 503) : make()));
    const user = userEvent.setup();
    renderPage();
    await row('Leather');
    await pressCraft(user, crafts);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(crafts.made).toBe(0);
    await pressCraft(user, crafts);
    expect(crafts.keys[0]).toBeTruthy();
    expect(crafts.keys).toEqual([crafts.keys[0], crafts.keys[0]]);
    expect(books).toMatchObject({ money: 925, shelf: { leather: 1 } });
  });
});
