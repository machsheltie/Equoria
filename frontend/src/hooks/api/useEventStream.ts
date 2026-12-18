/**
 * useEventStream — real-time Server-Sent Events client (ADR-011 / Equoria-rgyv).
 *
 * Opens an authenticated EventSource to GET /api/v1/events/stream and, on
 * every server event, invalidates the React Query keys that back the
 * notification / activity surface (FR-CN6/8/9). The rendered data still
 * comes from the authoritative `useGameNotifications` REST read — SSE only
 * collapses latency from "up to the 5s poll" to "immediate". The existing
 * polling is left untouched, so if SSE never connects (proxy strips it,
 * EventSource unsupported) the feature degrades gracefully to polling with
 * no code-path change.
 *
 * Auth: EventSource cannot set headers, so we rely on the httpOnly
 * `accessToken` cookie (sent automatically with `withCredentials`). This is
 * the same cookie every authenticated request uses — no token in the URL,
 * no bypass. The relative URL works on Railway's single-origin deploy.
 */

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

// Mirror api-client's base-URL convention: empty for same-origin deploy
// (Railway), an absolute origin only for split frontend/backend.
const apiBaseUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

const streamUrl = `${apiBaseUrl}/api/v1/events/stream`;

/**
 * The EXACT event-name strings the backend SSE producer emits on the named
 * frame `event: ${event.type}` (eventStreamController.mjs:68). The type is
 * the notification `type` each producer passes to createNotification(...):
 *
 *   - statGain               (horseFeedController — feed stat boost)
 *   - foalBorn               (foalingService — foal birth)
 *   - competitionPlacement   (competitionController; pending re-anchor onto executeClosedShows per Equoria-dfet1)
 *   - competitionStatGain   (competitionController; pending re-anchor onto executeClosedShows per Equoria-dfet1)
 *   - horsePurchased         (marketplaceController — buyer side)
 *   - horseSold              (marketplaceController — seller side)
 *   - forumReply             (forumController — reply to a thread the user authored, Equoria-pwwuz/il1e4)
 *   - clubLeadershipTransferred (clubController — you were promoted to club president, Equoria-pwwuz)
 *   - groomRetired           (groomRetirementService — a groom reached their hidden retirement age, Equoria-m9lz1)
 *   - groomRetiring          (groomRetirementService — a groom retires within a week, Equoria-ewzgt)
 *   - riderRetiring          (riderRetirementService — a rider retires within a week, Equoria-or2ua)
 *
 * Per the SSE spec, a frame with `event: <name>` dispatches ONLY to
 * addEventListener('<name>') handlers and does NOT fire the generic
 * `message`/onmessage handler. So every emitted type MUST be registered
 * here or it is silently dropped on the SSE fast-path (only arriving via
 * the 5s polling fallback). This list is the single source of truth and
 * must stay in lockstep with the backend producers above.
 */
export const sseEventNames = [
  'statGain',
  'foalBorn',
  'competitionPlacement',
  'competitionStatGain',
  'horsePurchased',
  'horseSold',
  'forumReply',
  'clubLeadershipTransferred',
  'groomRetired',
  // Equoria-ewzgt: the one-week notice before a groom retires.
  'groomRetiring',
  // Equoria-or2ua: the one-week notice before a rider retires.
  'riderRetiring',
  // Equoria-ypb7d.3: the two moments the weekly groom fee creates. Named events
  // are dropped by EventSource unless a listener is registered for the exact
  // name, so a producer without an entry here reaches the player only on the 5s
  // poll — which for "your groom has left" is too slow to be a warning.
  'groomFeeUnpaid',
  'groomReleased',
  // Equoria-gafyt (owner q111): the same two moments for a rider's weekly pay.
  'riderFeeUnpaid',
  'riderReleased',
] as const;

/**
 * Equoria-bvddn.34: the subset of sseEventNames that change the player's
 * balance server-side, so the nav/wallet UI (reads ['profile'] —
 * useAuth.ts) must refetch alongside the notification list. Determined by
 * reading each producer, not by guessing from the event name:
 *
 *   - horsePurchased      buyer side of marketplaceController's sale tx —
 *                          the buyer's money decreases.
 *   - horseSold           seller side of the SAME tx — the seller's money
 *                          increases (the scenario this bug was filed for).
 *   - competitionPlacement showController debits the prize pool and pays
 *                          the placing owner (`prizeWon` in the payload).
 *   - groomFeeUnpaid     groomSalaryService debits the weekly salary from
 *                          the owner's balance every week it succeeds; this
 *                          event fires on the one week it does NOT (grace),
 *                          but it is emitted from the same weekly-fee pass
 *                          that DOES move money on every other week, so the
 *                          balance is exactly as likely to be stale here as
 *                          on any other week's silent debit — refresh it.
 *
 * Explicitly NOT included: statGain, foalBorn, competitionStatGain,
 * forumReply, clubLeadershipTransferred, groomRetired, groomRetiring, riderRetiring, groomReleased —
 * none of their producers touch User.money.
 */
const moneyEventNames = new Set<(typeof sseEventNames)[number]>([
  'horsePurchased',
  'horseSold',
  'competitionPlacement',
  'groomFeeUnpaid',
  'riderFeeUnpaid',
]);

/**
 * Subscribe to the live event stream while the calling component is
 * mounted. No return value — its effect is query-cache invalidation.
 */
export function useEventStream(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    // EventSource is unavailable in some environments (older browsers,
    // SSR, certain test runners). Degrade silently to polling.
    if (typeof window === 'undefined' || typeof window.EventSource === 'undefined') {
      return;
    }

    const source = new EventSource(streamUrl, { withCredentials: true });

    const invalidate = () => {
      // Refetch the authoritative notification read + the messages unread
      // count. Mirrors what useMarkGameNotificationsRead invalidates.
      queryClient.invalidateQueries({ queryKey: ['game-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['messages', 'unread-count'] });
    };

    // Equoria-bvddn.34: a SEPARATE listener (rather than branching on
    // event.type inside `invalidate`) so a money event's balance refresh
    // does not depend on what shape of Event object the browser hands the
    // callback — addEventListener('<name>', cb) always fires `cb` for that
    // exact named frame regardless of the Event's own `type` field.
    const invalidateBalance = () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    };

    // Server frames are named events (e.g. `event: statGain`). A named
    // EventSource event does NOT fire the generic `message` handler, so we
    // must register a listener for every concrete event type the backend
    // emits (sseEventNames — kept in lockstep with the producers). The
    // `message`/onmessage handler is a robust catch-all for any future
    // unnamed/default frame, so a new backend event type degrades to a
    // refetch rather than being silently dropped.
    for (const name of sseEventNames) {
      source.addEventListener(name, invalidate);
      if (moneyEventNames.has(name)) {
        source.addEventListener(name, invalidateBalance);
      }
    }
    // Equoria-9qsmo: the DM frame (`event: message`) is the only path that
    // carries a new private message, so it also refreshes the open inbox list
    // (same key useInbox reads), not just the badge and notification count.
    source.onmessage = () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['messages', 'inbox'] });
    };

    // EventSource auto-reconnects on transient drop; onerror is informational
    // only. We do NOT close on error — letting the browser retry is the
    // robust behavior. If it never recovers, polling still serves the data.
    source.onerror = () => {
      /* transient — browser will retry; polling remains the safety net */
    };

    return () => {
      for (const name of sseEventNames) {
        source.removeEventListener(name, invalidate);
        if (moneyEventNames.has(name)) {
          source.removeEventListener(name, invalidateBalance);
        }
      }
      source.close();
    };
  }, [queryClient]);
}

export default useEventStream;
