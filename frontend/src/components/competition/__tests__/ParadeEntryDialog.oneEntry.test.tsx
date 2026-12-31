/**
 * ParadeEntryDialog — two presses that arrive before React redraws send one entry per show
 * (Equoria-4ixyu.6). Before this, the second request was refused and "already on this
 * Parade list" stood beside the success. The guard is released when the request settles,
 * and a window opened again still shows that show's entry running.
 *
 * Real component, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { holdFirstPost, pressAtOnce, settle } from '@/test/heldPost';
import { MockAuthProvider } from '@/test/utils';
import { competitionKeys } from '@/hooks/api/useCompetitions';
import ParadeEntryDialog from '../ParadeEntryDialog';

const alreadyEntered = 'That horse is already on this Parade list.';

const parade = (id: number) => ({
  id,
  name: `Parade ${id}`,
  showType: 'parade',
  discipline: 'Parade',
  entryFee: 250,
  closeDate: '2027-01-27T17:00:00.000Z',
  status: 'open',
  entryOpen: true,
  heldBy: 'game',
  decorationPlaces: 4,
});

const starlight = {
  horseId: 7,
  name: 'Starlight',
  alreadyEntered: false,
  eligible: true,
  code: null,
  reason: null,
  rider: { id: 70, name: 'Mara Quill' },
  groom: { id: 71, name: 'Tobin Reed' },
  decorations: [],
  glitterSprayOnRunNight: false,
};

/** The same horse once the server counts it in. */
const onTheList = {
  ...starlight,
  alreadyEntered: true,
  eligible: false,
  code: 'alreadyEntered',
  reason: 'Horse is already entered in this show',
};

const entered = () =>
  HttpResponse.json({
    success: true,
    data: { entryId: 1, horseId: 7, showId: 31, entryFee: 250 },
  });
const refused = () =>
  HttpResponse.json(
    { success: false, code: 'alreadyEntered', message: 'RAW-SERVER-TEXT' },
    { status: 409 }
  );

function hold(first: () => Response, later: () => Response) {
  const held = holdFirstPost('*/api/v1/competition/enter', first, later);
  let reads = Promise.resolve();
  let horse: typeof starlight | typeof onTheList = starlight;
  let readsFail = false;
  /** Holds every read of the window's horses and decorations made from now on, until the returned call. */
  const holdReads = () => {
    let release: () => void = () => {};
    reads = new Promise<void>((resolve) => {
      release = resolve;
    });
    return () => release();
  };
  server.use(
    http.get('*/api/v1/competition/show/:showId/entry-options', async ({ params }) => {
      // Judged when the read is asked for, however late its answer comes.
      const horses = [Number(params.showId) === 31 ? horse : starlight];
      await reads;
      if (readsFail) return HttpResponse.json({}, { status: 500 });
      return HttpResponse.json({
        success: true,
        data: { show: parade(Number(params.showId)), horses },
      });
    }),
    http.get('*/api/v1/inventory', async () => {
      await reads;
      return HttpResponse.json({ success: true, data: { items: [], total: 0 } });
    }),
    held.handler
  );
  /** From now on the server counts the horse in; its reads may fail. */
  const countIn = ({ fail = false } = {}) => {
    horse = onTheList;
    readsFail = fail;
  };
  return { ...held, holdReads, countIn };
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const tree = (qc: QueryClient, showId = 31) => (
  <QueryClientProvider client={qc}>
    <MockAuthProvider>
      <ParadeEntryDialog showId={showId} onClose={() => {}} />
    </MockAuthProvider>
  </QueryClientProvider>
);

const enterButton = () => screen.findByTestId('parade-enter');
const idle = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));

/** Opens the window and presses Enter once, leaving the request held. */
async function sendHeld(qc: QueryClient, posts: () => number) {
  const view = render(tree(qc));
  const button = await enterButton();
  await waitFor(() => expect(button).toBeEnabled());
  await pressAtOnce(button);
  await waitFor(() => expect(posts()).toBe(1));
  return view;
}

describe('ParadeEntryDialog sends one entry at a time per Parade (Equoria-4ixyu.6)', () => {
  it('two presses in one tick send one request and show no refusal', async () => {
    const { posts, answer } = hold(entered, refused);
    const qc = newClient();
    render(tree(qc));
    const button = await enterButton();
    await waitFor(() => expect(button).toBeEnabled());

    await pressAtOnce(button, 2);
    await settle();
    answer();
    await idle(qc);

    expect(await screen.findByTestId('parade-entered')).toHaveTextContent('Starlight');
    expect.soft(posts()).toBe(1);
    expect(screen.queryByText(alreadyEntered)).not.toBeInTheDocument();
  });

  it.each([
    ['success', entered],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another can be sent after %s', async (ending, first) => {
    const { posts, answer } = hold(first, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    answer();
    await idle(qc);

    // A refused or lost entry leaves Enter in the open window, and it sends again, so nothing
    // in that window is left holding the guard. An entry made leaves no button to press.
    if (ending !== 'success') {
      const same = await enterButton();
      await waitFor(() => expect(same).toBeEnabled());
      await pressAtOnce(same);
      await waitFor(() => expect(posts()).toBe(2));
      await idle(qc);
    }
    view.unmount();

    render(tree(qc));
    const button = await enterButton();
    await waitFor(() => expect(button).toBeEnabled());
    await pressAtOnce(button);
    await waitFor(() => expect(posts()).toBe(ending === 'success' ? 2 : 3));
  });

  it('a window opened again shows it running; another Parade still sends', async () => {
    const { posts, bodies, answer } = hold(refused, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    const again = render(tree(qc));
    const button = await enterButton();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Not now' })).toBeDisabled();
    await pressAtOnce(button);
    await settle();
    expect(posts()).toBe(1);
    again.unmount();

    const other = render(tree(qc, 32));
    const otherButton = await enterButton();
    await waitFor(() => expect(otherButton).toBeEnabled());
    await pressAtOnce(otherButton);
    await waitFor(() => expect(posts()).toBe(2));
    expect(bodies[1]).toMatchObject({ showId: 32 });
    other.unmount();

    render(tree(qc));
    const last = await enterButton();
    expect(last).toBeDisabled();
    answer();
    await idle(qc);
    await waitFor(() => expect(last).toBeEnabled());
  });

  it('an answer before the returned window listens leaves no button waiting', async () => {
    const { posts, answer, holdReads } = hold(entered, refused);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    // The horses are being read again as the window is shown, a slow connection. Showing it
    // then redraws nothing by itself; a redraw counts again and would hide the fault.
    const release = holdReads();
    void qc.refetchQueries({ queryKey: competitionKeys.entryOptions(31) });

    await openBeforeListening(tree(qc), async () => {
      answer();
      await idle(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(screen.getByTestId('parade-enter')).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Not now' })).toBeEnabled();
    // The horse just entered is not offered again before the server has judged it anew.
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
    expect(screen.getByTestId('parade-horse-7')).toHaveTextContent('Already entered');
    release();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    await waitFor(() => expect(screen.getByTestId('parade-enter')).toBeEnabled());
  });

  it('a refusal before the returned window listens leaves no button waiting', async () => {
    const { posts, answer, holdReads } = hold(refused, entered);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    // Everything the window shows is already being read again, so showing it redraws nothing.
    const release = holdReads();
    void qc.refetchQueries({ type: 'all' });
    await openBeforeListening(tree(qc), async () => {
      answer();
      await idle(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(screen.getByTestId('parade-enter')).toBeEnabled();
    release();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
  });

  it.each([
    ['answers', false],
    ['fails', true],
  ])('a reopened window keeps Enter off until its new read %s', async (_how, fail) => {
    const { posts, answer, holdReads, countIn } = hold(entered, refused);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();

    // The reopened window's own read was judged before the entry, and is slow to answer.
    const releaseOld = holdReads();
    const again = render(tree(qc));
    await enterButton();
    await waitFor(() => expect(qc.isFetching()).toBeGreaterThan(0));
    await settle();
    countIn({ fail });
    const releaseNew = holdReads();
    answer();
    await idle(qc);

    const notOffered = async () => {
      await waitFor(() =>
        expect(screen.getByTestId('parade-horse-7')).toHaveTextContent('Already entered')
      );
      expect(screen.getByTestId('parade-enter')).toBeDisabled();
    };
    await notOffered();
    releaseOld();
    await settle();
    await notOffered();
    await pressAtOnce(screen.getByTestId('parade-enter'));
    releaseNew();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    await notOffered();
    expect(posts()).toBe(1);
    again.unmount();

    // Another Parade still takes the same horse.
    if (fail) return;
    render(tree(qc, 32));
    const other = await enterButton();
    await waitFor(() => expect(other).toBeEnabled());
  });

  it('a read asked for before the entry, answering after it, does not offer the horse', async () => {
    const { posts, answer, holdReads, countIn } = hold(entered, refused);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    // The window is left while its horses are being read again.
    const releaseOld = holdReads();
    void qc.refetchQueries({ queryKey: competitionKeys.entryOptions(31) });
    await settle();
    view.unmount();
    countIn();
    const releaseNew = holdReads();
    answer();
    await idle(qc);

    render(tree(qc));
    await enterButton();
    releaseOld();
    await settle();
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
    expect(screen.getByTestId('parade-horse-7')).toHaveTextContent('Already entered');
    releaseNew();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });

  it('an entry made while no window was open is not offered again before a new read', async () => {
    const { posts, answer, holdReads, countIn } = hold(entered, refused);
    const qc = newClient();
    const view = await sendHeld(qc, posts);
    view.unmount();
    countIn();
    answer();
    await idle(qc);

    const release = holdReads();
    render(tree(qc));
    expect(await enterButton()).toBeDisabled();
    expect(screen.getByTestId('parade-horse-7')).toHaveTextContent('Already entered');
    release();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(await enterButton()).toBeDisabled();
  });
});
