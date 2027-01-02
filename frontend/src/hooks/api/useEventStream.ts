/**
 * useEventStream — real-time Server-Sent Events client (ADR-011 / Equoria-rgyv).
 *
 * Opens an authenticated EventSource to GET /api/v1/events/stream and, on
 * every server event, invalidates the React Query keys that back the
 * notification / activity surface (FR-CN6/8/9). The rendered data still
 * comes from the authoritative `useGameNotifications` REST read. The database
 * is the source of truth. The stream makes updates immediate; without it the
 * page catches up when the tab is shown again, on a page change or when the
 * stream returns.
 *
 * lib/http/eventStreamConnection.ts gets a refused or lost connection back
 * (Equoria-i949y); this hook gives it the listeners and the reads.
 *
 * Auth: EventSource cannot set headers, so we rely on the httpOnly
 * `accessToken` cookie (sent automatically with `withCredentials`). This is
 * the same cookie every authenticated request uses — no token in the URL,
 * no bypass. The relative URL works on Railway's single-origin deploy.
 */

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/lib/api-client';
import { connectEventStream } from '@/lib/http/eventStreamConnection';
import { leaveToOtherPlayer } from '@/lib/keptPage';
import { isSignInOverError } from '@/lib/sessionEnd';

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
 *   - competitionPlacement   (placementNotice — a top-three finish was paid; championshipScene — a first
 *                             Championship win can be shown now that its show has settled, Equoria-km1aw)
 *   - competitionStatGain   (competitionController; pending re-anchor onto executeClosedShows per Equoria-dfet1)
 *   - horsePurchased         (marketplaceController — buyer side)
 *   - horseSold              (marketplaceController — seller side)
 *   - forumReply             (forumController — reply to a thread the user authored, Equoria-pwwuz/il1e4)
 *   - clubLeadershipTransferred (clubController — you were promoted to club president, Equoria-pwwuz)
 *   - groomRetired           (groomRetirementService — a groom reached their hidden retirement age, Equoria-m9lz1)
 *   - groomRetiring          (groomRetirementService — a groom retires within a week, Equoria-ewzgt)
 *   - riderRetiring          (riderRetirementService — a rider retires within a week, Equoria-or2ua)
 *   - clubVoteWon            (clubElectionDecision — the members voted you president, Equoria-eg6wa.1)
 *   - clubPresidencyEnded    (clubElectionDecision — the members voted another president, Equoria-eg6wa.1)
 *   - clubVoteReopened       (clubVoteWithdrawal — your candidate left the club, Equoria-oxpp5)
 *   - shopGoodSold           (shelfPurchase — your piece sold from a World shop's shelf, Equoria-8o83w.2)
 *   - themeShowPrize         (themeShowPrize — your horse won a theme show and its piece, Equoria-4m2ca.7)
 *   - premiumTokens          (membershipTokens — your monthly Premium Tokens came, Equoria-hoawb.2)
 *   - friendRequest          (friendships — a player asked you to be friends, Equoria-korit.1)
 *   - friendAccepted         (friendships — a player you asked said yes, Equoria-korit.1)
 *   - themeReminder          (themeReminder — next month has no published theme, Equoria-4m2ca.2)
 *   - prestigeRankReached    (prestigeRankNotices — your horse reached a new Prestige rank, Equoria-bh5ex)
 *
 * Per the SSE spec, a frame with `event: <name>` dispatches ONLY to
 * addEventListener('<name>') handlers and does NOT fire the generic
 * `message`/onmessage handler. So every emitted type MUST be registered
 * here or it is silently dropped and the page only learns of it the next time
 * it refetches. This list is the single source of truth and must stay in
 * lockstep with the backend producers above. (`streamReady`, the frame that
 * says whose stream it is, is not an event of the game and is not listed.)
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
  // name, so a producer without an entry here reaches the player only at the
  // page's next refetch — which for "your groom has left" is too slow to be a
  // warning.
  'groomFeeUnpaid',
  'groomReleased',
  // Equoria-gafyt (owner q111): the same two moments for a rider's weekly pay.
  'riderFeeUnpaid',
  'riderReleased',
  // Equoria-eg6wa.1: a President vote was decided, for the winner and the old president.
  'clubVoteWon',
  'clubPresidencyEnded',
  // Equoria-oxpp5: a candidate left mid-vote, for each player who had voted for them.
  'clubVoteReopened',
  // Equoria-8o83w.2: a piece the player put on a World shop's shelf was bought.
  'shopGoodSold',
  // Equoria-4m2ca.7: the player won a theme show; its piece is in the inventory.
  'themeShowPrize',
  // Equoria-hoawb.2: the player was given Premium Tokens.
  'premiumTokens',
  // Equoria-korit.2: a player asked to be friends, or said yes. A no sends nothing.
  'friendRequest',
  'friendAccepted',
  // Equoria-4m2ca.2: the Head Admin is told that next month has no published theme.
  'themeReminder',
  // Equoria-bh5ex: a horse of the player's reached a new Prestige rank in the night.
  'prestigeRankReached',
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
 *   - shopGoodSold        shelfPurchase pays the seller the whole price.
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
  'shopGoodSold',
]);

/**
 * Equoria-eg6wa.1: the player's own place in a club or in its vote changed, so every club read
 * (['clubs', ...] and a vote's candidates, ['elections', ...], in useClubs.ts) is out of date.
 */
const clubEventNames = new Set<(typeof sseEventNames)[number]>([
  'clubLeadershipTransferred',
  'clubVoteWon',
  'clubPresidencyEnded',
  'clubVoteReopened',
]);

interface EventStreamInput {
  /** False closes the stream: nobody is signed in, or a log-out has begun. */
  enabled?: boolean;
  /** The player this page shows. The stream is only ever used for her. */
  playerId?: string;
}

/**
 * Subscribe to the live event stream while the calling component is
 * mounted. No return value — its effect is query-cache invalidation.
 */
export function useEventStream({ enabled = true, playerId }: EventStreamInput = {}): void {
  const queryClient = useQueryClient();
  const firstPlayerId = useRef<string | undefined>(undefined);

  useEffect(() => {
    // EventSource is unavailable in some environments (older browsers,
    // SSR, certain test runners): the page then only catches up as above.
    if (typeof window === 'undefined' || typeof window.EventSource === 'undefined') {
      return;
    }
    if (!enabled) return;

    // Somebody else signed in on this browser: this page must not fill with her
    // data. Load the start page anew. Not endSession, which would send the new
    // player to the login page.
    const onOtherPlayer = () => {
      queryClient.clear();
      leaveToOtherPlayer(); // once, also when the profile read has said so already
    };

    // This tab's own profile read can bring the other player too.
    if (playerId) {
      if (firstPlayerId.current && firstPlayerId.current !== playerId) {
        // Once this commit's effects are done: AuthProvider's own runs after
        // this one and would ask for everything again if the cache were empty.
        let current = true;
        queueMicrotask(() => {
          if (current) onOtherPlayer();
        });
        return () => {
          current = false;
        };
      }
      firstPlayerId.current = playerId;
    }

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
    const invalidateInbox = () => {
      queryClient.invalidateQueries({ queryKey: ['messages', 'inbox'] });
    };

    const invalidateClubs = () => {
      queryClient.invalidateQueries({ queryKey: ['clubs'] });
      queryClient.invalidateQueries({ queryKey: ['elections'] });
    };

    // The World shops' shelves (useShopShelves.ts).
    const invalidateShelves = () => {
      queryClient.invalidateQueries({ queryKey: ['shop-shelves'] });
    };

    // A won piece (useInventory.ts).
    const invalidateInventory = () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    };

    // My friends and requests (useFriends.ts).
    const invalidateFriends = () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
    };

    // Server frames are named events (e.g. `event: statGain`). A named
    // EventSource event does NOT fire the generic `message` handler, so we
    // must register a listener for every concrete event type the backend
    // emits (sseEventNames — kept in lockstep with the producers). The
    // `message`/onmessage handler is a robust catch-all for any future
    // unnamed/default frame, so a new backend event type degrades to a
    // refetch rather than being silently dropped.
    const attach = (source: EventSource) => {
      for (const name of sseEventNames) {
        source.addEventListener(name, invalidate);
        if (moneyEventNames.has(name)) {
          source.addEventListener(name, invalidateBalance);
        }
        if (clubEventNames.has(name)) {
          source.addEventListener(name, invalidateClubs);
        }
      }
      source.addEventListener('shopGoodSold', invalidateShelves);
      source.addEventListener('themeShowPrize', invalidateInventory);
      source.addEventListener('friendRequest', invalidateFriends);
      source.addEventListener('friendAccepted', invalidateFriends);
      // Equoria-9qsmo: the DM frame (`event: message`) is the only path that
      // carries a new private message, so it also refreshes the open inbox list
      // (same key useInbox reads), not just the badge and notification count.
      source.onmessage = () => {
        invalidate();
        invalidateInbox();
      };
    };

    return connectEventStream({
      url: streamUrl,
      playerId,
      attach,
      // Its own key: a failed check must not put an error over a page that shows
      // the profile or the notices. `retry: false`: the connection has its own
      // waits, longer than the app's three quick retries.
      check: async () => {
        const profile = await queryClient.fetchQuery({
          queryKey: ['live-updates-check'],
          queryFn: () => authApi.getProfile(),
          staleTime: 0,
          gcTime: 0,
          retry: false,
        });
        return { playerId: profile?.user?.id };
      },
      isOver: isSignInOverError,
      // Every read the events above refresh. A new event that refreshes another
      // read adds it here too. Only the ones on screen are fetched.
      catchUp: () => {
        invalidate();
        invalidateInbox();
        invalidateBalance();
        invalidateClubs();
        invalidateShelves();
        invalidateInventory();
        invalidateFriends();
      },
      onOtherPlayer,
    });
  }, [queryClient, enabled, playerId]);
}

export default useEventStream;
