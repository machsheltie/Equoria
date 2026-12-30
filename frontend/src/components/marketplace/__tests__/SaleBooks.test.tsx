/**
 * My listings, Edit listing and the Sales book (Equoria-aqxv4.6, Q-DESK-1251 A): the real
 * windows, hooks and API client; only the network is answered here, as the server does.
 */
import { useState } from 'react';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { BrowserRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { SaleHistoryEntry, SaleListing } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { SaleBooks, type SaleBookName } from '../SaleBooks';

const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

function Books({ first }: { first: SaleBookName }) {
  const [book, setBook] = useState<SaleBookName>();
  return (
    <>
      <button type="button" onClick={() => setBook(first)}>
        Open
      </button>
      {book && <SaleBooks book={book} onBook={setBook} onClose={() => setBook(undefined)} />}
    </>
  );
}

async function openBook(
  first: SaleBookName,
  queries: DefaultOptions['queries'] = { retry: false }
) {
  const client = new QueryClient({ defaultOptions: { queries } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Books first={first} />
      </BrowserRouter>
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Open' }));
  return user;
}

const listing = (over: Partial<SaleListing> = {}): SaleListing => ({
  id: 100002,
  name: 'Champagne Waltz',
  breed: 'Arabian',
  age: 10,
  sex: 'Stallion',
  imageUrl: null,
  sale: { price: 1800 },
  stud: { mode: 'private', fee: 450 },
  ...over,
});

interface Sent {
  method: string;
  path: string;
  body: unknown;
}
/** Status 0 is no answer at all; `isMade` says that the server had made the change by then. */
type Refusal = {
  status: number;
  message?: string;
  code?: string;
  data?: object;
  isMade?: boolean;
};

/** What the server holds; a test changes it as another tab would. */
let atServer: SaleListing[] = [];
/** What stood behind the ? of each stud listing sent. */
const searches: string[] = [];
let isVisitDown = false;

/** Long enough after new terms were shown that a press is a new one. */
const lookFirst = () => act(() => delay(600));

/** Keeps the player's listings as the server would, and refuses what `refuse` names. */
function answerListings(
  listings: SaleListing[],
  refuse: (sent: Sent) => Refusal | undefined | Promise<Refusal | undefined> = () => undefined
) {
  const sent: Sent[] = [];
  const held = listings.map((each) => ({ ...each }));
  atServer = held;
  searches.length = 0;
  isVisitDown = false;
  // By name: the leading * of a path is a param too.
  const horse = (params: object) =>
    held.find(({ id }) => id === Number((params as { id: string }).id))!;
  const change =
    (apply: (body: Record<string, never>, params: object) => void) =>
    async ({ request, params }: { request: Request; params: object }) => {
      const body = request.method === 'DELETE' ? null : await request.json();
      const asked = { method: request.method, path: new URL(request.url).pathname, body };
      sent.push(asked);
      await delay(20);
      const isFeeOnly = new URL(request.url).searchParams.get('feeOnly') === 'true';
      const refused =
        (await refuse(asked)) ??
        (isFeeOnly && !horse(params).stud ? { status: 409, code: 'notAtStud' } : undefined);
      if (refused) {
        const { status, isMade, ...rest } = refused;
        if (isMade) apply(body, params);
        if (status === 0) return HttpResponse.error();
        return HttpResponse.json({ success: false, message: 'server words', ...rest }, { status });
      }
      apply(body, params);
      return HttpResponse.json({ success: true, data: {} });
    };
  server.use(
    http.get('*/api/v1/marketplace/my-listings', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      const active = held.filter(({ sale, stud }) => sale || stud);
      return HttpResponse.json({
        success: true,
        data: active.slice((page - 1) * 30, page * 30),
        pagination: {
          page,
          limit: 30,
          total: active.length,
          totalPages: Math.ceil(active.length / 30),
        },
      });
    }),
    http.post(
      '*/api/v1/marketplace/list',
      change((body) => {
        held.find(({ id }) => id === body.horseId)!.sale = { price: body.price };
      })
    ),
    http.patch(
      '*/api/v1/marketplace/list/:id',
      change((body, params) => {
        horse(params).sale = { price: body.price };
      })
    ),
    http.delete(
      '*/api/v1/marketplace/list/:id',
      change((_body, params) => {
        horse(params).sale = null;
      })
    ),
    http.post('*/api/v1/horses/:id/stud-listing', async ({ request, params }) => {
      const { search } = new URL(request.url);
      searches.push(search);
      const each = horse(params);
      return change((body) => {
        each.stud = { mode: body.mode ?? each.stud?.mode ?? 'public', fee: body.studFee };
      })({ request, params });
    }),
    http.get('*/api/v1/horses/:id/visit', ({ params }) => {
      if (isVisitDown) return HttpResponse.error();
      const { id, name, sale, stud } = horse(params);
      return HttpResponse.json({
        success: true,
        data: {
          id,
          name,
          isOwn: true,
          stud,
          forSale: sale !== null,
          salePrice: sale?.price ?? null,
        },
      });
    }),
    http.delete(
      '*/api/v1/horses/:id/stud-listing',
      change((_body, params) => {
        horse(params).stud = null;
      })
    )
  );
  return sent;
}

async function openEdit(name = 'Champagne Waltz') {
  const user = await openBook('listings');
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }));
  const edit = within(await screen.findByRole('dialog', { name: 'Edit listing' }));
  const write = async (label: string, text: string) => {
    await user.clear(edit.getByLabelText(label));
    if (text) await user.type(edit.getByLabelText(label), text);
  };
  return { user, edit, write, save: edit.getByRole('button', { name: 'Save changes' }) };
}

const editGone = () =>
  waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Edit listing' })).not.toBeInTheDocument()
  );

describe('My listings', () => {
  it('lists horses for sale and at stud with their prices', async () => {
    answerListings([
      listing(),
      listing({ id: 100003, name: 'Elegant Beauty', sex: 'Mare', stud: null }),
    ]);
    await openBook('listings');
    const [waltz, beauty] = within(
      await screen.findByRole('list', { name: 'My listings' })
    ).getAllByRole('listitem');
    expect(waltz).toHaveTextContent(/Arabian · 10 yr · Stallion/);
    expect(waltz).toHaveTextContent(/Sale 1,800 EQ.*Stud 450 EQ/);
    expect(beauty).toHaveTextContent(/Sale 1,800 EQ/);
    expect(beauty).not.toHaveTextContent(/Stud/);
  });

  it('says there are none, and a failed read is not an empty book', async () => {
    let isDown = true;
    answerListings([]);
    server.use(
      http.get('*/api/v1/marketplace/my-listings', () =>
        isDown ? HttpResponse.json({ success: false }, { status: 500 }) : undefined
      )
    );
    const user = await openBook('listings');
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText('You have no active listings.')).not.toBeInTheDocument();
    isDown = false;
    await user.click(again);
    expect(await screen.findByText('You have no active listings.')).toBeInTheDocument();
  });

  it('reads again at once, also while the failed read still waits to try by itself', async () => {
    let isDown = true;
    answerListings([listing()]);
    server.use(
      http.get('*/api/v1/marketplace/my-listings', () =>
        isDown ? HttpResponse.json({ success: false }, { status: 500 }) : undefined
      )
    );
    const user = await openBook('listings', { retry: 1, retryDelay: 60_000 });
    const again = await screen.findByRole('button', { name: 'Try again' });
    isDown = false;
    await user.click(again);
    const list = await screen.findByRole('list', { name: 'My listings' });
    await waitFor(() => expect(list).toHaveFocus());
  });

  it('turns pages of 30, and steps back when the last page empties', async () => {
    answerListings(
      Array.from({ length: 31 }, (_, index) =>
        listing({ id: index + 1, name: `TestFixture-Horse ${index + 1}`, stud: null })
      )
    );
    const user = await openBook('listings');
    await user.click(await screen.findByRole('button', { name: /Next/ }));
    await user.click(await screen.findByRole('button', { name: 'Edit TestFixture-Horse 31' }));
    await user.click(await screen.findByRole('button', { name: 'Take off sale' }));
    expect(
      await screen.findByRole('button', { name: 'Edit TestFixture-Horse 1' })
    ).toBeInTheDocument();
    expect(screen.queryByText('TestFixture-Horse 31')).not.toBeInTheDocument();
  });
});

describe('Edit listing', () => {
  it('changes the sale price from the one that was shown, once for two presses', async () => {
    const sent = answerListings([listing()]);
    const { write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    fireEvent.click(save);
    fireEvent.click(save);
    await editGone();
    expect(sent).toEqual([
      {
        method: 'PATCH',
        path: '/api/v1/marketplace/list/100002',
        body: { price: 2000, expectedPrice: 1800 },
      },
    ]);
    expect(await screen.findByText('Sale 2,000 EQ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Champagne Waltz' })).toHaveFocus();
  });

  it('leaves a Private stallion Private when only his fee is changed', async () => {
    const sent = answerListings([listing()]);
    const { user, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    await editGone();
    expect(sent).toEqual([
      { method: 'POST', path: '/api/v1/horses/100002/stud-listing', body: { studFee: 500 } },
    ]);
    expect(await screen.findByText('Stud 500 EQ')).toBeInTheDocument();
  });

  it('says that waiting requests are declined before Private becomes Public', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, save } = await openEdit();
    expect(edit.queryByText(/will be declined/)).not.toBeInTheDocument();
    await user.selectOptions(edit.getByLabelText('Stud availability'), 'public');
    expect(edit.getByText(/will be declined/)).toBeInTheDocument();
    await user.click(save);
    await editGone();
    expect(sent[0].body).toEqual({ studFee: 450, mode: 'public' });
  });

  it('says which change was saved when the other fails, and sends only that one again', async () => {
    let isDown = true;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent = answerListings([listing()], async ({ path }) => {
      await held;
      return isDown && path.includes('stud-listing') ? { status: 500 } : undefined;
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await write('Stud fee EQ', '500');
    await user.click(save);
    // A browser takes the keyboard's place from a disabled button; jsdom does not.
    await waitFor(() => expect(save).toHaveAttribute('aria-disabled', 'true'));
    expect(save).toBeEnabled();
    release();
    expect(await edit.findByText('The sale price is saved: 2,000 EQ.')).toBeInTheDocument();
    expect(edit.getByText(/^The stud listing was not saved/)).toBeInTheDocument();
    expect(save).toHaveFocus();
    expect(save).not.toHaveAttribute('aria-disabled');
    isDown = false;
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent.map(({ method }) => method)).toEqual(['PATCH', 'POST', 'POST']);
  });

  it('tells the price a listing has now, and the next press starts from that one', async () => {
    let isFirst = true;
    const sent = answerListings([listing()], () => {
      if (!isFirst) return undefined;
      isFirst = false;
      return { status: 409, code: 'priceChanged', data: { currentPrice: 1900 } };
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    expect(await edit.findByText(/already changed to 1,900 EQ/)).toBeInTheDocument();
    // The second click of a double click, or a held Enter in the box or on the button.
    fireEvent.click(save, { detail: 2 });
    expect(fireEvent.keyDown(save, { key: 'Enter', repeat: true })).toBe(false);
    const box = edit.getByLabelText('Sale price EQ');
    expect(fireEvent.keyDown(box, { key: 'Enter', repeat: true })).toBe(false);
    await lookFirst();
    expect(sent).toHaveLength(1);
    await user.click(save);
    await editGone();
    expect(sent[1].body).toEqual({ price: 2000, expectedPrice: 1900 });
  });

  it('asks once to take a horse off sale for a double click, also when it fails', async () => {
    const sent = answerListings([listing()], () => ({ status: 500 }));
    const { edit } = await openEdit();
    const button = edit.getByRole('button', { name: 'Take off sale' });
    fireEvent.click(button, { detail: 1 });
    await waitFor(() => expect(edit.getByRole('alert')).not.toBeEmptyDOMElement());
    fireEvent.click(button, { detail: 2 });
    await act(() => delay(60));
    expect(sent).toHaveLength(1);
  });

  it.each(['Save changes', 'Take off sale', 'End stud listing'])(
    'says that a horse sold meanwhile is no longer theirs: %s',
    async (press) => {
      // requireOwnership's answer for another player's horse.
      const sent = answerListings([listing()], () => ({ status: 404, message: 'Horse not found' }));
      const { user, edit, write } = await openEdit();
      await write('Sale price EQ', '2000');
      await user.click(edit.getByRole('button', { name: press }));
      expect(await edit.findByText(/Champagne Waltz is no longer yours\./)).toBeInTheDocument();
      expect(edit.queryByText(/couldn.t find what/)).not.toBeInTheDocument();
      expect(
        edit.queryByRole('button', { name: /Save changes|Take off sale|End stud listing/ })
      ).not.toBeInTheDocument();
      expect(sent).toHaveLength(1);
    }
  );

  it('says once that a sold horse is no longer theirs, however many changes it stopped', async () => {
    const sent = answerListings([listing()], () => ({ status: 404, message: 'Horse not found' }));
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await write('Stud fee EQ', '500');
    await user.click(save);
    await edit.findByText(/no longer yours/);
    expect(edit.getAllByText(/no longer yours/)).toHaveLength(1);
    expect(sent.map(({ method }) => method)).toEqual(['PATCH', 'POST']);
  });

  it('says in My listings what was refused after Edit listing was shut', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answerListings([listing(), listing({ id: 100007, name: 'Wild Haze' })], async () => {
      await held;
      return { status: 409, code: 'priceChanged', data: { currentPrice: 1900 } };
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await user.click(edit.getByRole('button', { name: 'Close' }));
    await editGone();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Not every change to Champagne Waltz was made\. The sale price was not saved\. It had already changed to 1,900 EQ\.$/
    );
    // It goes when the next horse is edited.
    await user.click(screen.getByRole('button', { name: 'Edit Wild Haze' }));
    expect(screen.queryByText(/Not every change/)).not.toBeInTheDocument();
  });

  it('says nothing in My listings when the changes were made after Edit listing was shut', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answerListings([listing(), listing({ id: 100007, name: 'Wild Haze' })], async () => {
      await held;
      return undefined;
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await user.click(edit.getByRole('button', { name: 'Close' }));
    await editGone();
    // The answer must not shut the window that is open by then.
    await user.click(screen.getByRole('button', { name: 'Edit Wild Haze' }));
    release();
    await act(() => delay(80));
    expect(screen.getByRole('dialog', { name: 'Edit listing' })).toHaveTextContent('Wild Haze');
    expect(screen.queryByText(/Not every change/)).not.toBeInTheDocument();
  });

  it('takes "Take off sale" away once the horse is not for sale', async () => {
    answerListings([listing()], () => ({ status: 400, message: 'Horse is not listed for sale' }));
    const { user, edit } = await openEdit();
    await user.click(edit.getByRole('button', { name: 'Take off sale' }));
    expect(await edit.findByText(/isn't listed for sale any more/)).toBeInTheDocument();
    expect(edit.queryByRole('button', { name: 'Take off sale' })).not.toBeInTheDocument();
  });

  it('asks for a fee when Private is chosen without one', async () => {
    const sent = answerListings([listing({ stud: null })]);
    const { user, edit, save } = await openEdit();
    await user.selectOptions(edit.getByLabelText('Stud availability'), 'private');
    await user.click(save);
    expect(edit.getByText('Set a stud fee to stand Champagne Waltz at stud.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('takes a horse off sale, and ends a stud listing, each by itself', async () => {
    const sent = answerListings([listing()]);
    const { user, edit } = await openEdit();
    await user.click(edit.getByRole('button', { name: 'Take off sale' }));
    await editGone();
    await waitFor(() => expect(screen.queryByText(/^Sale /)).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Edit Champagne Waltz' }));
    expect(screen.queryByRole('button', { name: 'Take off sale' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'End stud listing' }));
    expect(await screen.findByText('You have no active listings.')).toBeInTheDocument();
    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'DELETE /api/v1/marketplace/list/100002',
      'DELETE /api/v1/horses/100002/stud-listing',
    ]);
  });

  it('refuses a price outside the limits here, and an emptied box', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, write, save } = await openEdit();
    for (const price of ['99', '']) {
      await write('Sale price EQ', price);
      await user.click(save);
      expect(edit.getByText('Set a sale price from 100 to 9,999,999 EQ.')).toBeInTheDocument();
    }
    await write('Sale price EQ', '1800');
    await write('Stud fee EQ', '');
    await user.click(save);
    expect(edit.getByText('Set a stud fee, or press End stud listing.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('asks no stud terms of a mare or of a stallion over 20, who can only be taken off', async () => {
    answerListings([
      listing({ id: 1, name: 'Wild Haze', sex: 'Mare', stud: null }),
      listing({ id: 2, name: 'Old King', age: 21 }),
    ]);
    const { user, edit } = await openEdit('Wild Haze');
    expect(edit.queryByLabelText('Stud fee EQ')).not.toBeInTheDocument();
    await user.click(edit.getByRole('button', { name: 'Close' }));
    await editGone();
    await user.click(screen.getByRole('button', { name: 'Edit Old King' }));
    expect(await screen.findByRole('button', { name: 'End stud listing' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Stud fee EQ')).not.toBeInTheDocument();
  });

  it('Back closes Edit listing first, and My listings next', async () => {
    answerListings([listing()]);
    await openEdit();
    act(() => window.history.back());
    await editGone();
    expect(screen.getByRole('dialog', { name: 'My listings' })).toBeInTheDocument();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Edit listing, when the listing changed elsewhere or an answer is lost', () => {
  const theHorse = () => atServer.find(({ id }) => id === 100002)!;
  const paste = async (
    user: ReturnType<typeof userEvent.setup>,
    box: HTMLElement,
    text: string
  ) => {
    await user.clear(box);
    await user.click(box);
    await user.paste(text);
  };
  const lost = (isMade = false): Refusal => ({ status: 0, isMade });

  it('never puts a horse back on sale that was taken off elsewhere', async () => {
    const sent = answerListings([listing()], ({ path }) =>
      path.includes('/marketplace/list/') && !theHorse().sale
        ? { status: 400, message: 'Horse is not listed for sale' }
        : undefined
    );
    const { user, edit, write, save } = await openEdit();
    theHorse().sale = null;
    await user.click(edit.getByRole('button', { name: 'Take off sale' }));
    await edit.findByText(/isn't listed for sale any more/);
    expect(edit.getByLabelText('Sale price EQ')).toHaveValue('');
    await write('Stud fee EQ', '500');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'DELETE /api/v1/marketplace/list/100002',
      'POST /api/v1/horses/100002/stud-listing',
    ]);
    expect(theHorse().sale).toBeNull();
  });

  it('forgets a new price when the horse turns out to be off sale', async () => {
    const sent = answerListings([listing()], ({ method }) =>
      method === 'PATCH' ? { status: 409, code: 'listingGone' } : undefined
    );
    const { user, edit, write, save } = await openEdit();
    theHorse().sale = null;
    await write('Sale price EQ', '2000');
    await user.click(save);
    await edit.findByText(/no longer for sale/);
    expect(edit.getByLabelText('Sale price EQ')).toHaveValue('');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent).toHaveLength(1);
  });

  it('sends a fee alone with its mark, and a chosen mode without it', async () => {
    answerListings([listing()]);
    const { user, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    await editGone();
    expect(searches).toEqual(['?feeOnly=true']);
    await screen.findByText('Stud 500 EQ');
    await user.click(screen.getByRole('button', { name: 'Edit Champagne Waltz' }));
    await user.selectOptions(await screen.findByLabelText('Stud availability'), 'public');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await editGone();
    expect(searches).toEqual(['?feeOnly=true', '']);
  });

  it('says that a stallion has left stud, shows it, and does not put him back', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = null;
    await write('Stud fee EQ', '500');
    await user.click(save);
    expect(
      await edit.findByText('The stud fee was not saved. Champagne Waltz is no longer at stud.')
    ).toBeInTheDocument();
    expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('');
    expect(edit.queryByRole('button', { name: 'End stud listing' })).not.toBeInTheDocument();
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent).toHaveLength(1);
    expect(theHorse().stud).toBeNull();
  });

  it('says that a number is too high, and never saves another one', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, save } = await openEdit();
    const price = edit.getByLabelText('Sale price EQ');
    const fee = edit.getByLabelText('Stud fee EQ');
    for (const text of ['10,000,000', '10000000', '99999999999999999999']) {
      await paste(user, price, text);
      await user.click(save);
      expect(price).toHaveValue(text);
      expect(
        edit.getByText('That sale price is too high. Set one from 100 to 9,999,999 EQ.')
      ).toBeInTheDocument();
    }
    await paste(user, price, '1,800');
    await paste(user, fee, '2147483648');
    await user.click(save);
    expect(
      edit.getByText('That stud fee is too high. The highest is 2,147,483,647 EQ.')
    ).toBeInTheDocument();
    await paste(user, fee, '18.50');
    await user.click(save);
    expect(edit.getByText('Write the stud fee as a whole number, like 1,800.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    await paste(user, fee, '2,147,483,647');
    await user.click(save);
    await editGone();
    expect(sent[0].body).toEqual({ studFee: 2147483647 });
  });

  it('closes when the change was made and only its answer was lost', async () => {
    const sent = answerListings([listing()], () => lost(true));
    const { user, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await editGone();
    expect(await screen.findByText('Sale 2,000 EQ')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('shows the listing as it is when an answer was lost and nothing was changed', async () => {
    let isFirst = true;
    const sent = answerListings([listing()], () => {
      if (!isFirst) return undefined;
      isFirst = false;
      theHorse().sale = { price: 1900 };
      return lost();
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    expect(
      await edit.findByText('No answer came back. Champagne Waltz is for sale at 1,900 EQ.')
    ).toBeInTheDocument();
    expect(edit.queryByText(/not saved/)).not.toBeInTheDocument();
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent[1].body).toEqual({ price: 2000, expectedPrice: 1900 });
  });

  it('says it is not known yet while nothing can be read, and only reads until it is', async () => {
    const sent = answerListings([listing()], () => lost(true));
    isVisitDown = true;
    const { user, edit, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    expect(
      await edit.findByText(
        'No answer came back, so it is not known yet whether the stud listing of Champagne Waltz was saved.'
      )
    ).toBeInTheDocument();
    expect(edit.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    const again = edit.getByRole('button', { name: 'Read the listing again' });
    await waitFor(() => expect(again).toHaveFocus());
    isVisitDown = false;
    await user.click(again);
    await editGone();
    expect(await screen.findByText('Stud 500 EQ')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('says in My listings that a change is not known, not that it was refused', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answerListings([listing()], async () => {
      await held;
      return lost();
    });
    isVisitDown = true;
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await user.click(edit.getByRole('button', { name: 'Close' }));
    await editGone();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^No answer came back, so it is not known yet whether the sale price of Champagne Waltz was saved\.$/
    );
  });
});

describe('the Sales book', () => {
  const thisYear = new Date().getFullYear();
  const sale = (id: number, over: Partial<SaleHistoryEntry> = {}): SaleHistoryEntry => ({
    id,
    horseId: 100000 + id,
    horseName: `TestFixture-Horse ${id}`,
    breedName: 'Arabian',
    imageUrl: null,
    salePrice: 4650,
    soldAt: `${thisYear}-01-28T17:00:00.000Z`,
    type: 'sold',
    counterparty: 'Northwind Farm',
    ...over,
  });

  function answerSales(first: SaleHistoryEntry[], older: SaleHistoryEntry[] = []) {
    server.use(
      http.get('*/api/v1/marketplace/history', ({ request }) => {
        const isOlder = new URL(request.url).searchParams.has('cursor');
        const hasMore = !isOlder && older.length > 0;
        return HttpResponse.json({
          success: true,
          data: isOlder ? older : first,
          pageInfo: { nextCursor: hasMore ? 'older' : null, hasMore },
        });
      })
    );
  }

  it('says who each horse went to or came from, when, and for how much', async () => {
    answerSales([
      sale(2),
      sale(1, {
        type: 'bought',
        counterparty: 'Clove Creek',
        soldAt: '2020-06-05T17:00:00.000Z',
        horseId: null,
        breedName: null,
      }),
    ]);
    await openBook('sales');
    const [sold, bought] = within(
      await screen.findByRole('list', { name: 'Sales and purchases' })
    ).getAllByRole('listitem');
    expect(sold).toHaveTextContent(/Sold to Northwind Farm · Jan 28 4,650 EQ$/);
    expect(bought).toHaveTextContent(/Bought from Clove Creek · Jun 5, 2020 4,650 EQ$/);
    expect(bought).not.toHaveTextContent('№');
  });

  it('brings older sales and puts the keyboard on the first of them', async () => {
    answerSales([sale(3), sale(2)], [sale(1)]);
    const user = await openBook('sales');
    await user.click(await screen.findByRole('button', { name: 'Show older sales' }));
    const first = (await screen.findByText('TestFixture-Horse 1')).closest('li');
    await waitFor(() => expect(first).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Show older sales' })).not.toBeInTheDocument();
  });

  it('gives the keyboard back after Try again: to the button, then to the sales', async () => {
    let isDown = true;
    answerSales([sale(1)]);
    server.use(
      http.get('*/api/v1/marketplace/history', () =>
        isDown ? HttpResponse.json({ success: false }, { status: 500 }) : undefined
      )
    );
    const user = await openBook('sales');
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus());
    isDown = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    const list = await screen.findByRole('list', { name: 'Sales and purchases' });
    await waitFor(() => expect(list).toHaveFocus());
  });

  it('changes places with My listings in the same window', async () => {
    answerSales([]);
    answerListings([]);
    const user = await openBook('sales');
    expect(await screen.findByText('You have not bought or sold a horse yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See my listings' }));
    expect(await screen.findByRole('dialog', { name: 'My listings' })).toBeInTheDocument();
    expect(await screen.findByText('You have no active listings.')).toBeInTheDocument();
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
