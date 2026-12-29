/**
 * FarrierPage — two presses that arrive before React redraws send one shoeing, so the
 * first one's result is the one shown (Equoria-pwx0m). The guard is released when the
 * shoeing settles, however it ends.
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
import FarrierPage from '../FarrierPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const SERVICES = `${base}/api/v1/farrier/shoe-types`;
const HORSES = `${base}/api/v1/farrier/horses`;
const SHOE = `${base}/api/v1/farrier/shoe-horse`;

const services = [{ id: 'basic-shoes', name: 'Basic Shoes', cost: 50, actionLabel: 'Shoe Horse' }];
const horses = [{ id: 1, name: 'Starlight', shod: false }];

function stub(opts: { servicesBody: unknown }) {
  server.use(
    http.get(SERVICES, () => HttpResponse.json({ success: true, data: opts.servicesBody })),
    http.get(HORSES, () => HttpResponse.json({ success: true, data: horses }))
  );
}

function renderPage(entry: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    queryClient: qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[entry]}>
          <FarrierPage />
        </MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe('FarrierPage and two presses before a redraw (Equoria-pwx0m)', () => {
  const twoServices = [...services, { ...services[0], id: 'other-shoes', name: 'Other' }];
  beforeEach(() => stub({ servicesBody: twoServices }));

  const shod = () =>
    HttpResponse.json({
      success: true,
      data: { horse: { id: 1, name: 'Starlight' }, statGained: 'speed' },
    });
  const refused = () =>
    HttpResponse.json({ success: false, message: 'shod', data: null }, { status: 409 });

  /** The first shoeing gets `first`, held until `answer`; any later one is refused at once. */
  function holdFirst(first: () => Response) {
    let posts = 0;
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(SHOE, async () => {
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

  const button = async (serviceId = 'basic-shoes') => {
    const found = await screen.findByTestId(`service-confirm-${serviceId}`);
    await waitFor(() => expect(found).toBeEnabled());
    return found;
  };

  /** Lets a request that should not have been made reach the server. */
  const settle = () => act(() => delay(50));

  it.each(['basic-shoes', 'other-shoes'])(
    'basic-shoes then %s in one tick: one shoeing is sent and its result is shown',
    async (secondId) => {
      const { posts, answer } = holdFirst(shod);
      renderPage('/farrier?horseId=1');
      pressAtOnce(await button(), await button(secondId));
      await settle();
      answer();

      expect(
        await screen.findByText('Starlight has been shod and gained +1 Speed.')
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(posts()).toBe(1);
    }
  );

  it.each([
    ['success', shod],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another shoeing can be booked after %s', async (_ending, first) => {
    const { posts, answer } = holdFirst(first);
    const { queryClient } = renderPage('/farrier?horseId=1');
    const pressed = await button();
    pressAtOnce(pressed);
    answer();
    // The cache first: the button may not be drawn busy yet.
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(pressed).not.toHaveAttribute('aria-busy'));

    pressAtOnce(await button());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a page left and opened again waits for the running shoeing, then can book', async () => {
    const { posts, answer } = holdFirst(shod);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const open = () =>
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/farrier?horseId=1']}>
            <FarrierPage />
          </MemoryRouter>
        </QueryClientProvider>
      );
    const page = open();
    pressAtOnce(await button());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    open();
    // The returned page shows the running shoeing: the horse is chosen, no box can be pressed.
    for (const id of ['basic-shoes', 'other-shoes']) {
      expect(await screen.findByTestId(`service-horse-select-${id}`)).toHaveValue('1');
      expect(screen.getByTestId(`service-confirm-${id}`)).toBeDisabled();
    }
    pressAtOnce(screen.getByTestId('service-confirm-basic-shoes'));
    await settle();
    expect(posts()).toBe(1);

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await button('other-shoes');
    pressAtOnce(await button());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a shoeing refused before the returned page starts listening leaves no button waiting', async () => {
    const { posts, answer } = holdFirst(refused);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const open = () => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/farrier?horseId=1']}>
          <FarrierPage />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const page = render(open());
    pressAtOnce(await button());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(open(), async () => {
      // Drawn while the shoeing runs, and answered before the page hears of anything.
      waiting = await screen.findByTestId('service-confirm-other-shoes');
      expect(waiting).toBeDisabled();
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).toBeEnabled();

    await button('other-shoes');
    pressAtOnce(await button());
    await waitFor(() => expect(posts()).toBe(2));
  });
});
