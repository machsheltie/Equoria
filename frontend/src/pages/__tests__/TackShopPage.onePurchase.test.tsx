/**
 * TackShopPage: one press, one payment (Equoria-4ixyu.1).
 *
 * Two presses that arrive before React redraws buy one item. The shop buys one thing
 * at a time, as its buttons already show; the guard is released when the purchase
 * settles, and a page opened again during a purchase shows it.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import TackShopPage from '../TackShopPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const INVENTORY = `${base}/api/v1/tack-shop/inventory`;
const PURCHASE = `${base}/api/v1/tack-shop/purchase`;

const saddle = {
  id: 'dressage-saddle',
  category: 'saddle',
  name: 'Dressage Saddle',
  description: 'A saddle made for Dressage.',
  cost: 500,
  tier: 'quality',
  disciplines: ['Dressage'],
};
const bridle = { ...saddle, id: 'plain-bridle', category: 'bridle', name: 'Plain Bridle' };

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function open(qc: QueryClient) {
  return render(tree(qc));
}

function tree(qc: QueryClient) {
  return (
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <TackShopPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const bought = () =>
  HttpResponse.json({ success: true, data: { item: saddle, remainingMoney: 4500 } });
const refused = () =>
  HttpResponse.json({ success: false, message: 'no', data: null }, { status: 400 });

/** The first purchase gets `first`, held until `answer`; any later one is refused at once. */
function holdFirst(first: () => Response) {
  let posts = 0;
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.post(PURCHASE, async () => {
      posts += 1;
      if (posts > 1) return refused();
      await answered;
      return first();
    })
  );
  return { posts: () => posts, answer: () => answer() };
}

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const ready = async (itemId = saddle.id) => {
  const button = await screen.findByTestId(`buy-${itemId}`);
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  return button;
};

describe('TackShopPage: one press, one payment (Equoria-4ixyu.1)', () => {
  beforeEach(() => {
    server.use(
      http.get(INVENTORY, () =>
        HttpResponse.json({
          success: true,
          data: {
            items: [saddle, bridle],
            categories: { saddle: [saddle], bridle: [bridle] },
            categoryDisplayNames: { saddle: 'Saddles', bridle: 'Bridles' },
          },
        })
      )
    );
  });

  it.each([saddle.id, bridle.id])(
    'the saddle then %s in one tick: one purchase is sent and its result is shown',
    async (secondId) => {
      const { posts, answer } = holdFirst(bought);
      open(newClient());
      pressAtOnce(await ready(), await ready(secondId));
      await settle();
      answer();

      expect(await screen.findByText(/Bought Dressage Saddle/)).toBeInTheDocument();
      expect(screen.queryByText(/Purchase failed/)).not.toBeInTheDocument();
      expect(posts()).toBe(1);
    }
  );

  it('the pressed button keeps the keyboard and looks busy while the purchase runs', async () => {
    const { answer } = holdFirst(refused);
    const qc = newClient();
    open(qc);
    const button = await ready();
    button.focus();
    pressAtOnce(button);

    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    // A browser takes the focus off a `disabled` button.
    expect(button).not.toHaveAttribute('disabled');
    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    expect(button).toHaveFocus();
  });

  it.each([
    ['success', bought],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another item can be bought after %s', async (_ending, first) => {
    const { posts, answer } = holdFirst(first);
    const qc = newClient();
    open(qc);
    pressAtOnce(await ready());
    answer();
    // The cache first: the button may not be drawn busy yet.
    await waitFor(() => expect(qc.isMutating()).toBe(0));

    pressAtOnce(await ready());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a page left and opened again waits for the running purchase, then can buy', async () => {
    const { posts, answer } = holdFirst(bought);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await ready());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    open(qc);
    for (const id of [saddle.id, bridle.id]) {
      expect(await screen.findByTestId(`buy-${id}`)).toHaveAttribute('aria-busy', 'true');
    }
    pressAtOnce(screen.getByTestId(`buy-${saddle.id}`));
    await settle();
    expect(posts()).toBe(1);

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    pressAtOnce(await ready());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a purchase refused before the returned page listens leaves no button waiting', async () => {
    const { posts, answer } = holdFirst(refused);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await ready());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree(qc), async () => {
      waiting = await screen.findByTestId(`buy-${saddle.id}`);
      expect(waiting).toHaveAttribute('aria-busy', 'true');
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).not.toHaveAttribute('aria-busy');

    pressAtOnce(await ready());
    await waitFor(() => expect(posts()).toBe(2));
  });
});
