/**
 * TrainerList — two presses that arrive before React redraws send one marketplace refresh (so
 * a paid one is charged once) and one hire (Equoria-4ixyu.3). The guard is released when the
 * request settles, however it ends, and a page left and opened again still shows it running.
 *
 * Real component, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { MockAuthProvider } from '@/test/utils';
import TrainerList from '../trainer/TrainerList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const marketplaceUrl = `${base}/api/v1/trainers/marketplace`;
const hireUrl = `${base}/api/v1/trainers/marketplace/hire`;
const refreshUrl = `${base}/api/v1/trainers/marketplace/refresh`;

const offer = (marketplaceId: string, firstName: string) => ({
  marketplaceId,
  firstName,
  lastName: 'Vane',
  starLevel: 'expert',
  personality: 'focused',
  speciality: 'Dressage',
  sessionRate: 100,
  bio: 'Patient with nervous horses.',
  availability: true,
});

const market = {
  trainers: [offer('mk-1', 'Ada'), offer('mk-2', 'Bea')],
  lastRefresh: '2026-10-01T00:00:00Z',
  nextFreeRefresh: '2026-10-08T00:00:00Z',
  refreshCost: 50,
  canRefreshFree: false,
};

const refreshed = () => HttpResponse.json({ success: true, data: market });
const hired = () =>
  HttpResponse.json({ success: true, data: { trainer: { id: 900 }, cost: 0 } }, { status: 201 });
const refused = () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });

/** The first POST to `url` gets `first`, held until `answer`; later ones succeed at once. */
function holdFirst(url: string, first: () => Response, later: () => Response) {
  let posts = 0;
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.get(marketplaceUrl, () => HttpResponse.json({ success: true, data: market })),
    http.post(url, async () => {
      posts += 1;
      if (posts > 1) return later();
      await answered;
      return first();
    })
  );
  return { posts: () => posts, answer: () => answer() };
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function tree(qc: QueryClient) {
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MockAuthProvider userOverrides={{ money: 5000 }}>
          <TrainerList horseId={1} />
        </MockAuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const open = (qc: QueryClient) => render(tree(qc));

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const hireButton = (id: 'mk-1' | 'mk-2') => screen.findByTestId(`hire-button-${id}`);
const refreshButton = async () => {
  await hireButton('mk-1');
  return screen.getByTestId('refresh-marketplace-button');
};

const actions = [
  {
    action: 'refresh',
    url: refreshUrl,
    succeeds: refreshed,
    pressed: refreshButton,
    other: refreshButton,
  },
  {
    action: 'hire',
    url: hireUrl,
    succeeds: hired,
    pressed: () => hireButton('mk-1'),
    other: () => hireButton('mk-2'),
  },
];

describe.each(actions)(
  'TrainerList and one $action at a time (Equoria-4ixyu.3)',
  ({ url, succeeds, pressed, other }) => {
    it('two presses in one tick send one request', async () => {
      const { posts, answer } = holdFirst(url, succeeds, succeeds);
      const qc = newClient();
      open(qc);
      const first = await pressed();
      pressAtOnce(first, await other());
      await settle();
      expect(posts()).toBe(1);
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      expect(posts()).toBe(1);
    });

    it.each([
      ['success', succeeds],
      ['a refusal', refused],
      ['a network failure', () => HttpResponse.error()],
    ])('another can be sent after %s', async (_ending, first) => {
      const { posts, answer } = holdFirst(url, first, succeeds);
      const qc = newClient();
      open(qc);
      pressAtOnce(await pressed());
      await waitFor(() => expect(posts()).toBe(1));
      answer();
      // The cache first: the button may not be drawn busy yet.
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      const again = await other();
      await waitFor(() => expect(again).toBeEnabled());

      pressAtOnce(again);
      await waitFor(() => expect(posts()).toBe(2));
    });

    it('a page left and opened again shows it running and cannot send another', async () => {
      const { posts, answer } = holdFirst(url, refused, succeeds);
      const qc = newClient();
      const page = open(qc);
      pressAtOnce(await pressed());
      await waitFor(() => expect(posts()).toBe(1));
      page.unmount();

      open(qc);
      const button = await other();
      expect(button).toBeDisabled();
      pressAtOnce(button);
      await settle();
      expect(posts()).toBe(1);

      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      await waitFor(() => expect(button).toBeEnabled());
      pressAtOnce(button);
      await waitFor(() => expect(posts()).toBe(2));
    });

    it('an answer before the returned page listens leaves no button waiting', async () => {
      const { posts, answer } = holdFirst(url, refused, succeeds);
      const qc = newClient();
      const page = open(qc);
      pressAtOnce(await pressed());
      await waitFor(() => expect(posts()).toBe(1));
      page.unmount();

      let waiting!: HTMLElement;
      await openBeforeListening(tree(qc), async () => {
        waiting = await other();
        expect(waiting).toBeDisabled();
        answer();
        await waitFor(() => expect(qc.isMutating()).toBe(0));
      });
      // Asked at once: any later redraw counts again and would hide the fault.
      expect(waiting).toBeEnabled();
    });
  }
);
