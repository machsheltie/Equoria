/**
 * The limits of getting the live connection back (Equoria-i949y): how long it
 * waits between tries, what it does in a hidden tab, how often it catches up and
 * what is left after it is stopped. Only EventSource and the check are scripted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from '@/test/fakeEventSource';
import { connectEventStream } from '../eventStreamConnection';

const second = 1000;
const minute = 60 * second;
const me = 'player-a';

let check: ReturnType<typeof vi.fn<() => Promise<{ playerId?: string }>>>;
let catchUp: ReturnType<typeof vi.fn<() => void>>;
let onOtherPlayer: ReturnType<typeof vi.fn<() => void>>;
let visibility: DocumentVisibilityState;
let stop: () => void;

function connect({ random = (): number => 0, playerId = me } = {}) {
  stop = connectEventStream({
    url: '/stream',
    playerId,
    attach: () => {},
    check,
    isOver: (error) => (error as { over?: boolean }).over === true,
    catchUp,
    onOtherPlayer,
    random,
  });
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Nothing happens until `ms`, and the check goes out at it. */
async function expectCheckAfter(ms: number) {
  const before = check.mock.calls.length;
  await pass(ms - 1);
  expect(check).toHaveBeenCalledTimes(before);
  await pass(1);
  expect(check).toHaveBeenCalledTimes(before + 1);
}

function show(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.reset();
  vi.stubGlobal('EventSource', FakeEventSource);
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  check = vi.fn<() => Promise<{ playerId?: string }>>().mockResolvedValue({ playerId: me });
  catchUp = vi.fn<() => void>();
  onOtherPlayer = vi.fn<() => void>();
  stop = () => {};
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('how long it waits', () => {
  it.each([
    ['shortest', 0, [1, 5, 15, 60, 300, 300]],
    ['longest', 1, [5, 7.5, 22.5, 90, 450, 450]],
  ])('the %s waits after failed tries', async (_name, random, waits) => {
    check.mockRejectedValue({ statusCode: 503 });
    connect({ random: () => random });
    FakeEventSource.last.refuse();
    for (const wait of waits) await expectCheckAfter(wait * second);
    expect(FakeEventSource.all).toHaveLength(1);
  });

  it('a stream refused straight after a good check lengthens the wait too', async () => {
    connect();
    for (const wait of [1, 5, 15, 60, 300, 300]) {
      FakeEventSource.last.refuse();
      await expectCheckAfter(wait * second);
    }
    expect(FakeEventSource.all).toHaveLength(7);
  });

  it('starts over only after a connection that had been open for 60 seconds', async () => {
    connect();
    FakeEventSource.last.refuse();
    await expectCheckAfter(1 * second);

    FakeEventSource.last.openFor(me);
    await pass(minute - 1);
    FakeEventSource.last.refuse();
    await expectCheckAfter(5 * second);

    // The browser retries a dropped connection first, and only then is refused.
    FakeEventSource.last.openFor(me);
    await pass(minute);
    FakeEventSource.last.drop();
    await pass(3 * second);
    FakeEventSource.last.refuse();
    await expectCheckAfter(1 * second);
  });

  it.each([
    ['as long as a 429 asks', 120, 120],
    ['its own time when that is longer', 2, 5],
    ['its own time when the answer names no number', Number.NaN, 5],
    ['at most an hour', 10_000_000, 3600],
  ])('waits %s', async (_name, retryAfter, wait) => {
    check.mockRejectedValueOnce({ statusCode: 429, retryAfter });
    connect();
    FakeEventSource.last.refuse();
    await expectCheckAfter(1 * second);
    await expectCheckAfter(wait * second);
  });
});

describe('a hidden tab', () => {
  it('asks nothing while hidden and once when shown', async () => {
    connect();
    show('hidden');
    FakeEventSource.last.refuse();
    await pass(60 * minute);
    expect(check).not.toHaveBeenCalled();

    show('visible');
    show('hidden');
    show('visible');
    await pass(0);
    expect(check).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.all).toHaveLength(2);
  });

  it('does not hurry when shown while a wait is running', async () => {
    connect();
    FakeEventSource.last.refuse();
    show('hidden');
    show('visible');
    await expectCheckAfter(1 * second);
  });
});

describe('catching up', () => {
  it('ten drops in a minute: once at once, and once when the minute ends', async () => {
    connect();
    FakeEventSource.last.openFor(me);
    expect(catchUp).not.toHaveBeenCalled();
    for (let drop = 0; drop < 10; drop += 1) {
      FakeEventSource.last.drop();
      FakeEventSource.last.openFor(me);
      await pass(3 * second);
    }
    expect(catchUp).toHaveBeenCalledTimes(1);
    await pass(30 * second - 1);
    expect(catchUp).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(catchUp).toHaveBeenCalledTimes(2);
    await pass(10 * minute);
    expect(catchUp).toHaveBeenCalledTimes(2);
  });
});

describe('whose stream it is', () => {
  it.each(['not json', 'null', '{}', '{"playerId":7}'])(
    'an unreadable answer (%s) is never another player',
    async (data) => {
      connect();
      FakeEventSource.last.drop();
      FakeEventSource.last.open(data);
      expect(onOtherPlayer).not.toHaveBeenCalled();
      expect(catchUp).toHaveBeenCalledTimes(1);
    }
  );

  it('compares nothing when the page has no player', async () => {
    stop = connectEventStream({
      url: '/stream',
      attach: () => {},
      check,
      isOver: () => false,
      catchUp,
      onOtherPlayer,
    });
    FakeEventSource.last.openFor('player-b');
    expect(onOtherPlayer).not.toHaveBeenCalled();
    expect(FakeEventSource.live).toHaveLength(1);
  });
});

describe('after it is stopped', () => {
  it('a check still out opens nothing', async () => {
    let answer: (value: { playerId?: string }) => void = () => {};
    check.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    connect();
    FakeEventSource.last.refuse();
    await pass(1 * second);
    stop();
    answer({ playerId: 'player-b' });
    await pass(60 * minute);
    expect(FakeEventSource.all).toHaveLength(1);
    expect(onOtherPlayer).not.toHaveBeenCalled();
  });

  it('a check still out that then fails asks no more', async () => {
    let fail: (error: unknown) => void = () => {};
    check.mockImplementation(() => new Promise((_resolve, reject) => (fail = reject)));
    connect();
    FakeEventSource.last.refuse();
    await pass(1 * second);
    stop();
    fail({ statusCode: 503 });
    await pass(60 * minute);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('both timers and the visibility listener are gone', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    connect();
    const source = FakeEventSource.last;
    for (let drop = 0; drop < 2; drop += 1) {
      source.drop();
      source.openFor(me);
    }
    source.refuse();
    expect(vi.getTimerCount()).toBe(2);

    stop();
    expect(vi.getTimerCount()).toBe(0);
    const [type, listener] = added.mock.calls.find(([name]) => name === 'visibilitychange')!;
    expect(removed).toHaveBeenCalledWith(type, listener);
    show('visible');
    await pass(60 * minute);
    expect(check).not.toHaveBeenCalled();
    expect(catchUp).toHaveBeenCalledTimes(1);
  });

  it('the sign-in being over stops it for good', async () => {
    check.mockRejectedValue({ over: true });
    connect();
    FakeEventSource.last.refuse();
    await pass(1 * second);
    show('hidden');
    show('visible');
    await pass(60 * minute);
    expect(check).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
