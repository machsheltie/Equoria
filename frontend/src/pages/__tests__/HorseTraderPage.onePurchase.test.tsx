/**
 * HorseTraderPage: one press, one payment (Equoria-4ixyu.1).
 *
 * Two presses that arrive before React redraws buy one horse. The guard is released
 * when the purchase settles, however it ends, and a page opened again during a
 * purchase shows it.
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
import HorseTraderPage from '../HorseTraderPage';

const breeds = [{ id: 1, name: 'Thoroughbred', description: 'A fast breed' }];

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
        <HorseTraderPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const bought = () =>
  HttpResponse.json({ success: true, data: { horse: { name: 'Comet' }, newBalance: 4000 } });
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
    http.post('*/api/v1/marketplace/store/buy', async () => {
      posts += 1;
      if (posts > 1) return refused();
      await answered;
      return first();
    })
  );
  return { posts: () => posts, answer: () => answer() };
}

/** Presses the button the given number of times, all before React can redraw. */
const pressAtOnce = (button: HTMLElement, times = 1) =>
  act(() => {
    for (let i = 0; i < times; i += 1) fireEvent.click(button);
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

async function chooseBreed() {
  const input = await screen.findByLabelText('Breed');
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.focus(input);
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'Thoroughbred' }));
}

/** Chooses the breed and returns the Buy button, ready to press. */
async function ready() {
  await chooseBreed();
  const button = screen.getByTestId('buy-horse-button');
  await waitFor(() => expect(button).toBeEnabled());
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  return button;
}

describe('HorseTraderPage: one press, one payment (Equoria-4ixyu.1)', () => {
  beforeEach(() => {
    server.use(
      http.get('*/api/v1/breeds', () => HttpResponse.json({ success: true, data: breeds })),
      http.get('*/api/v1/auth/profile', () =>
        HttpResponse.json({ success: true, data: { user: { id: 1, money: 5000 } } })
      )
    );
  });

  it('two presses in one tick buy one horse and show its result', async () => {
    const { posts, answer } = holdFirst(bought);
    open(newClient());
    pressAtOnce(await ready(), 2);
    await settle();
    answer();

    expect(await screen.findByTestId('purchase-success')).toHaveTextContent('Comet');
    expect(screen.queryByTestId('purchase-error')).not.toBeInTheDocument();
    expect(posts()).toBe(1);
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
  ])('another horse can be bought after %s', async (_ending, first) => {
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
    const button = screen.getByTestId('buy-horse-button');
    expect(button).toHaveAttribute('aria-busy', 'true');
    // Choosing a breed again must not make it pressable.
    await chooseBreed();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    pressAtOnce(button);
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
      waiting = await screen.findByTestId('buy-horse-button');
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
