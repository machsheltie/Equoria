/**
 * My listings, Edit listing and the Sales book as the player opens them (Equoria-aqxv4.6):
 * the real windows, hooks and API client; only the network is answered, as the server does.
 */
import { useState } from 'react';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { BrowserRouter } from 'react-router';
import { afterEach, expect } from 'vitest';
import type { SaleListing } from '@/lib/api-client';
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

export async function openBook(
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

export const listing = (over: Partial<SaleListing> = {}): SaleListing => ({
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
export type Refusal = {
  status: number;
  message?: string;
  code?: string;
  data?: object;
  isMade?: boolean;
};

/** What the server holds; a test changes it as another tab would. */
export let atServer: SaleListing[] = [];
/** What stood behind the ? of each stud listing sent. */
export const searches: string[] = [];
let isVisitDown = false;
export const setVisitDown = (isDown: boolean) => {
  isVisitDown = isDown;
};

/** Long enough after new terms were shown that a press is a new one. */
export const lookFirst = () => act(() => delay(600));

/** Keeps the player's listings as the server would, and refuses what `refuse` names. */
export function answerListings(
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
    (apply: (body: Record<string, never>, params: object) => object | void) =>
    async ({ request, params }: { request: Request; params: object }) => {
      const body = request.method === 'DELETE' ? null : await request.json();
      const asked = { method: request.method, path: new URL(request.url).pathname, body };
      sent.push(asked);
      await delay(20);
      const marks = new URL(request.url).searchParams;
      const isFeeOnly = marks.get('feeOnly') === 'true';
      const isNewListing = marks.get('newListing') === 'true';
      const isModeChange = marks.get('modeChange') === 'true';
      const refused =
        (await refuse(asked)) ??
        ((isFeeOnly || isModeChange) && !horse(params).stud
          ? { status: 409, code: 'notAtStud' }
          : undefined) ??
        (isNewListing && horse(params).stud ? { status: 409, code: 'alreadyAtStud' } : undefined);
      if (refused) {
        const { status, isMade, ...rest } = refused;
        if (isMade) apply(body, params);
        if (status === 0) return HttpResponse.error();
        return HttpResponse.json({ success: false, message: 'server words', ...rest }, { status });
      }
      return HttpResponse.json({ success: true, data: apply(body, params) ?? {} });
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
        const fee = body.studFee ?? each.stud?.fee ?? 0;
        each.stud = { mode: body.mode ?? each.stud?.mode ?? 'public', fee };
        const studStatus = each.stud.mode === 'private' ? 'At Private Stud' : 'At Public Stud';
        return { studStatus, studFee: fee };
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

export async function openEdit(name = 'Champagne Waltz') {
  const user = await openBook('listings');
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }));
  const edit = within(await screen.findByRole('dialog', { name: 'Edit listing' }));
  const write = async (label: string, text: string) => {
    await user.clear(edit.getByLabelText(label));
    if (text) await user.type(edit.getByLabelText(label), text);
  };
  return { user, edit, write, save: edit.getByRole('button', { name: 'Save changes' }) };
}

export const editGone = () =>
  waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Edit listing' })).not.toBeInTheDocument()
  );
