/**
 * A key kept from before a reload never takes the next press (Equoria-lfmj1). A purchase or
 * craft was paid, the page was loaded again before it heard so, and the key of that press is
 * still in the tab. When the page already shows what that press did, the next press is one of
 * its own: done and charged. Within one page load a retry is never charged twice, also when
 * another player signed in between.
 *
 * The real page, hooks and API client run; MSW is the HTTP boundary. The stubbed Leathersmith
 * keeps books for each player by the server's rules: a repeat of a paid press is answered as
 * done, uncharged and, for a craft, without the item; a wrong `have` is refused.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { defaultScheduler, notifyManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { noteSignedOut } from '@/lib/keptPage';
import { endSession } from '@/lib/sessionEnd';
import {
  base,
  BUY,
  CRAFT,
  MATERIALS,
  newClient,
  ok,
  recipe,
  refused,
  renderPage,
  ruledPrices,
} from './materialShop.testHelpers';

const lace = { material: 'snowflakeLace', name: 'Snowflake Lace' };
const themedHalter = 'basic-halter-snowflakeLace';
const lost = () => HttpResponse.error() as unknown as Response;

interface Body {
  material?: string;
  recipeId?: string;
  have?: number;
}

const newBooks = () => ({
  leather: 3,
  lace: 5,
  money: 1000,
  charges: 0,
  /** The Idempotency-Key of each request, in order. */
  keys: [] as string[],
  paid: new Set<string>(),
});

/** `hears` is what the browser hears once a request is on the books, numbered from 1. */
function openWorkshop() {
  const books: Record<string, ReturnType<typeof newBooks>> = { u1: newBooks(), u2: newBooks() };
  const workshop = {
    books,
    signedIn: 'u1',
    hears: undefined as undefined | ((_answer: Response, _request: number) => Response),
  };
  const mine = () => books[workshop.signedIn];
  const shelf = () => ({ leather: mine().leather, cloth: 2, dye: 2, metal: 0, thread: 1 });
  const pieces = () => ({ ...lace, quantity: mine().lace });

  const take = async ({ request }: { request: Request }) => {
    const body = (await request.json()) as Body;
    const book = mine();
    const key = request.headers.get('Idempotency-Key')!;
    book.keys.push(key);
    const nth = book.keys.length;
    const isPurchase = body.material !== undefined;
    const isThemed = body.recipeId === themedHalter;
    const [fee, goods, change] = isPurchase
      ? ([20, 'leather', 1] as const)
      : ([75, isThemed ? 'lace' : 'leather', -1] as const);
    const press = `${key}:${body.material ?? body.recipeId}`;
    const isRepeat = book.paid.has(press);
    if (!isRepeat) {
      if (body.have !== undefined && body.have !== book[goods]) return refused('stockChanged', 409);
      if (book.money < fee) return refused('insufficientFunds', 400);
      book.paid.add(press);
      book.money -= fee;
      book[goods] += change;
      book.charges += 1;
    }
    const answer = ok(
      isPurchase
        ? { material: 'leather', have: book.leather, remainingMoney: book.money }
        : {
            ...(isRepeat ? {} : { item: { id: `made-${book.charges}` } }),
            remainingMaterials: shelf(),
            ...(isThemed ? { remainingPieces: pieces() } : {}),
            coinsSpent: fee,
            newBalance: book.money,
          }
    ) as unknown as Response;
    return workshop.hears ? workshop.hears(answer, nth) : answer;
  };

  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({
        status: 'success',
        data: { user: { id: workshop.signedIn, money: mine().money } },
      })
    ),
    http.get(MATERIALS, () =>
      ok({ materials: shelf(), workshopTier: 0, forSale: ruledPrices, themed: [pieces()] })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      ok({
        workshopTier: 0,
        recipes: [{ ...recipe('basic-halter', 'Basic Halter', { leather: 1 }), affordable: true }],
        themedRecipes: [
          {
            id: themedHalter,
            name: 'Snowflake Lace Halter',
            description: 'A halter.',
            material: lace.material,
            materialName: lace.name,
            pieces: 1,
            cost: 75,
            locked: false,
          },
        ],
      })
    ),
    http.post(BUY, take),
    http.post(CRAFT, take)
  );
  return workshop;
}

const kinds = [
  {
    kind: 'Buy',
    press: 'material-purchase:leather:1',
    url: BUY,
    body: { material: 'leather', quantity: 1, have: 3, price: 20 },
    button: 'Leather: Buy 1 for 20 EQ',
    fee: 20,
  },
  {
    kind: 'an ordinary Craft',
    press: 'craft:basic-halter',
    url: CRAFT,
    body: { recipeId: 'basic-halter' },
    button: 'Craft for 75 EQ',
    fee: 75,
  },
  {
    kind: 'a themed Craft',
    press: `craft:${themedHalter}`,
    url: CRAFT,
    body: { recipeId: themedHalter, have: 5 },
    button: 'Snowflake Lace Halter: Craft for 75 EQ',
    fee: 75,
  },
];
type Kind = (typeof kinds)[number];
const [purchase, ordinary, themed] = kinds;

/** The key u1's tab still holds from a page that was loaded before this one. */
async function keyFromBefore({ press }: Kind): Promise<string> {
  vi.resetModules();
  const pageBefore = await import('@/lib/utils/pressKey');
  return pageBefore.pressKeyFor(press, 'u1');
}

/** The request of the page before, reaching the shop now. */
const arrive = ({ url, body }: Kind, key: string) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  });

/** One press, until the page has heard and read everything again. */
async function press({ button }: Kind) {
  await waitFor(() => expect(screen.getByRole('button', { name: button })).toBeEnabled());
  // The page is u1's only once the profile has answered.
  await waitFor(() => expect(window.localStorage.getItem('equoria:signedInPlayer')).toBeTruthy());
  await userEvent.click(screen.getByRole('button', { name: button }));
  await waitFor(() => expect(screen.getByRole('button', { name: button })).toBeEnabled());
}

beforeEach(() => window.sessionStorage.clear());

describe.each(kinds)('$kind after the page was loaded again', (kind) => {
  it('is a press of its own when the page shows what the paid one did', async () => {
    const { u1 } = openWorkshop().books;
    const key = await keyFromBefore(kind);
    await arrive(kind, key);
    renderPage();
    await press(kind);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(u1.charges).toBe(2);
    expect(u1.money).toBe(1000 - 2 * kind.fee);
    expect(u1.keys.at(-1)).not.toBe(key);
    // And so is the one after it.
    await press(kind);
    expect(u1.charges).toBe(3);
    expect(new Set(u1.keys).size).toBe(3);
  });

  it('is the paid press when the page was read before that one was saved', async () => {
    const { u1 } = openWorkshop().books;
    const key = await keyFromBefore(kind);
    renderPage();
    await screen.findByRole('button', { name: kind.button });
    await arrive(kind, key);
    await press(kind);
    expect(u1.keys).toEqual([key, key]);
    expect(u1.charges).toBe(1);
    await press(kind);
    expect(u1.charges).toBe(2);
  });

  it('is done once when the request before it never arrived, and the next one is new', async () => {
    const { u1 } = openWorkshop().books;
    const key = await keyFromBefore(kind);
    renderPage();
    await press(kind);
    expect(u1.keys).toEqual([key]);
    expect(u1.charges).toBe(1);
    await press(kind);
    expect(u1.charges).toBe(2);
    expect(u1.keys[1]).not.toBe(key);
  });

  it('is charged once when its own answer is lost', async () => {
    const workshop = openWorkshop();
    const { u1 } = workshop.books;
    await arrive(kind, await keyFromBefore(kind));
    renderPage();
    // 1 is the page before, 2 its repeat, 3 the new press.
    workshop.hears = (answer, nth) => (nth === 3 ? lost() : answer);
    await press(kind);
    if (screen.queryByRole('alert')) await press(kind);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(u1.charges).toBe(2);
    expect(u1.keys[3]).toBe(u1.keys[2]);
  });
});

describe('a press that only looks like a repeat', () => {
  it('an ordinary craft that leaves the counts shown, since another tab bought leather, is made once', async () => {
    const { u1 } = openWorkshop().books;
    await keyFromBefore(ordinary);
    renderPage();
    await screen.findByRole('button', { name: ordinary.button });
    u1.leather += 1;
    await press(ordinary);
    expect(u1).toMatchObject({ charges: 1, leather: 3 });
  });

  it('a themed craft whose answer is lost while a show gives a piece back is made once', async () => {
    const workshop = openWorkshop();
    const { u1 } = workshop.books;
    await keyFromBefore(themed);
    workshop.hears = (answer, nth) => {
      if (nth > 1) return answer;
      u1.lace += 1;
      return lost();
    };
    renderPage();
    await press(themed);
    expect(u1).toMatchObject({ charges: 1, lace: 5 });
  });
});

describe('a new press after a reload that the shop turns down', () => {
  it('shows as refused, and its key buys later', async () => {
    const { u1 } = openWorkshop().books;
    u1.money = 20;
    await arrive(purchase, await keyFromBefore(purchase));
    renderPage();
    await press(purchase);
    expect(screen.getByRole('alert')).toHaveTextContent(/EQ/);
    expect(screen.getByText('You have 4')).toBeInTheDocument();
    expect(u1).toMatchObject({ charges: 1, money: 0 });
    u1.money = 100;
    await press(purchase);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(u1).toMatchObject({ charges: 2, money: 80, leather: 5 });
  });
});

describe('another player signs in on the page between a press and its retry', () => {
  it.each(kinds)('$kind: the first player is charged once', async (kind) => {
    const workshop = openWorkshop();
    const { u1, u2 } = workshop.books;
    // Saved, but no answer ever gets through to the first player. Another tab uses the leather
    // she bought, so the count cannot tell her either.
    workshop.hears = (_answer, nth) => {
      if (kind === purchase && nth === 1) u1.leather -= 1;
      return lost();
    };
    const visitAs = (player: string) => {
      noteSignedOut();
      workshop.signedIn = player;
      return renderPage();
    };
    const first = visitAs('u1');
    await press(kind);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    const [key] = u1.keys;
    first.unmount();

    workshop.hears = undefined;
    const second = visitAs('u2');
    await press(kind);
    expect(u2.charges).toBe(1);
    expect(u2.keys[0]).not.toBe(key);
    second.unmount();

    visitAs('u1');
    await press(kind);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(new Set(u1.keys)).toEqual(new Set([key]));
    expect(u1.charges).toBe(1);
  });

  it('while a lost purchase is checked: nothing is sent for the second player', async () => {
    const workshop = openWorkshop();
    const { u1, u2 } = workshop.books;
    workshop.hears = () => lost();
    u2.leather = 4;
    const client = newClient();
    renderPage(client);
    await screen.findByRole('button', { name: purchase.button });
    await waitFor(() => expect(window.localStorage.getItem('equoria:signedInPlayer')).toBe('u1'));
    server.use(
      http.get(
        MATERIALS,
        () => {
          endSession(client, 'signed-out-elsewhere');
          workshop.signedIn = 'u2';
          return HttpResponse.error();
        },
        { once: true }
      )
    );
    await userEvent.click(screen.getByRole('button', { name: purchase.button }));
    await waitFor(() => expect(workshop.signedIn).toBe('u2'));
    await screen.findByText('You have 4');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(u1.charges).toBe(1);
    expect(u2).toMatchObject({ charges: 0, keys: [] });
  });

  it('the page shows the second player, also when it hears of the lost purchase only after the change', async () => {
    const workshop = openWorkshop();
    workshop.hears = () => lost();
    workshop.books.u2.leather = 4;
    const client = newClient();
    renderPage(client);
    await screen.findByRole('button', { name: purchase.button });
    await waitFor(() => expect(window.localStorage.getItem('equoria:signedInPlayer')).toBe('u1'));
    server.use(
      http.get(
        MATERIALS,
        () => {
          endSession(client, 'signed-out-elsewhere');
          workshop.signedIn = 'u2';
          tellThePage();
          return HttpResponse.error();
        },
        { once: true }
      )
    );
    // Everything TanStack would tell the page waits, as when the answers beat its timer.
    const untold: (() => void)[] = [];
    const tellThePage = () => {
      notifyManager.setScheduler(defaultScheduler);
      untold.splice(0).forEach((tell) => defaultScheduler(tell));
    };
    notifyManager.setScheduler((tell) => untold.push(tell));
    try {
      await userEvent.click(screen.getByRole('button', { name: purchase.button }));
      await waitFor(() => expect(workshop.signedIn).toBe('u2'));
    } finally {
      tellThePage();
    }
    expect(await screen.findByText('You have 4')).toBeInTheDocument();
  });
});
