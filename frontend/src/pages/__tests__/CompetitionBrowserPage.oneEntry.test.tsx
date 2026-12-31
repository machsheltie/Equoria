/**
 * The ridden entry window — two presses that arrive before React redraws send one entry per
 * show (Equoria-4ixyu.6). The guard is released when the request settles, and a page left
 * and opened again still shows that show's entry running, while another show stays ready.
 *
 * Real page and hooks; only the network is stubbed.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { holdFirstPost, pressAtOnce, settle } from '@/test/heldPost';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();
const silverbrook = 'Silverbrook Dressage Cup';
const ashford = 'Ashford Dressage Cup';

const show = (id: number, name: string) => ({
  id,
  name,
  discipline: 'Dressage',
  showType: 'ridden',
  runDate: closes,
  closeDate: closes,
  prizePool: 100,
  entryFee: 0,
  status: 'open',
});

const alreadyIn = 'Horse is already entered in this show';

const entered = () =>
  HttpResponse.json({ success: true, data: { entryId: 9, horseId: 1, showId: 1, entryFee: 0 } });
const refused = () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 400 });

function hold(first: () => Response, later: () => Response) {
  const held = holdFirstPost(`${base}/api/v1/competition/enter`, first, later);
  let reads = Promise.resolve();
  let countedIn = false;
  let readsFail = false;
  server.use(
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({ success: true, data: [show(1, silverbrook), show(2, ashford)] })
    ),
    http.get(`${base}/api/v1/competition/show/:showId/entry-options`, async ({ params }) => {
      const eligible = !(countedIn && params.showId === '1');
      const reason = eligible ? null : alreadyIn;
      await reads;
      if (readsFail) return HttpResponse.json({}, { status: 500 });
      return HttpResponse.json({
        success: true,
        data: {
          show: { id: Number(params.showId) },
          horses: [{ horseId: 1, offered: true, eligible, reason }],
        },
      });
    }),
    held.handler
  );
  /** From now on the server counts the horse into Silverbrook; reads are held until the call. */
  const countIn = ({ fail = false } = {}) => {
    let release: () => void = () => {};
    countedIn = true;
    readsFail = fail;
    reads = new Promise<void>((resolve) => {
      release = resolve;
    });
    return () => release();
  };
  return { ...held, countIn };
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const tree = (qc: QueryClient) => (
  <QueryClientProvider client={qc}>
    <MockAuthProvider>
      <MemoryRouter initialEntries={['/competitions']}>
        <CompetitionBrowserPage />
      </MemoryRouter>
    </MockAuthProvider>
  </QueryClientProvider>
);

async function openWindow(name: string) {
  const panel = await screen.findByTestId('ridden-tab-panel');
  const card = await within(panel).findByText(name);
  await act(async () => {
    fireEvent.click(card);
  });
  await screen.findByTestId('competition-detail-modal');
}

const enterButton = () => screen.getByTestId('enter-competition-button');
const ready = () => waitFor(() => expect(enterButton()).toBeEnabled());
const idle = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));
const windowGone = () =>
  waitFor(() => expect(screen.queryByTestId('competition-detail-modal')).not.toBeInTheDocument());

/** Opens Silverbrook's window and presses Enter once, leaving the request held. */
async function sendHeld(qc: QueryClient, posts: () => number) {
  const view = render(tree(qc));
  await openWindow(silverbrook);
  await ready();
  await pressAtOnce(enterButton());
  await waitFor(() => expect(posts()).toBe(1));
  return view;
}

describe('the ridden entry window sends one entry at a time per show (Equoria-4ixyu.6)', () => {
  it('two presses in one tick send one request, and the window closes', async () => {
    const { posts, answer } = hold(entered, refused);
    const qc = newClient();
    render(tree(qc));
    await openWindow(silverbrook);
    await ready();

    await pressAtOnce(enterButton(), 2);
    await settle();
    answer();
    await idle(qc);

    expect.soft(posts()).toBe(1);
    await windowGone();
  });

  it.each([
    ['success', entered],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another can be sent after %s', async (ending, first) => {
    const { posts, answer } = hold(first, entered);
    const qc = newClient();
    await sendHeld(qc, posts);
    answer();
    await idle(qc);
    if (ending === 'success') {
      await windowGone();
      await openWindow(silverbrook);
    }
    await ready();

    await pressAtOnce(enterButton());
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a page left and opened again shows that show running; another show still sends', async () => {
    const { posts, bodies, answer } = hold(refused, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    const again = render(tree(qc));
    await openWindow(silverbrook);
    await waitFor(() =>
      expect(screen.getByTestId('competition-entry-horse-select')).toBeDisabled()
    );
    expect(enterButton()).toBeDisabled();
    expect(enterButton()).toHaveAttribute('aria-busy', 'true');
    await pressAtOnce(enterButton());
    await settle();
    expect(posts()).toBe(1);
    again.unmount();

    const other = render(tree(qc));
    await openWindow(ashford);
    await ready();
    await pressAtOnce(enterButton());
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ showId: 2 });
    other.unmount();

    render(tree(qc));
    await openWindow(silverbrook);
    expect(enterButton()).toBeDisabled();
    answer();
    await idle(qc);
    await ready();
  });

  it('a returned page shows it running from the first draw of the window', async () => {
    const { posts, answer } = hold(refused, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    render(tree(qc));
    const panel = await screen.findByTestId('ridden-tab-panel');
    const card = await within(panel).findByText(silverbrook);
    act(() => {
      fireEvent.click(card);
    });
    // Asked at once: the click's redraw brings a later recount that would hide the fault.
    expect(enterButton()).toHaveAttribute('aria-busy', 'true');
    answer();
    await idle(qc);
  });

  it.each([
    ['answers', false],
    ['fails', true],
  ])('a returned page keeps Enter off until its new read %s', async (_how, fail) => {
    const { posts, answer, countIn } = hold(entered, refused);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    render(tree(qc));
    await screen.findByTestId('ridden-tab-panel');
    // The entry succeeds while no window of that show is open to read its horses.
    const release = countIn({ fail });
    answer();
    await idle(qc);
    await openWindow(silverbrook);
    const notOffered = () => {
      expect(enterButton()).toBeDisabled();
      expect(screen.getByTestId('competition-entry-horse-select')).toHaveTextContent(alreadyIn);
    };
    await waitFor(() => expect(enterButton()).not.toHaveAttribute('aria-busy', 'true'));
    notOffered();
    await pressAtOnce(enterButton());
    release();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    notOffered();
    expect(posts()).toBe(1);
  });

  it('another show still takes a horse just entered', async () => {
    const { posts, bodies, answer } = hold(entered, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();
    answer();
    await idle(qc);

    render(tree(qc));
    await openWindow(ashford);
    await ready();
    await pressAtOnce(enterButton());
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ showId: 2 });
  });

  it('an answer before the returned page listens leaves nothing busy', async () => {
    const { posts, answer } = hold(refused, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    await openBeforeListening(tree(qc), async () => {
      answer();
      await idle(qc);
    });
    await openWindow(silverbrook);
    await ready();
    expect(screen.getByTestId('competition-entry-horse-select')).toBeEnabled();
  });
});
