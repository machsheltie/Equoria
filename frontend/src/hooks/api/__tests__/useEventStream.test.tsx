/**
 * useEventStream Hook Tests (ADR-011 / Equoria-rgyv)
 *
 * Unit test of the SSE client hook's lifecycle. A mocked EventSource is
 * used here — acceptable for a UNIT test of the hook (real SSE end-to-end
 * behavior is covered by the backend real-DB integration test
 * backend/__tests__/eventStream.integration.test.mjs).
 *
 * Asserts: opens with withCredentials at the correct URL; invalidates the
 * notification query keys on a server event; registers a listener for every
 * backend-emitted event name and dispatches on it (Equoria-9fu3w); cleans up
 * (closes the source) on unmount.
 */

import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { useEventStream, sseEventNames } from '../useEventStream';

interface MockSource {
  url: string;
  withCredentials: boolean;
  listeners: Record<string, Array<() => void>>;
  onmessage: (() => void) | null;
  onerror: (() => void) | null;
  closed: boolean;
  addEventListener: (t: string, cb: () => void) => void;
  removeEventListener: (t: string, cb: () => void) => void;
  close: () => void;
  emit: (t: string) => void;
}

let lastSource: MockSource | null = null;

class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  url: string;
  withCredentials: boolean;
  listeners: Record<string, Array<() => void>> = {};
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(url: string, init?: { withCredentials?: boolean }) {
    this.url = url;
    this.withCredentials = init?.withCredentials ?? false;
    lastSource = this as unknown as MockSource;
  }
  addEventListener(type: string, cb: () => void) {
    (this.listeners[type] ??= []).push(cb);
  }
  removeEventListener(type: string, cb: () => void) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== cb);
  }
  close() {
    this.closed = true;
  }
  emit(type: string) {
    // Mirror the SSE spec: a named frame dispatches ONLY to the
    // addEventListener('<type>') handlers; the generic onmessage handler
    // fires only for the default/unnamed 'message' event.
    (this.listeners[type] ?? []).forEach((f) => f());
    if (type === 'message' && this.onmessage) this.onmessage();
  }
}

function createWrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
}

describe('useEventStream', () => {
  beforeEach(() => {
    lastSource = null;
    vi.stubGlobal('EventSource', FakeEventSource as unknown as typeof EventSource);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens an authenticated EventSource at the stream URL with credentials', () => {
    const qc = new QueryClient();
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    expect(lastSource).not.toBeNull();
    expect(lastSource!.url).toContain('/api/v1/events/stream');
    expect(lastSource!.withCredentials).toBe(true);
  });

  it('invalidates the notification query keys when a server event arrives', () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    lastSource!.emit('statGain');

    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['messages', 'unread-count'] });
  });

  // Equoria-9fu3w: the hook must listen for the EXACT named event types the
  // backend SSE producer emits. Before the fix, the competition + marketplace
  // events were registered under the wrong name ('competitionResult') or not
  // at all, so they were silently dropped on the SSE fast-path and only
  // arrived via the 5s poll. This is the sseEventNames contract with the
  // backend createNotification(...) type strings.
  it.each([
    'statGain',
    'foalBorn',
    'competitionPlacement',
    'competitionStatGain',
    'horsePurchased',
    'horseSold',
    'clubLeadershipTransferred',
  ])('registers a listener for backend event "%s" and invalidates on it', (eventName) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    // The hook must have registered a handler for this exact named event.
    expect(lastSource!.listeners[eventName]?.length).toBeGreaterThan(0);

    spy.mockClear();
    // Simulate the backend producer emitting `event: <eventName>`. Per the
    // SSE spec this fires ONLY the addEventListener('<eventName>') handlers,
    // NOT onmessage — so a missing/misnamed listener means a dropped event.
    lastSource!.emit(eventName);

    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['messages', 'unread-count'] });
  });

  // Equoria-lewrv: the DM live-receipt producer emits `event: message`. Per
  // the SSE spec a frame with `event: message` dispatches to the EventSource
  // onmessage catch-all (NOT a named addEventListener), so the hook's
  // `source.onmessage = invalidate` is what carries the live unread-count
  // refresh. Assert that an incoming 'message' frame invalidates the
  // messages unread-count query.
  it("invalidates the messages unread-count when a 'message' (DM) frame arrives", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    // FakeEventSource.emit('message') fires the onmessage catch-all, mirroring
    // a real `event: message` frame from messageController.sendMessage.
    lastSource!.emit('message');

    expect(spy).toHaveBeenCalledWith({ queryKey: ['messages', 'unread-count'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
  });

  // Equoria-9qsmo: a new private message must reach an OPEN inbox, not only
  // the unread badge. The DM frame (`event: message`) is the only path that
  // carries it, so the same catch-all must refresh the inbox list query.
  it("invalidates the open inbox list when a 'message' (DM) frame arrives", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    lastSource!.emit('message');

    expect(spy).toHaveBeenCalledWith({ queryKey: ['messages', 'inbox'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['messages', 'unread-count'] });
  });

  it('exports sseEventNames matching exactly the backend producer event types', () => {
    // Lockstep contract with the backend createNotification(...) type strings.
    expect([...sseEventNames]).toEqual([
      'statGain',
      'foalBorn',
      'competitionPlacement',
      'competitionStatGain',
      'horsePurchased',
      'horseSold',
      'forumReply',
      'clubLeadershipTransferred',
      // Equoria-m9lz1: groomRetirementService.processRetirement emits this in
      // the same transaction as the retirement it announces.
      'groomRetired',
      // Equoria-ewzgt: groomRetirementService.sendAdvanceRetirementNoticeIfDue.
      'groomRetiring',
      // Equoria-or2ua: riderRetirementService.noticeRidersRetiringNextWeek.
      'riderRetiring',
      // Equoria-ypb7d.3: groomFeeArrearsService emits these in the same
      // transaction as the grace entry / release they announce.
      'groomFeeUnpaid',
      'groomReleased',
      // Equoria-gafyt: riderSalaryService / riderUnpaidService, same moments for riders.
      'riderFeeUnpaid',
      'riderReleased',
      // Equoria-eg6wa.1: clubElectionDecision emits these when a President vote is decided.
      'clubVoteWon',
      'clubPresidencyEnded',
      // Equoria-oxpp5: clubVoteWithdrawal emits this when a candidate leaves mid-vote.
      'clubVoteReopened',
      // Equoria-8o83w.2: shelfPurchase tells the seller that a piece sold from a shop's shelf.
      'shopGoodSold',
      // Equoria-4m2ca.7: themeShowPrize tells the winner of a theme show about the piece.
      'themeShowPrize',
      // Equoria-hoawb.2: membershipTokens tells a Premium member that their monthly tokens came.
      'premiumTokens',
      // Equoria-korit.1: friendships tells a player of a request, and of a yes to theirs.
      'friendRequest',
      'friendAccepted',
      // Equoria-4m2ca.2: themeReminder tells the Head Admin that next month has no published theme.
      'themeReminder',
      // Equoria-bh5ex: prestigeRankNotices tells the owner of a horse's new Prestige rank.
      'prestigeRankReached',
    ]);
  });

  // Equoria-eg6wa.1: who leads the club changed, so an open club page must ask again.
  it.each(['clubLeadershipTransferred', 'clubVoteWon', 'clubPresidencyEnded'])(
    'refreshes the club reads and the notices when "%s" arrives',
    (eventName) => {
      const qc = new QueryClient();
      const spy = vi.spyOn(qc, 'invalidateQueries');
      renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

      spy.mockClear();
      lastSource!.emit(eventName);

      expect(spy).toHaveBeenCalledWith({ queryKey: ['clubs'] });
      expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
    }
  );

  // Equoria-oxpp5: the candidate list and its counts are read under ['elections'].
  it('refreshes the candidates and their votes when "clubVoteReopened" arrives', () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    lastSource!.emit('clubVoteReopened');

    expect(spy).toHaveBeenCalledWith({ queryKey: ['elections'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['clubs'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
  });

  it('refreshes the club reads when a broken connection comes back', () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    lastSource!.onerror!();
    expect(spy).not.toHaveBeenCalled();
    lastSource!.emit('streamReady');

    expect(spy).toHaveBeenCalledWith({ queryKey: ['clubs'] });
  });

  // Equoria-8o83w.3: a sold piece leaves the shelf and its price reaches the player's EQ.
  it.each([
    ['the sale notice arrives', () => lastSource!.emit('shopGoodSold')],
    [
      'a broken connection comes back',
      () => {
        lastSource!.onerror!();
        lastSource!.emit('streamReady');
      },
    ],
  ])('refreshes the shop shelves and the EQ when %s', (_when, happen) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    happen();

    expect(spy).toHaveBeenCalledWith({ queryKey: ['shop-shelves'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['profile'] });
  });

  // Equoria-4m2ca.7: the piece a theme show's winner gets is already in the inventory.
  it.each([
    ['the prize notice arrives', () => lastSource!.emit('themeShowPrize')],
    [
      'a broken connection comes back',
      () => {
        lastSource!.onerror!();
        lastSource!.emit('streamReady');
      },
    ],
  ])('refreshes the inventory and the notices when %s', (_when, happen) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    happen();

    expect(spy).toHaveBeenCalledWith({ queryKey: ['inventory'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
  });

  // Equoria-korit.2: an open friends list shows the request, or the new friend, at once.
  it.each([
    ['a request arrives', () => lastSource!.emit('friendRequest')],
    ['a yes arrives', () => lastSource!.emit('friendAccepted')],
    [
      'a broken connection comes back',
      () => {
        lastSource!.onerror!();
        lastSource!.emit('streamReady');
      },
    ],
  ])('refreshes the friends and the notices when %s', (_when, happen) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    happen();

    expect(spy).toHaveBeenCalledWith({ queryKey: ['friends'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['game-notifications'] });
  });

  it('leaves the club reads alone on an event that is not about a club', () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    spy.mockClear();
    lastSource!.emit('statGain');

    expect(spy).not.toHaveBeenCalledWith({ queryKey: ['clubs'] });
  });

  it('does NOT register the dead "competitionResult" listener (no backend producer)', () => {
    const qc = new QueryClient();
    renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    // 'competitionResult' matched no backend producer — registering it was
    // dead code. The real competition events are competitionPlacement /
    // competitionStatGain.
    expect(lastSource!.listeners['competitionResult']).toBeUndefined();
  });

  it('closes the EventSource on unmount (no leak)', () => {
    const qc = new QueryClient();
    const { unmount } = renderHook(() => useEventStream(), { wrapper: createWrapper(qc) });

    expect(lastSource!.closed).toBe(false);
    unmount();
    expect(lastSource!.closed).toBe(true);
  });

  it('degrades gracefully when EventSource is unavailable', () => {
    vi.stubGlobal('EventSource', undefined);
    const qc = new QueryClient();
    // Must not throw when the platform has no EventSource — polling remains.
    expect(() => renderHook(() => useEventStream(), { wrapper: createWrapper(qc) })).not.toThrow();
  });
});
