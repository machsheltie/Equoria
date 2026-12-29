/**
 * GroomList — two presses that arrive before React redraws send one marketplace refresh, so
 * a paid one is charged once (Equoria-4ixyu.2). The guard is released when the refresh
 * settles, however it ends, and a page left and opened again still shows it running.
 *
 * Real component, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { MockAuthProvider } from '@/test/utils';
import GroomList from '../groom/GroomList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const marketplaceUrl = `${base}/api/v1/groom-marketplace`;
const refreshUrl = `${base}/api/v1/groom-marketplace/refresh`;
const poolUrl = `${base}/api/v1/groom-marketplace/free-agents`;

const offer = {
  marketplaceId: 'groom-1',
  firstName: 'Sarah',
  lastName: 'Johnson',
  starLevel: 'rookie',
  weeklyFee: 100,
  personality: 'gentle',
  experience: 8,
  sessionRate: 100,
  bio: 'Experienced foal care specialist.',
  availability: true,
};

const market = (grooms: unknown[]) => ({
  grooms,
  lastRefresh: '2026-10-29T00:00:00Z',
  nextFreeRefresh: '2026-10-30T00:00:00Z',
  refreshCost: 50,
  canRefreshFree: false,
  refreshCount: 1,
  maxHorsesPerGroom: 4,
});

const refreshed = () => HttpResponse.json({ success: true, data: market([offer]) });
const refused = () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 400 });

/** The first refresh gets `first`, held until `answer`; any later one is answered at once. */
function holdFirst(first: () => Response, grooms: unknown[] = [offer]) {
  let posts = 0;
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.get(marketplaceUrl, () => HttpResponse.json({ success: true, data: market(grooms) })),
    http.get(poolUrl, () => HttpResponse.json({ success: true, data: { grooms: [], total: 0 } })),
    http.post(refreshUrl, async () => {
      posts += 1;
      if (posts > 1) return refreshed();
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

function open(qc: QueryClient) {
  return render(tree(qc));
}

function tree(qc: QueryClient) {
  return (
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <GroomList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

const refreshButton = () => screen.findByTestId('refresh-button');

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

describe('GroomList and two presses on Refresh before a redraw (Equoria-4ixyu.2)', () => {
  it('sends one paid refresh', async () => {
    const { posts, answer } = holdFirst(refreshed);
    const qc = newClient();
    open(qc);
    const button = await refreshButton();
    pressAtOnce(button, button);
    await settle();
    expect(posts()).toBe(1);
    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    expect(posts()).toBe(1);
  });

  // A browser takes the keyboard off a button as it is switched off; jsdom does not, so the
  // test does it by hand. The button stays `disabled`, as StaffHire.reload requires.
  const dropKeyboard = () => {
    const elsewhere = document.body.appendChild(document.createElement('input'));
    elsewhere.focus();
    elsewhere.remove();
  };

  it.each([
    ['success', refreshed],
    ['a refusal', refused],
  ])('a keyboard press has the button back after %s', async (_ending, first) => {
    const { answer } = holdFirst(first);
    const qc = newClient();
    const user = userEvent.setup();
    open(qc);
    const button = await refreshButton();
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(button).toBeDisabled());
    dropKeyboard();
    expect(document.body).toHaveFocus();

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await waitFor(() => expect(button).toHaveFocus());
  });

  // A second Space or Enter would pay again, and a player who clicked was not using them.
  it.each([
    ['success', refreshed],
    ['a refusal', refused],
  ])('a mouse click leaves the keyboard off the paid button after %s', async (_ending, first) => {
    const { posts, answer } = holdFirst(first);
    const qc = newClient();
    const user = userEvent.setup();
    open(qc);
    const button = await refreshButton();
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).not.toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await settle();
    expect(posts()).toBe(1);
  });

  it('the button under an empty list sends one refresh too', async () => {
    const { posts, answer } = holdFirst(refreshed, []);
    const qc = newClient();
    open(qc);
    await screen.findByText('No Grooms Available');
    const [top, bottom] = screen.getAllByRole('button', { name: /^refresh/i });
    pressAtOnce(bottom, top);
    await settle();
    expect(posts()).toBe(1);
    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
  });

  it.each([
    ['success', refreshed],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another refresh can be bought after %s', async (_ending, first) => {
    const { posts, answer } = holdFirst(first);
    const qc = newClient();
    open(qc);
    const button = await refreshButton();
    pressAtOnce(button);
    await waitFor(() => expect(posts()).toBe(1));
    answer();
    // The cache first: the button may not be drawn busy yet.
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await waitFor(() => expect(button).toBeEnabled());

    pressAtOnce(button);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a page left and opened again shows the running refresh and cannot buy another', async () => {
    const { posts, answer } = holdFirst(refreshed);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await refreshButton());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    open(qc);
    const button = await refreshButton();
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

  it('a refresh refused before the returned page listens leaves no button waiting', async () => {
    const { posts, answer } = holdFirst(refused);
    const qc = newClient();
    const page = open(qc);
    pressAtOnce(await refreshButton());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree(qc), async () => {
      waiting = await refreshButton();
      expect(waiting).toBeDisabled();
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).toBeEnabled();

    const button = await refreshButton();
    await waitFor(() => expect(button).toBeEnabled());
    pressAtOnce(button);
    await waitFor(() => expect(posts()).toBe(2));
  });
});
