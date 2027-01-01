/**
 * Feed on a feeding day that is still open to a mare in foal (Equoria-xrbw9,
 * docs/features/admin-time-back.md). A time-back can put her feed clock on a day
 * she was not fed on; the server says so (feedingDayOpen) and takes the feed.
 * The real horse read, feed and buttons; MSW only at the HTTP boundary.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useFeedHorse } from '@/hooks/api/useFeedHorse';
import { useHorse } from '@/hooks/api/useHorses';
import { gameDayIndex } from '@/lib/gameTime';
import { server } from '@/test/msw/server';
import HorseActionBar from '../HorseActionBar';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import StallActions from '../StallActions';

const fedToday = 'Fed today. Available again at midnight Eastern time.';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/** A mare in foal whose hunger is full and whose feed clock stands on today. */
const mare = () => ({
  id: 7,
  name: 'Comet',
  sex: 'Mare',
  age: 6,
  ageYears: 6,
  equippedFeedType: 'basic',
  lastFedDate: new Date().toISOString(),
  feedHealth: 'Excellent',
  inFoalSinceDate: new Date(Date.now() - 2 * 86_400_000).toISOString(),
});

type Buttons = typeof HorseActionBar | typeof StallActions;

function HorsePage({ Actions }: { Actions: Buttons }) {
  const { data } = useHorse(7);
  return data ? (
    <Actions
      horse={normalizeHorseDetail(data)}
      onAssignRider={() => {}}
      onListForSale={() => {}}
      refetch={() => {}}
    />
  ) : null;
}

async function feedButton(Actions: Buttons, answer: object) {
  const sent = { reads: 0, feeds: 0 };
  server.use(
    http.get('*/api/v1/horses/7', () => {
      sent.reads += 1;
      return ok({ ...mare(), ...answer });
    }),
    http.post('*/api/v1/horses/7/feed', () => {
      sent.feeds += 1;
      const { id, name, equippedFeedType, lastFedDate, feedHealth } = mare();
      return ok({
        horse: { id, name, equippedFeedType, lastFedDate, feedHealth },
        feed: { tier: 'basic', name: 'Basic Feed' },
        remainingUnits: 9,
        statBoost: null,
      });
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HorsePage Actions={Actions} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { button: await screen.findByTestId('action-feed'), sent };
}

describe.each([
  ['the Quick Actions bar', HorseActionBar],
  ['the stall', StallActions],
])('Feed in %s, with her feed clock on today (Equoria-xrbw9)', (_place, Actions) => {
  it('is on while her feeding day is open, and off once she is fed', async () => {
    const { button, sent } = await feedButton(Actions, { feedingDayOpen: true });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('title', 'Feed this horse');

    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('title', fedToday));
    expect(button).toBeDisabled();
    // The feed itself closed the day, not a second read of her.
    expect(sent).toEqual({ reads: 1, feeds: 1 });
  });

  it.each([{ feedingDayOpen: false }, {}])('stays off when the server says %j', async (answer) => {
    const { button } = await feedButton(Actions, answer);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', fedToday);
  });

  it('stays off with no feed equipped, open day or not', async () => {
    const { button } = await feedButton(Actions, { feedingDayOpen: true, equippedFeedType: null });
    expect(button).toBeDisabled();
  });
});

/** An answer that comes when the test says so. */
function later() {
  let come: () => void = () => {};
  const wait = new Promise<void>((done) => (come = done));
  // Long enough for it to pass through the API client, also when nobody waits for it.
  const release = () =>
    act(async () => {
      come();
      await new Promise((done) => setTimeout(done, 50));
    });
  return { wait, release };
}

const key = ['horses', 7];
// Noon UTC of the previous Eastern date. 24 hours back can still be today when the clocks change.
const yesterday = () => new Date((gameDayIndex(Date.now()) - 1 + 0.5) * 86_400_000).toISOString();
const gone = () =>
  HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });

/**
 * Her page, with a server that answers each read with what it held when the read came.
 * `holds` keeps the answer to a read back, by the number of the read.
 */
function openPage(before: object, holds: Record<number, Promise<void>>, feeding?: Promise<void>) {
  const state = { isFed: false, isSold: false, isDown: false, reads: 0 };
  server.use(
    http.get('*/api/v1/horses/7', async () => {
      const { isFed, isSold, isDown } = state;
      state.reads += 1;
      await holds[state.reads];
      if (isDown) return HttpResponse.json({ success: false }, { status: 500 });
      if (isSold) return gone();
      return ok({ ...mare(), ...(isFed ? { feedingDayOpen: false } : before) });
    }),
    http.post('*/api/v1/horses/7/feed', async () => {
      if (state.isFed) return HttpResponse.json({ success: false }, { status: 400 });
      state.isFed = true;
      await feeding;
      const { id, name, equippedFeedType, lastFedDate, feedHealth } = mare();
      return ok({
        horse: { id, name, equippedFeedType, lastFedDate, feedHealth },
        feed: { tier: 'basic', name: 'Basic Feed' },
        remainingUnits: 9,
        statBoost: null,
      });
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const open = () =>
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <HorsePage Actions={HorseActionBar} />
        </MemoryRouter>
      </QueryClientProvider>
    );
  const startRead = () =>
    act(async () => void client.refetchQueries({ queryKey: key, exact: true }));
  const isSent = (reads: number) => waitFor(() => expect(state.reads).toBe(reads));
  return { state, client, open, startRead, isSent };
}

/** A Feed button of a page that holds no copy of her. */
function Feeder() {
  const feed = useFeedHorse(7);
  return <button onClick={() => feed.mutate()}>Feed elsewhere</button>;
}
const pressElsewhere = (client: QueryClient) => {
  render(
    <QueryClientProvider client={client}>
      <Feeder />
    </QueryClientProvider>
  );
  return screen.findByText('Feed elsewhere');
};

const feedIsOff = () => {
  expect(screen.getByTestId('action-feed')).toBeDisabled();
  expect(screen.getByTestId('action-feed')).toHaveAttribute('title', fedToday);
};

describe('a read of her that began before the feed (Equoria-xrbw9)', () => {
  const mares = [
    ['her open feeding day', () => ({ feedingDayOpen: true })],
    ['her older feed clock', () => ({ lastFedDate: yesterday() })],
  ] as const;

  it.each(mares)('does not bring back %s when it answers late', async (_what, before) => {
    const older = later();
    const { open, startRead, isSent } = openPage(before(), { 2: older.wait });
    open();
    const button = await screen.findByTestId('action-feed');
    await startRead();
    await isSent(2);
    fireEvent.click(button);
    await waitFor(feedIsOff);

    await older.release();
    feedIsOff();
    // She was being read for a reason: she is read again, after the feed.
    await isSent(3);
  });

  it('does not either when the read after the feed fails', async () => {
    const [older, newer] = [later(), later()];
    const { state, open, startRead, isSent } = openPage(
      { feedingDayOpen: true },
      { 2: older.wait, 3: newer.wait }
    );
    open();
    const button = await screen.findByTestId('action-feed');
    await startRead();
    await isSent(2);
    state.isDown = true;
    fireEvent.click(button);
    await isSent(3);
    feedIsOff();
    await newer.release();
    await older.release();
    feedIsOff();
  });

  it('does not fill a page opened again before the feed was answered', async () => {
    const [older, feeding] = [later(), later()];
    const { client, open, isSent } = openPage(
      { feedingDayOpen: true },
      { 2: older.wait },
      feeding.wait
    );
    const first = open();
    await screen.findByTestId('action-feed');
    first.unmount();
    client.removeQueries({ queryKey: key });
    open();
    await isSent(2);
    expect(screen.queryByTestId('action-feed')).toBeNull();
    // The feed reaches the server after the reopened page has asked.
    fireEvent.click(await pressElsewhere(client));
    await feeding.release();

    await screen.findByTestId('action-feed');
    feedIsOff();
    await older.release();
    feedIsOff();
  });

  it('still says when she has changed owner', async () => {
    const [older, newer] = [later(), later()];
    const { state, client, open, startRead, isSent } = openPage(
      { feedingDayOpen: true },
      { 2: older.wait, 3: newer.wait }
    );
    open();
    const button = await screen.findByTestId('action-feed');
    state.isSold = true;
    await startRead();
    await isSent(2);
    fireEvent.click(button);
    await isSent(3);
    await older.release();
    expect(screen.queryByTestId('action-feed')).toBeNull();
    await newer.release();
    expect(screen.queryByTestId('action-feed')).toBeNull();
    expect(client.getQueryState(key)).toMatchObject({
      data: undefined,
      error: { statusCode: 404 },
    });
  });
});

it('a refused feed reads her again, so Feed says she was fed elsewhere (Equoria-xrbw9)', async () => {
  const { state, open } = openPage({ feedingDayOpen: true }, {});
  open();
  const button = await screen.findByTestId('action-feed');
  state.isFed = true;
  fireEvent.click(button);
  await waitFor(feedIsOff);
  expect(state.reads).toBe(2);
});
