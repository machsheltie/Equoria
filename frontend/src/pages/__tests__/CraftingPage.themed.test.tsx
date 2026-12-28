/**
 * Themed materials at the Leathersmith (Equoria-hmm14.4; Q-DESK-981 A, 937).
 *
 * The real page, hooks and API client run; MSW is the HTTP boundary. The workshop keeps its
 * own books by the server's rule: a themed craft whose `have` is not the count on the books
 * is refused, and nothing is taken; a repeat of a press that was made (same key and recipe)
 * is answered as made, and nothing is taken.
 */

import React from 'react';
import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const materialNames = {
  snowflakeLace: 'Snowflake Lace',
  copperStuds: 'Copper Studs',
  laurelGold: 'Laurel Gold',
};
type Pieces = Partial<Record<keyof typeof materialNames, number>>;

const items = [
  { base: 'basic-halter', noun: 'Halter', pieces: 1, cost: 75, tier: 0, bonus: '+2 presentation' },
  { base: 'cloth-blanket', noun: 'Blanket', pieces: 4, cost: 120, tier: 0, comingSoon: true },
  { base: 'precision-bridle', noun: 'Precision Bridle', pieces: 5, cost: 400, tier: 2 },
];

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = (status: number, code?: string) =>
  HttpResponse.json(
    { success: false, message: 'server words', ...(code ? { data: { code } } : {}) },
    { status }
  );

interface CraftBody {
  recipeId: string;
  have: number;
}

const answerLost = () => HttpResponse.error() as unknown as Response;

/**
 * `arrives` answers a request, numbered from 1, before the workshop sees it. `answer` is what
 * the browser hears after a craft is saved. `pieces: null` and `knowsKeys: false`: an older
 * server.
 */
function openWorkshop({
  pieces = {},
  money = 1000,
  arrives,
  answer,
  knowsKeys = true,
}: {
  pieces?: Pieces | null;
  money?: number;
  arrives?: (_request: number) => Response | undefined;
  answer?: (_saved: unknown, _request: number) => Response | Promise<Response>;
  knowsKeys?: boolean;
} = {}) {
  const books = {
    pieces: { ...pieces } as Pieces,
    money,
    sent: [] as CraftBody[],
    /** The Idempotency-Key of each craft sent. */
    keys: [] as (string | null)[],
    made: 0,
  };
  const madePresses = new Set<string>();
  const held = () =>
    (Object.keys(materialNames) as (keyof typeof materialNames)[])
      .filter((material) => (books.pieces[material] ?? 0) > 0)
      .map((material) => ({
        material,
        name: materialNames[material],
        quantity: books.pieces[material]!,
      }));
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: 'u1', money: books.money } } })
    ),
    http.get(`${base}/api/v1/crafting/materials`, () =>
      ok({
        workshopTier: 0,
        materials: { leather: 5, cloth: 5, dye: 5, metal: 5, thread: 5 },
        ...(pieces ? { themed: held() } : {}),
      })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      ok({
        workshopTier: 0,
        recipes: [],
        ...(pieces
          ? {
              themedRecipes: held().flatMap(({ material, name, quantity }) =>
                items.map(({ base: baseId, noun, ...item }) => ({
                  ...item,
                  id: `${baseId}-${material}`,
                  name: `${name} ${noun}`,
                  description: `The finish of the ${name} ${noun}.`,
                  material,
                  materialName: name,
                  have: quantity,
                  locked: item.tier > 0,
                  ...(item.tier > 0 ? { lockReason: 'Not yet available at your workshop' } : {}),
                  affordable: item.tier === 0 && quantity >= item.pieces,
                }))
              ),
            }
          : {}),
      })
    ),
    http.post(`${base}/api/v1/crafting/craft`, async ({ request }) => {
      const body = (await request.json()) as CraftBody;
      books.sent.push(body);
      const material = body.recipeId.split('-').at(-1) as keyof typeof materialNames;
      const item = items.find((entry) => body.recipeId === `${entry.base}-${material}`)!;
      const key = request.headers.get('Idempotency-Key');
      books.keys.push(key);
      const nth = books.sent.length;
      const turnedAway = arrives?.(nth);
      if (turnedAway) return turnedAway;
      const madeNow = () => ({
        remainingPieces: {
          material,
          name: materialNames[material],
          quantity: books.pieces[material] ?? 0,
        },
        coinsSpent: item.cost,
        newBalance: books.money,
      });
      const press = `${key}:${body.recipeId}`;
      if (knowsKeys && key && madePresses.has(press)) {
        return answer ? answer(madeNow(), nth) : ok(madeNow());
      }
      const have = books.pieces[material] ?? 0;
      if (body.have !== have) return refused(409, 'stockChanged');
      if (have < item.pieces) return refused(400, 'notEnoughPieces');
      if (books.money < item.cost) return refused(400);
      books.pieces[material] = have - item.pieces;
      books.money -= item.cost;
      books.made += 1;
      madePresses.add(press);
      const saved = {
        item: { id: 'made', name: `${materialNames[material]} ${item.noun}` },
        ...madeNow(),
      };
      return answer ? answer(saved, nth) : ok(saved);
    })
  );
  return books;
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CraftingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const section = () => screen.findByRole('region', { name: 'Themed tack' });
const item = (name: string) => screen.findByRole('listitem', { name });
const craftButton = (row: HTMLElement) => within(row).getByRole('button', { name: /craft for/i });

beforeEach(() => window.sessionStorage.clear());

describe('Themed materials at the Leathersmith', () => {
  it('says how to win some to a player who holds none', async () => {
    openWorkshop();
    renderPage();
    const words = await section();
    expect(words).toHaveTextContent(
      'Each month’s theme shows give a material of their own. Place in the top three to bring some home.'
    );
    expect(within(words).queryByRole('button')).not.toBeInTheDocument();
    expect(within(words).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('says nothing about them when the server does not send them', async () => {
    openWorkshop({ pieces: null });
    renderPage();
    await screen.findByText('Material Stockpile');
    expect(screen.queryByText('Themed tack')).not.toBeInTheDocument();
  });

  it('names each material held, its count, and what it can make, with no code name', async () => {
    openWorkshop({ pieces: { snowflakeLace: 3, copperStuds: 1 } });
    renderPage();
    const words = await section();
    const lace = within(words).getByRole('group', { name: 'Snowflake Lace, 3 pieces' });
    expect(within(lace).getAllByRole('listitem')).toHaveLength(3);
    expect(within(words).getByRole('group', { name: 'Copper Studs, 1 piece' })).toBeInTheDocument();

    const halter = await item('Snowflake Lace Halter');
    expect(halter).toHaveTextContent('The finish of the Snowflake Lace Halter.');
    expect(halter).toHaveTextContent('+2 presentation');
    expect(halter).toHaveTextContent('Takes 1 piece. You have 3.');
    expect(craftButton(halter)).toHaveTextContent('Craft for 75 EQ');
    expect(craftButton(halter)).toBeEnabled();

    expect(words).not.toHaveTextContent(/snowflakeLace|copperStuds|undefined|tier|upgrade/i);
    expect(words.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('says where Laurel Gold comes from, under its name and nowhere else', async () => {
    openWorkshop({ pieces: { snowflakeLace: 3, laurelGold: 8 } });
    renderPage();
    const words = await section();
    const origin = 'From a horse whose Prestige reached a new rank.';
    const gold = within(words).getByRole('group', { name: 'Laurel Gold, 8 pieces' });
    expect(within(gold).getByText(origin)).toBeInTheDocument();
    expect(within(words).getAllByText(origin)).toHaveLength(1);
    expect(words).not.toHaveTextContent(/laurelGold|prestigeRank|recognized/i);
    expect(words).toHaveTextContent(
      'Made from the special materials you brought home: one material alone for each item, with nothing taken from your ordinary supply.'
    );
  });

  it('shows what is short: too few pieces, a workshop that cannot make it, too few EQ', async () => {
    openWorkshop({ pieces: { snowflakeLace: 3 }, money: 50 });
    renderPage();
    const blanket = await item('Snowflake Lace Blanket');
    expect(blanket).toHaveTextContent('Takes 4 pieces. You have 3.');
    expect(blanket).toHaveTextContent('Coming soon');
    expect(craftButton(blanket)).toBeDisabled();

    const bridle = await item('Snowflake Lace Precision Bridle');
    expect(bridle).toHaveTextContent('Not yet available at your workshop');
    expect(within(bridle).queryByRole('button')).not.toBeInTheDocument();

    const halter = await item('Snowflake Lace Halter');
    await waitFor(() => expect(halter).toHaveTextContent('Need: 25 more EQ'));
    expect(craftButton(halter)).toBeDisabled();
  });

  it('crafts in one press of the keyboard, sends the count shown, and keeps focus', async () => {
    const books = openWorkshop({ pieces: { snowflakeLace: 3 } });
    const user = userEvent.setup();
    renderPage();
    craftButton(await item('Snowflake Lace Halter')).focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' })
    ).toBeInTheDocument();
    expect(books.sent).toEqual([{ recipeId: 'basic-halter-snowflakeLace', have: 3 }]);
    expect(books.money).toBe(925);
    const again = craftButton(await item('Snowflake Lace Halter'));
    await waitFor(() => expect(again).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(
      'Snowflake Lace Halter made. You have 2 pieces of Snowflake Lace left.'
    );

    await user.keyboard('{Enter}');
    await screen.findByRole('group', { name: 'Snowflake Lace, 1 piece' });
    expect(books.sent[1]).toEqual({ recipeId: 'basic-halter-snowflakeLace', have: 2 });
  });

  it('takes a material that is used up off the list, and focus goes to the heading', async () => {
    openWorkshop({ pieces: { snowflakeLace: 1 } });
    const user = userEvent.setup();
    renderPage();
    await user.click(craftButton(await item('Snowflake Lace Halter')));
    expect(await screen.findByText(/Place in the top three/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Snowflake Lace/ })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Themed tack' })).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(
      'Snowflake Lace Halter made. You have no Snowflake Lace left.'
    );
  });

  it('a double click makes one item', async () => {
    let release = () => {};
    const opened = new Promise<void>((resolve) => {
      release = resolve;
    });
    const books = openWorkshop({
      pieces: { snowflakeLace: 3 },
      answer: async (saved) => {
        await opened;
        return ok(saved);
      },
    });
    const user = userEvent.setup();
    renderPage();
    await user.dblClick(craftButton(await item('Snowflake Lace Halter')));
    release();
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    expect(books.sent).toHaveLength(1);
  });

  it('a count that changed in another tab is refused in words, and the new count shown', async () => {
    const books = openWorkshop({ pieces: { snowflakeLace: 3 } });
    const user = userEvent.setup();
    renderPage();
    const halter = await item('Snowflake Lace Halter');
    books.pieces.snowflakeLace = 2;
    await user.click(craftButton(halter));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your pieces just changed. Here is what you have now.'
    );
    expect(
      await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' })
    ).toBeInTheDocument();
    expect(books.money).toBe(1000);
  });

  it('says why even when the pieces that are gone took the item off the page', async () => {
    const books = openWorkshop({ pieces: { snowflakeLace: 1 } });
    const user = userEvent.setup();
    renderPage();
    const halter = await item('Snowflake Lace Halter');
    books.pieces.snowflakeLace = 0;
    await user.click(craftButton(halter));
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: /Snowflake Lace/ })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Your pieces just changed.');
  });
});

describe('a themed craft whose answer is lost, or that fails', () => {
  const pressHalter = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(craftButton(await item('Snowflake Lace Halter')));
  const said = (words: string) =>
    waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(words));
  /** The first answer never comes back; `meanwhile` is what other tabs and shows do. */
  const firstAnswerLost =
    (meanwhile = () => {}) =>
    (saved: unknown, nth: number) => {
      if (nth > 1) return ok(saved);
      meanwhile();
      return answerLost();
    };

  it('a craft that was saved but whose answer was lost shows as made, not as failed', async () => {
    const books = openWorkshop({ pieces: { snowflakeLace: 3 }, answer: firstAnswerLost() });
    renderPage();
    await pressHalter(userEvent.setup());
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    await said('Snowflake Lace Halter made. You have 2 pieces of Snowflake Lace left.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Asked again with the same key, so it was made and paid once.
    expect(books.keys[0]).toBeTruthy();
    expect(books.keys).toEqual([books.keys[0], books.keys[0]]);
    expect(books).toMatchObject({ made: 1, money: 925 });
  });

  it('also when it used the last piece', async () => {
    const books = openWorkshop({ pieces: { snowflakeLace: 1 }, answer: firstAnswerLost() });
    renderPage();
    await pressHalter(userEvent.setup());
    await said('Snowflake Lace Halter made. You have no Snowflake Lace left.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(books).toMatchObject({ made: 1, money: 925 });
  });

  it('also when three pieces are won meanwhile: made, and never a second one', async () => {
    const books: ReturnType<typeof openWorkshop> = openWorkshop({
      pieces: { snowflakeLace: 3 },
      answer: firstAnswerLost(() => {
        books.pieces.snowflakeLace! += 3;
      }),
    });
    renderPage();
    await pressHalter(userEvent.setup());
    await said('Snowflake Lace Halter made. You have 5 pieces of Snowflake Lace left.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(books).toMatchObject({ made: 1, money: 925 });
  });

  it('is not called made when it never arrived and another tab used as many pieces', async () => {
    const books: ReturnType<typeof openWorkshop> = openWorkshop({
      pieces: { snowflakeLace: 3 },
      arrives: (nth) => {
        if (nth > 1) return undefined;
        books.pieces.snowflakeLace = 2;
        return answerLost();
      },
    });
    renderPage();
    await pressHalter(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your pieces just changed. Here is what you have now.'
    );
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(books).toMatchObject({ made: 0, money: 1000 });
  });

  it('one press is one item when the first request never arrived', async () => {
    const books = openWorkshop({
      pieces: { snowflakeLace: 3 },
      arrives: (nth) => (nth === 1 ? answerLost() : undefined),
    });
    renderPage();
    await pressHalter(userEvent.setup());
    await said('Snowflake Lace Halter made. You have 2 pieces of Snowflake Lace left.');
    expect(books).toMatchObject({ made: 1, money: 925 });
  });

  it('a workshop that says it failed (503) is believed, though another tab used as many pieces', async () => {
    const books: ReturnType<typeof openWorkshop> = openWorkshop({
      pieces: { snowflakeLace: 3 },
      arrives: (nth) => {
        if (nth > 1) return undefined;
        books.pieces.snowflakeLace = 2;
        return refused(503);
      },
    });
    const user = userEvent.setup();
    renderPage();
    await pressHalter(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our end. Try again in a moment.'
    );
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(books).toMatchObject({ made: 0, money: 1000 });
    expect(books.sent).toHaveLength(1);

    // Pressing again is still that press: it makes the one item.
    await waitFor(async () =>
      expect(craftButton(await item('Snowflake Lace Halter'))).toBeEnabled()
    );
    await pressHalter(user);
    await said('Snowflake Lace Halter made. You have 1 piece of Snowflake Lace left.');
    expect(books.keys).toEqual([books.keys[0], books.keys[0]]);
    expect(books).toMatchObject({ made: 1, money: 925 });
  });

  it('with no answer at all it shows as failed, and pressing again finds it made', async () => {
    const books = openWorkshop({
      pieces: { snowflakeLace: 3 },
      answer: (saved, nth) => (nth < 3 ? answerLost() : ok(saved)),
    });
    const user = userEvent.setup();
    const visit = renderPage();
    await pressHalter(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Can't reach the stable. Check your connection and try again."
    );
    expect(books.sent).toHaveLength(2);

    // Also after leaving the workshop and coming back.
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    visit.unmount();
    renderPage();
    await pressHalter(user);
    await said('Snowflake Lace Halter made. You have 2 pieces of Snowflake Lace left.');
    expect(new Set(books.keys).size).toBe(1);
    expect(books).toMatchObject({ made: 1, money: 925 });

    // That press is settled: the next one makes another.
    await waitFor(async () =>
      expect(craftButton(await item('Snowflake Lace Halter'))).toBeEnabled()
    );
    await pressHalter(user);
    await screen.findByRole('group', { name: 'Snowflake Lace, 1 piece' });
    expect(new Set(books.keys).size).toBe(2);
    expect(books).toMatchObject({ made: 2, money: 850 });
  });

  it('an older server, which knows no keys, still makes one: the count refuses the repeat', async () => {
    const books = openWorkshop({
      pieces: { snowflakeLace: 3 },
      answer: firstAnswerLost(),
      knowsKeys: false,
    });
    renderPage();
    await pressHalter(userEvent.setup());
    expect(await screen.findByRole('alert')).toHaveTextContent('Your pieces just changed.');
    await screen.findByRole('group', { name: 'Snowflake Lace, 2 pieces' });
    expect(books).toMatchObject({ made: 1, money: 925 });
  });
});
