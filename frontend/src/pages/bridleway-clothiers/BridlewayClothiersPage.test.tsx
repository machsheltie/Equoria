/**
 * Bridleway Clothiers page (Equoria-e31ko.4; owner ruling Q-DESK-467; avatar design
 * draft X-04, D-08).
 *
 * The rack shows a piece only when the shop sells it AND the avatar catalog offers it
 * (released, dressing room open), so nothing un-drawable can be bought; until then the
 * page stays an honest "Coming soon". One click buys one color, the fee is on the
 * button, and the visible change is "In your wardrobe" (no receipt). Real page, real
 * hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { afterEach, describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import BridlewayClothiersPage from '../BridlewayClothiersPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STOREFRONT = `${base}/api/v1/bridleway-clothiers/storefront`;
const PURCHASE = `${base}/api/v1/bridleway-clothiers/purchase`;
const CATALOG = `${base}/api/v1/avatar/catalog`;
const OWN = `${base}/api/v1/avatar`;

// Opaque ids as the server sends them; players only ever see the labels.
const jacket = 'esw4af';
const boots = 'lnv66i';
const navy = 'c1b7gv';
const black = 'appst2';

const sellingJacketAndBoots = {
  price: 500,
  pieces: [
    { item: jacket, colors: [navy, black] },
    { item: boots, colors: [black] },
  ],
};

// The dressing room is open; the show jacket and both colors are released, the tall
// boots are not (so the catalog does not offer them).
const readyCatalog = {
  assetRevision: 'test',
  ready: true,
  documentVersion: 1,
  slots: [],
  bases: [],
  skinTones: [],
  eyeColors: [],
  hairStyles: [],
  hairLengths: [],
  hairColors: [],
  garmentColors: [
    { id: navy, label: 'Navy', swatch: '#22304F' },
    { id: black, label: 'Black', swatch: '#1E1E22' },
  ],
  items: [
    {
      id: jacket,
      label: 'Show jacket',
      slot: 'jacket',
      colors: [navy, black],
      parts: ['main'],
      starter: false,
    },
  ],
  incompatiblePairs: [],
  defaultLook: null,
  assets: [],
};

const ok = (data: unknown) => HttpResponse.json({ success: true, message: 'ok', data });

function openShop(entries: unknown[] = []) {
  server.use(
    http.get(STOREFRONT, () => ok(sellingJacketAndBoots)),
    http.get(CATALOG, () => ok(readyCatalog)),
    http.get(OWN, () => ok({ avatar: null, entries }))
  );
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function renderPage(qc = newClient()) {
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <BridlewayClothiersPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('Bridleway Clothiers before any piece is released', () => {
  it('is an honest Coming soon with no buy buttons and no prices (the server sells nothing yet)', async () => {
    renderPage();
    const soon = await screen.findByTestId('bridleway-clothiers-coming-soon');
    expect(soon).toHaveTextContent('Coming soon');
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\bEQ\b/)).not.toBeInTheDocument();
  });

  it('says the show pieces are what is missing, which stays true once the dressing room opens', async () => {
    server.use(
      http.get(CATALOG, () => ok(readyCatalog)),
      http.get(OWN, () => ok({ avatar: null, entries: [] }))
    );
    renderPage();
    const soon = await screen.findByTestId('bridleway-clothiers-coming-soon');
    expect(soon).toHaveTextContent(
      "The show pieces aren't on the rack yet. Bridleway Clothiers will dress your avatar in show jackets, shirts, breeches, boots, helmets and gloves."
    );
    expect(soon).not.toHaveTextContent(/arrive/i);
  });

  it('stays Coming soon while the dressing room is closed, even if the shop lists pieces', async () => {
    server.use(http.get(STOREFRONT, () => ok(sellingJacketAndBoots)));
    renderPage();
    expect(await screen.findByTestId('bridleway-clothiers-coming-soon')).toBeInTheDocument();
    expect(screen.queryByTestId('clothiers-rack')).not.toBeInTheDocument();
  });

  it('shows the loading state first, never an empty shop', () => {
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent(/opening bridleway clothiers/i);
    expect(screen.queryByTestId('bridleway-clothiers-coming-soon')).not.toBeInTheDocument();
  });
});

describe('Bridleway Clothiers once pieces are released', () => {
  it('hangs only pieces the catalog offers, by their authored names, with the fee on each button', async () => {
    openShop();
    renderPage();
    const rack = await screen.findByTestId('clothiers-rack');
    const piece = within(rack).getByTestId(`clothiers-piece-${jacket}`);
    expect(within(piece).getByRole('heading', { name: 'Show jacket' })).toBeInTheDocument();
    expect(within(piece).getByText('Navy')).toBeInTheDocument();
    expect(within(piece).getByText('Black')).toBeInTheDocument();
    const buyNavy = within(piece).getByRole('button', {
      name: 'Buy the navy show jacket for 500 EQ',
    });
    expect(buyNavy).toHaveTextContent('500');
    // The unreleased tall boots are not on the rack, and no opaque id is shown.
    expect(screen.queryByTestId(`clothiers-piece-${boots}`)).not.toBeInTheDocument();
    expect(rack).not.toHaveTextContent(new RegExp(`${jacket}|${navy}|${black}|${boots}`));
  });

  it('marks a color she already owns "In your wardrobe" instead of selling it again', async () => {
    openShop([
      {
        id: 'attirefixture01',
        itemId: jacket,
        color: navy,
        itemLabel: 'Show jacket',
        colorLabel: 'Navy',
      },
    ]);
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    expect(within(piece).getByText('In your wardrobe')).toBeInTheDocument();
    expect(within(piece).queryByRole('button', { name: /navy/i })).not.toBeInTheDocument();
    expect(within(piece).getByRole('button', { name: /black show jacket/i })).toBeInTheDocument();
  });

  it('buys one color in one click and shows it in her wardrobe, with no receipt', async () => {
    openShop();
    let sent: unknown = null;
    server.use(
      http.post(PURCHASE, async ({ request }) => {
        sent = await request.json();
        return ok({ item: jacket, color: black, cost: 500, remainingMoney: 4500 });
      })
    );
    const user = userEvent.setup();
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    await user.click(within(piece).getByRole('button', { name: /black show jacket/i }));
    expect(await within(piece).findByText('In your wardrobe')).toBeInTheDocument();
    expect(sent).toEqual({ item: jacket, color: black });
    expect(
      within(piece).queryByRole('button', { name: /black show jacket/i })
    ).not.toBeInTheDocument();
    expect(within(piece).getByRole('button', { name: /navy show jacket/i })).toBeInTheDocument();
    expect(screen.queryByText(/receipt|balance|remaining/i)).not.toBeInTheDocument();
  });

  it('says beside the button when she has too few coins, and keeps the button', async () => {
    openShop();
    server.use(
      http.post(PURCHASE, () =>
        HttpResponse.json({ success: false, message: 'Not enough EQ.' }, { status: 400 })
      )
    );
    const user = userEvent.setup();
    renderPage();
    const piece = await screen.findByTestId(`clothiers-piece-${jacket}`);
    await user.click(within(piece).getByRole('button', { name: /navy show jacket/i }));
    expect(await within(piece).findByRole('alert')).toHaveTextContent(
      'Not enough EQ for this piece.'
    );
    expect(within(piece).getByRole('button', { name: /navy show jacket/i })).toBeEnabled();
    expect(within(piece).queryByText('In your wardrobe')).not.toBeInTheDocument();
  });

  it('shows an error with a working retry when the shop cannot be reached', async () => {
    let calls = 0;
    server.use(
      http.get(STOREFRONT, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
          : ok(sellingJacketAndBoots);
      }),
      http.get(CATALOG, () => ok(readyCatalog)),
      http.get(OWN, () => ok({ avatar: null, entries: [] }))
    );
    const user = userEvent.setup();
    renderPage();
    const failed = await screen.findByTestId('bridleway-clothiers-error');
    expect(screen.queryByTestId('bridleway-clothiers-coming-soon')).not.toBeInTheDocument();
    await user.click(within(failed).getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByTestId('clothiers-rack')).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});

/**
 * A shop that keeps its own books, like the real server: a purchase takes the coins and
 * adds the entry, and the wardrobe read shows it. `answer` decides what the player's
 * browser hears back, so an answer can be lost after the purchase was saved.
 */
function shopWithBooks(answer: () => Response | Promise<Response>) {
  const books = { charges: 0, storefrontReads: 0, entries: [] as Record<string, string>[] };
  server.use(
    http.get(STOREFRONT, () => {
      books.storefrontReads += 1;
      return ok(sellingJacketAndBoots);
    }),
    http.get(CATALOG, () => ok(readyCatalog)),
    http.get(OWN, () => ok({ avatar: null, entries: books.entries })),
    http.post(PURCHASE, async ({ request }) => {
      const { item, color } = (await request.json()) as { item: string; color: string };
      books.charges += 1;
      const entry = { id: `attirefixture0${books.charges}`, itemId: item, color };
      books.entries = [...books.entries, { ...entry, itemLabel: 'x', colorLabel: 'x' }];
      return answer();
    })
  );
  return books;
}

const bought = () => ok({ item: jacket, color: black, cost: 500, remainingMoney: 4500 });
const refusedWith = (status: number) =>
  HttpResponse.json({ success: false, message: 'no' }, { status });

/** A promise the test opens by hand, to hold a request in flight. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

const findPiece = () => screen.findByTestId(`clothiers-piece-${jacket}`);
const blackButton = () => screen.queryByRole('button', { name: /black show jacket/i });
const navyButton = () => screen.queryByRole('button', { name: /navy show jacket/i });

describe('Bridleway Clothiers when the answer to a purchase is lost (Equoria-e31ko.7)', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('shows the saved piece as owned, so trying again cannot charge twice', async () => {
    const books = shopWithBooks(() => HttpResponse.error());
    const qc = newClient();
    qc.setQueryData(['profile'], { user: { money: 5000 } });
    const user = userEvent.setup();
    renderPage(qc);
    await findPiece();
    await user.click(blackButton()!);
    await waitFor(() => expect(books.charges).toBe(1));
    await waitFor(() => expect(navyButton()).toBeEnabled());
    // She presses the same button again if the page still offers it.
    const again = blackButton();
    if (again) await user.click(again);
    await waitFor(() => expect(navyButton()).toBeEnabled());
    expect(books.charges).toBe(1);
    const piece = await findPiece();
    expect(within(piece).getByText('In your wardrobe')).toBeInTheDocument();
    expect(within(piece).queryByRole('alert')).not.toBeInTheDocument();
    // Her coins and the shop's own list are read again too.
    expect(qc.getQueryState(['profile'])?.isInvalidated).toBe(true);
    expect(books.storefrontReads).toBeGreaterThan(1);
  });

  it('sells nothing until the wardrobe has been read again', async () => {
    const books = shopWithBooks(() => HttpResponse.error());
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    const wardrobe = gate();
    let rereads = 0;
    server.use(
      http.get(OWN, async () => {
        rereads += 1;
        await wardrobe.opened;
        return ok({ avatar: null, entries: books.entries });
      })
    );
    await user.click(blackButton()!);
    await waitFor(() => expect(rereads).toBe(1));
    expect(blackButton()).toBeDisabled();
    expect(navyButton()).toBeDisabled();
    wardrobe.open();
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(navyButton()).toBeEnabled();
  });

  it('sells nothing when the wardrobe cannot be read either, until Try Again reads it', async () => {
    const books = shopWithBooks(() => HttpResponse.error());
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    let down = true;
    server.use(
      http.get(OWN, () =>
        down ? HttpResponse.error() : ok({ avatar: null, entries: books.entries })
      )
    );
    await user.click(blackButton()!);
    const failed = await screen.findByTestId('bridleway-clothiers-wardrobe-error');
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument();
    down = false;
    await user.click(within(failed).getByRole('button', { name: 'Try Again' }));
    const owned = await screen.findByText('In your wardrobe');
    await waitFor(() => expect(owned).toHaveFocus());
    expect(books.charges).toBe(1);
  });

  it('sells nothing while the device is offline, and shows the saved piece once it is back', async () => {
    const books = shopWithBooks(() => {
      onlineManager.setOnline(false);
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    await user.click(blackButton()!);
    await waitFor(() => expect(onlineManager.isOnline()).toBe(false));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(blackButton()).toBeDisabled();
    expect(navyButton()).toBeDisabled();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(books.charges).toBe(1);
  });

  it('still sells nothing if she leaves the shop and returns before the answer', async () => {
    const answer = gate();
    const books = shopWithBooks(async () => {
      await answer.opened;
      return HttpResponse.error();
    });
    const qc = newClient();
    const user = userEvent.setup();
    const visit = renderPage(qc);
    await findPiece();
    await user.click(blackButton()!);
    await waitFor(() => expect(books.charges).toBe(1));
    visit.unmount();
    renderPage(qc);
    await findPiece();
    // The wardrobe read on her return already shows the saved piece; nothing else sells yet.
    expect(navyButton()).toBeDisabled();
    answer.open();
    await waitFor(() => expect(navyButton()).toBeEnabled());
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(books.charges).toBe(1);
  });

  it('sends one purchase when the button is pressed twice before the page redraws', async () => {
    const books = shopWithBooks(bought);
    renderPage();
    await findPiece();
    const button = blackButton()!;
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(books.charges).toBe(1);
  });
});

describe('Bridleway Clothiers keyboard focus (Equoria-e31ko.7)', () => {
  /** Press the black jacket's button from the keyboard and hold the answer. */
  async function pressAndHold(answer: () => Response) {
    const held = gate();
    const books = shopWithBooks(async () => {
      await held.opened;
      return answer();
    });
    const user = userEvent.setup();
    renderPage();
    await findPiece();
    blackButton()!.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(books.charges).toBe(1));
    expect(blackButton()).toBeDisabled();
    // A browser drops focus to the page from a button that becomes disabled. jsdom keeps it
    // there, so do it by hand: focus something else and take it away.
    const passing = document.body.appendChild(document.createElement('input'));
    act(() => passing.focus());
    passing.remove();
    expect(document.body).toHaveFocus();
    return { held, user };
  }

  it('moves to "In your wardrobe" after buying, and announces the piece politely', async () => {
    const { held } = await pressAndHold(bought);
    const announcer = screen.getByRole('status');
    expect(announcer).toBeEmptyDOMElement();
    held.open();
    const owned = await screen.findByText('In your wardrobe');
    await waitFor(() => expect(owned).toHaveFocus());
    expect(announcer).toHaveTextContent('The black show jacket is in your wardrobe.');
  });

  it('returns to the same button after a refusal', async () => {
    const { held } = await pressAndHold(() => refusedWith(400));
    server.use(http.get(OWN, () => ok({ avatar: null, entries: [] })));
    held.open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough EQ for this piece.');
    await waitFor(() => expect(blackButton()).toHaveFocus());
  });

  it('stays where she moved it while the purchase was running', async () => {
    const { held } = await pressAndHold(bought);
    const link = screen.getByRole('link', { name: 'dressing room' });
    act(() => link.focus());
    held.open();
    expect(await screen.findByText('In your wardrobe')).toBeInTheDocument();
    expect(link).toHaveFocus();
  });

  it('keeps the refusal in view, with focus on it, when the piece has left the rack', async () => {
    const { held } = await pressAndHold(() => refusedWith(409));
    server.use(
      http.get(STOREFRONT, () => ok({ price: 500, pieces: [{ item: jacket, colors: [navy] }] })),
      http.get(OWN, () => ok({ avatar: null, entries: [] }))
    );
    held.open();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("That piece isn't on sale right now.");
    expect(blackButton()).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toContainElement(alert));
    expect(document.body).not.toHaveFocus();
  });
});
