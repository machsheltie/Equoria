/**
 * FeedShopPage: one press, one payment (Equoria-4ixyu.1).
 *
 * Two presses that arrive before React redraws buy one tier's packs once. A different
 * tier can still be bought meanwhile, and each running tier keeps showing it, also on
 * a page opened again.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import FeedShopPage from '../FeedShopPage';

const tier = (id: string, name: string) => ({
  id,
  name,
  description: name,
  packPrice: 100,
  perUnit: 1,
  statRollPct: 5,
  pregnancyBonusPct: 2,
});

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
      <MemoryRouter>
        <FeedShopPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const bought = () => HttpResponse.json({ remainingMoney: 4900 });
const refused = () =>
  HttpResponse.json({ success: false, message: 'no', data: null }, { status: 400 });

/**
 * The first purchase of each tier gets `first`, held until `answer`; a repeat of the
 * same tier is refused at once. `sent` lists the tiers in the order they arrived.
 */
function holdFirst(first: () => Response) {
  const sent: string[] = [];
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.post('/api/v1/feed-shop/purchase', async ({ request }) => {
      const { feedTier } = (await request.json()) as { feedTier: string };
      const repeat = sent.includes(feedTier);
      sent.push(feedTier);
      if (repeat) return refused();
      await answered;
      return first();
    })
  );
  return { sent, answer: () => answer() };
}

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const ready = async (tierId = 'basic') => {
  const button = await screen.findByTestId(`buy-${tierId}`);
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  return button;
};

describe('FeedShopPage: one press, one payment (Equoria-4ixyu.1)', () => {
  beforeEach(() => {
    server.use(
      http.get('/api/v1/feed-shop/catalog', () =>
        HttpResponse.json([tier('basic', 'Basic Feed'), tier('elite', 'Elite Feed')])
      )
    );
  });

  it('two presses in one tick send one purchase, with no refusal shown', async () => {
    const { sent, answer } = holdFirst(bought);
    const qc = newClient();
    open(qc);
    const button = await ready();
    pressAtOnce(button, button);
    await settle();
    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));

    expect(sent).toEqual(['basic']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('another tier can be bought meanwhile, and both keep showing as running', async () => {
    const { sent, answer } = holdFirst(bought);
    const qc = newClient();
    open(qc);
    const basic = await ready();
    pressAtOnce(basic);
    await waitFor(() => expect(basic).toHaveAttribute('aria-busy', 'true'));
    const elite = await ready('elite');
    pressAtOnce(elite);
    await waitFor(() => expect(elite).toHaveAttribute('aria-busy', 'true'));

    expect(basic).toHaveAttribute('aria-busy', 'true');
    pressAtOnce(basic, elite);
    await settle();
    expect(sent).toEqual(['basic', 'elite']);
    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
  });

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
  ])('the same tier can be bought again after %s', async (_ending, first) => {
    const { sent, answer } = holdFirst(first);
    const qc = newClient();
    open(qc);
    pressAtOnce(await ready());
    answer();
    // The cache first: the button may not be drawn busy yet.
    await waitFor(() => expect(qc.isMutating()).toBe(0));

    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('a page left and opened again waits for the running tier only, then can buy', async () => {
    const { sent, answer } = holdFirst(bought);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    open(qc);
    const basic = await screen.findByTestId('buy-basic');
    expect(basic).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('buy-elite')).not.toHaveAttribute('aria-busy');
    pressAtOnce(basic);
    await settle();
    expect(sent).toHaveLength(1);

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('a purchase refused before the returned page listens leaves no button waiting', async () => {
    const { sent, answer } = holdFirst(refused);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree(qc), async () => {
      waiting = await screen.findByTestId('buy-basic');
      expect(waiting).toHaveAttribute('aria-busy', 'true');
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).not.toHaveAttribute('aria-busy');

    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(2));
  });
});
