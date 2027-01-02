/**
 * CreateShowDialog — two presses that arrive before React redraws host one show
 * (Equoria-4ixyu.6). Before this, the second request was refused as a taken name while the
 * first had made the show and taken the prize, so a player who renamed it paid again. The
 * guard is released when the request settles, however it ends, and a window opened again
 * still shows it running.
 *
 * Real component, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { holdFirstPost, pressAtOnce, settle } from '@/test/heldPost';
import { MockAuthProvider } from '@/test/utils';
import CreateShowDialog from '../CreateShowDialog';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const createUrl = `${base}/api/v1/shows/create`;
const nameTaken = 'Another show already has that name. Give yours a different one.';

const anyOpenNow = (_: string, node: Element | null) =>
  node?.tagName === 'P' && /is open to the Arena\.$/.test(node.textContent ?? '');
const openNow = (name: string) => (_: string, node: Element | null) =>
  node?.tagName === 'P' && node.textContent === `${name} is open to the Arena.`;

const hosted = () =>
  HttpResponse.json({ success: true, data: { show: { id: 7 } } }, { status: 201 });
const refused = () =>
  HttpResponse.json(
    { success: false, code: 'showNameTaken', message: 'RAW-SERVER-TEXT' },
    { status: 409 }
  );

function hold(first: () => Response, later: () => Response) {
  const held = holdFirstPost(createUrl, first, later);
  server.use(
    http.get(`${base}/api/v1/competition/disciplines`, () =>
      HttpResponse.json({
        success: true,
        data: { disciplines: ['Dressage'], disciplineDetails: [] },
      })
    ),
    http.get(`${base}/api/v1/shows/hosting`, () =>
      HttpResponse.json({ success: true, data: { hostedThisWeek: 0, weeklyLimit: 10 } })
    ),
    held.handler
  );
  return held;
}

/** With `gcTime` 0 the client forgets what nobody watches at once, not after five minutes. */
const newClient = (gcTime?: number) =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime } },
  });

const tree = (qc: QueryClient, onOpenChange: (open: boolean) => void) => (
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <CreateShowDialog open onOpenChange={onOpenChange} />
      </MockAuthProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

function open(qc: QueryClient) {
  const onOpenChange = vi.fn();
  return { onOpenChange, ...render(tree(qc, onOpenChange)) };
}

async function fillForm(name = 'Starlit Dressage Cup') {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/show name/i), name);
  const discipline = await screen.findByLabelText(/discipline/i);
  await waitFor(() => expect(within(discipline).getByText('Dressage')).toBeInTheDocument());
  await user.selectOptions(discipline, 'Dressage');
  const fee = screen.getByLabelText(/entry fee/i);
  await user.clear(fee);
  await user.type(fee, '50');
}

const hostButton = () => screen.getByRole('button', { name: /^Host Show/ });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });
const idle = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));

describe('CreateShowDialog hosts one show at a time (Equoria-4ixyu.6)', () => {
  it('two presses in one tick send one request, and the window closes', async () => {
    const { posts, answer } = hold(hosted, refused);
    const qc = newClient();
    const { onOpenChange } = open(qc);
    await fillForm();

    await pressAtOnce(hostButton(), 2);
    await settle();
    answer();
    await idle(qc);

    expect.soft(posts()).toBe(1);
    expect.soft(screen.queryByText(nameTaken)).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it.each([
    ['success', hosted],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another can be sent after %s', async (_ending, first) => {
    const { posts, answer } = hold(first, hosted);
    const qc = newClient();
    open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    answer();
    await idle(qc);
    await waitFor(() => expect(hostButton()).toBeEnabled());

    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a window opened again shows it running and cannot send another', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    const { onOpenChange } = open(qc);
    await fillForm();
    expect(hostButton()).toBeDisabled();
    expect(hostButton()).toHaveAttribute('aria-busy', 'true');
    expect(cancelButton()).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    await pressAtOnce(hostButton());
    await settle();
    expect(posts()).toBe(1);

    answer();
    await idle(qc);
    await waitFor(() => expect(hostButton()).toBeEnabled());
    expect(cancelButton()).toBeEnabled();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a window opened again names the show paid for meanwhile and offers only another', async () => {
    const { posts, bodies, answer } = hold(hosted, hosted);
    const qc = newClient();
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    const { onOpenChange, unmount } = open(qc);
    await fillForm();
    // The payment stands even when the week's count cannot be read again.
    server.use(
      http.get(`${base}/api/v1/shows/hosting`, () => HttpResponse.json({}, { status: 500 }))
    );
    answer();
    await idle(qc);
    expect(await screen.findByText(openNow('Starlit Dressage Cup'))).toBeInTheDocument();
    expect(hostButton()).toBeDisabled();
    await pressAtOnce(hostButton());
    await settle();
    expect(posts()).toBe(1);

    const user = userEvent.setup();
    await user.clear(screen.getByLabelText(/show name/i));
    await user.type(screen.getByLabelText(/show name/i), 'Moonlit Dressage Cup');
    expect(hostButton()).toBeEnabled();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ name: 'Moonlit Dressage Cup' });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    unmount();

    // Both have been seen: the next window starts afresh.
    open(qc);
    expect(hostButton()).toBeInTheDocument();
    expect(screen.queryByText(anyOpenNow)).not.toBeInTheDocument();
  });

  it('a show paid for while no window was open is named when one opens, until closed', async () => {
    const { posts, answer } = hold(hosted, refused);
    const qc = newClient(0);
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();
    answer();
    await idle(qc);

    const again = open(qc);
    expect(screen.getByText(openNow('Starlit Dressage Cup'))).toBeInTheDocument();
    await fillForm(' starlit dressage cup');
    expect(hostButton()).toBeDisabled();
    await pressAtOnce(cancelButton());
    expect(again.onOpenChange).toHaveBeenCalledWith(false);
    again.unmount();

    open(qc);
    expect(screen.queryByText(anyOpenNow)).not.toBeInTheDocument();
  });

  it.each([
    ['refused', refused],
    ['lost', () => HttpResponse.error()],
  ])('a payment %s while no window was open is offered again as unpaid', async (_how, first) => {
    const { posts, answer } = hold(first, hosted);
    const qc = newClient();
    const view = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    view.unmount();
    answer();
    await idle(qc);

    open(qc);
    await fillForm();
    expect(screen.queryByText(anyOpenNow)).not.toBeInTheDocument();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('an answer before the returned window listens leaves no button waiting', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    const first = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    await openBeforeListening(tree(qc, vi.fn()), async () => {
      answer();
      await idle(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(hostButton()).toBeEnabled();
    expect(cancelButton()).toBeEnabled();
  });
});

const networkLine = "Can't reach the stable. Check your connection and try again.";
const weekFullLine = /hosted all the shows you can this week/i;
const lost = () => HttpResponse.error();
const weekRefused = () =>
  HttpResponse.json(
    { success: false, code: 'weeklyShowLimitReached', message: 'RAW-SERVER-TEXT' },
    { status: 409 }
  );

/** Sends one show and leaves the page before its answer. */
async function sendAndLeave(qc: QueryClient, posts: () => number) {
  const view = open(qc);
  await fillForm();
  await pressAtOnce(hostButton());
  await waitFor(() => expect(posts()).toBe(1));
  view.unmount();
}

describe('a refusal that arrives after the Host window was left (Equoria-6ntwu)', () => {
  it.each([
    ['refused while no window was open', false, refused, nameTaken],
    ['refused while the new window waits', true, refused, nameTaken],
    ['lost while no window was open', false, lost, networkLine],
    ['lost while the new window waits', true, lost, networkLine],
  ])('a show %s says so once in the new window', async (_how, openFirst, first, line) => {
    const { posts, answer } = hold(first, hosted);
    const qc = newClient(0);
    await sendAndLeave(qc, posts);
    if (openFirst) open(qc);
    answer();
    await idle(qc);
    if (!openFirst) open(qc);

    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await settle();
    expect(posts()).toBe(1);
  });

  it('a press that the form turns back takes the refusal away and sends nothing', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    await sendAndLeave(qc, posts);
    answer();
    await idle(qc);
    open(qc);
    expect(await screen.findByText(nameTaken)).toBeInTheDocument();

    await pressAtOnce(hostButton());
    await waitFor(() => expect(screen.queryByText(nameTaken)).not.toBeInTheDocument());
    expect(screen.getByText(/at least two characters/i)).toBeInTheDocument();
    await settle();
    expect(posts()).toBe(1);
  });

  it('the next show sent takes the refusal away for good', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    await sendAndLeave(qc, posts);
    answer();
    await idle(qc);
    const again = open(qc);
    expect(await screen.findByText(nameTaken)).toBeInTheDocument();

    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(again.onOpenChange).toHaveBeenCalledWith(false));
    expect(posts()).toBe(2);
    again.unmount();

    open(qc);
    expect(screen.queryByText(nameTaken)).not.toBeInTheDocument();
  });

  it('closing the window takes the refusal away', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    await sendAndLeave(qc, posts);
    answer();
    await idle(qc);
    const again = open(qc);
    expect(await screen.findByText(nameTaken)).toBeInTheDocument();
    await pressAtOnce(cancelButton());
    expect(again.onOpenChange).toHaveBeenCalledWith(false);
    again.unmount();

    open(qc);
    expect(screen.queryByText(nameTaken)).not.toBeInTheDocument();
    await settle();
    expect(posts()).toBe(1);
  });

  it('a full week that was also the refusal is said once', async () => {
    const { posts, answer } = hold(weekRefused, hosted);
    const qc = newClient();
    await sendAndLeave(qc, posts);
    server.use(
      http.get(`${base}/api/v1/shows/hosting`, () =>
        HttpResponse.json({ success: true, data: { hostedThisWeek: 10, weeklyLimit: 10 } })
      )
    );
    answer();
    await idle(qc);

    open(qc);
    expect(await screen.findByText('10 of 10 shows this week')).toBeInTheDocument();
    expect(screen.getAllByText(weekFullLine)).toHaveLength(1);
  });

  it.each([
    ['before', true],
    ['after', false],
  ])('a sign-in that ended %s the refusal leaves none for the next', async (_when, endsFirst) => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    await sendAndLeave(qc, posts);
    // A sign-in that ends empties the cache (lib/sessionEnd.ts, lib/signOut.ts).
    if (endsFirst) qc.clear();
    answer();
    await settle();
    if (!endsFirst) qc.clear();

    open(qc);
    await fillForm();
    expect(screen.queryByText(nameTaken)).not.toBeInTheDocument();
  });
});

/**
 * Clicks `target` in the very tick the refusal reaches the cache, so no redraw can come
 * between. Gives back what `look` saw at that moment.
 */
async function pressAsItLands<Seen>(
  qc: QueryClient,
  answer: () => void,
  look: () => Seen,
  press: () => void
) {
  let seen: { then: Seen } | undefined;
  const stop = qc.getMutationCache().subscribe(({ mutation }) => {
    if (seen || mutation?.state.status !== 'error') return;
    seen = { then: look() };
    press();
  });
  answer();
  await waitFor(() => expect(seen).toBeDefined());
  stop();
  await idle(qc);
  return seen?.then;
}

describe('a refusal that has arrived but is not yet drawn (Equoria-6ntwu)', () => {
  it('cannot be closed over: Cancel and Escape are still held at that moment', async () => {
    const { posts, answer } = hold(refused, hosted);
    const qc = newClient();
    const { onOpenChange } = open(qc);
    await fillForm();
    await pressAtOnce(hostButton());
    await waitFor(() => expect(posts()).toBe(1));
    await waitFor(() => expect(cancelButton()).toBeDisabled());

    const drawn = await pressAsItLands(
      qc,
      answer,
      () => screen.queryByText(nameTaken) !== null,
      () => {
        fireEvent.click(cancelButton());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      }
    );
    expect(drawn).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(await screen.findByText(nameTaken)).toBeInTheDocument();
  });
});
