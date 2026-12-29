/**
 * VeterinarianPage — two presses that arrive before React redraws send one booking, so the
 * first one's result is the one shown (Equoria-pwx0m). The guard is released when the
 * booking settles, however it ends.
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
import VeterinarianPage from '../VeterinarianPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const SERVICES = `${base}/api/v1/vet/services`;
const HORSES = `${base}/api/v1/vet/horses`;
const BOOK = `${base}/api/v1/vet/book-appointment`;

const services = [
  { id: 'health-check', name: 'General Health Check', cost: 100, actionLabel: 'Vet Horse' },
  { id: 'genetic-testing', name: 'Genetic Testing', cost: 500, actionLabel: 'Run Panel' },
];
const horses = [
  {
    id: 1,
    name: 'Due Mare',
    vetted: false,
    geneticsTested: false,
    vetHealth: 'Bad',
    healthCheckFee: 400,
  },
];

function stub() {
  server.use(
    http.get(SERVICES, () => HttpResponse.json({ success: true, data: services })),
    http.get(HORSES, () => HttpResponse.json({ success: true, data: horses }))
  );
}

function renderPage(
  entry: string,
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
) {
  return { queryClient: qc, ...render(tree(entry, qc)) };
}

function tree(entry: string, qc: QueryClient) {
  return (
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[entry]}>
          <VeterinarianPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('VeterinarianPage and two presses before a redraw (Equoria-pwx0m)', () => {
  beforeEach(() => stub());

  const booked = () =>
    HttpResponse.json({
      success: true,
      data: { horse: { id: 1, name: 'Due Mare', feedHealth: 'Excellent' } },
    });
  const refused = () =>
    HttpResponse.json({ success: false, message: 'already', data: null }, { status: 409 });

  /** The first booking gets `first`, held until `answer`; any later one is refused at once. */
  function holdFirst(first: () => Response) {
    const sent: unknown[] = [];
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(BOOK, async ({ request }) => {
        sent.push(await request.json());
        if (sent.length > 1) return refused();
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

  const button = async (serviceId: string) => {
    const found = await screen.findByTestId(`service-confirm-${serviceId}`);
    await waitFor(() => expect(found).toBeEnabled());
    return found;
  };

  /** Lets a request that should not have been made reach the server. */
  const settle = () => act(() => delay(50));

  it.each([
    ['health-check', 'health-check', 'Due Mare is in Excellent health.'],
    ['health-check', 'genetic-testing', 'Due Mare is in Excellent health.'],
    ['genetic-testing', 'genetic-testing', "Due Mare's color panel is done."],
    ['genetic-testing', 'health-check', "Due Mare's color panel is done."],
  ])(
    '%s then %s in one tick: one booking is sent and its result is shown',
    async (firstId, secondId, words) => {
      const { sent, answer } = holdFirst(booked);
      renderPage('/vet?horseId=1');
      pressAtOnce(await button(firstId), await button(secondId));
      await settle();
      answer();

      expect(await screen.findByText(words)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(sent).toHaveLength(1);
    }
  );

  it.each([
    ['success', booked],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another booking can be made after %s', async (_ending, first) => {
    const { sent, answer } = holdFirst(first);
    const { queryClient } = renderPage('/vet?horseId=1');
    const check = await button('health-check');
    pressAtOnce(check);
    answer();
    // The cache first: the button may not be drawn busy yet.
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(check).not.toHaveAttribute('aria-busy'));

    pressAtOnce(await button('health-check'));
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('a page left and opened again waits for the running booking, then can book', async () => {
    const { sent, answer } = holdFirst(booked);
    const page = renderPage('/vet?horseId=1');
    pressAtOnce(await button('health-check'));
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    renderPage('/vet?horseId=1', page.queryClient);
    // The returned page shows the running booking: the horse is chosen, no box can be pressed.
    for (const id of ['health-check', 'genetic-testing']) {
      expect(await screen.findByTestId(`service-horse-select-${id}`)).toHaveValue('1');
      expect(screen.getByTestId(`service-confirm-${id}`)).toBeDisabled();
    }
    pressAtOnce(screen.getByTestId('service-confirm-health-check'));
    await settle();
    expect(sent).toHaveLength(1);

    answer();
    await waitFor(() => expect(page.queryClient.isMutating()).toBe(0));
    await button('genetic-testing');
    pressAtOnce(await button('health-check'));
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('a booking refused before the returned page starts listening leaves no button waiting', async () => {
    // A 400: the Vet's 409 also marks the service list out of date, and a returned page
    // that hears that redraws at once, which counts again and hides the fault.
    const { sent, answer } = holdFirst(() =>
      HttpResponse.json({ success: false, message: 'short', data: null }, { status: 400 })
    );
    const page = renderPage('/vet?horseId=1');
    pressAtOnce(await button('health-check'));
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree('/vet?horseId=1', page.queryClient), async () => {
      // Drawn while the booking runs, and answered before the page hears of anything.
      waiting = await screen.findByTestId('service-confirm-genetic-testing');
      expect(waiting).toBeDisabled();
      answer();
      await waitFor(() => expect(page.queryClient.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).toBeEnabled();

    await button('genetic-testing');
    pressAtOnce(await button('health-check'));
    await waitFor(() => expect(sent).toHaveLength(2));
  });
});
