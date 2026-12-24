/**
 * In place of the whole game while a log-out has not reached the server: the browser is
 * still signed in, so no page of hers may be open and nothing about her may be asked
 * (Equoria-vsjlv). App mounts it once, above AuthProvider. It goes on trying, and she
 * is told she is logged out only when it is true.
 *
 * The card goes up when the mark says `waiting`, in every open tab, or at once on a page
 * loaded with any mark (lib/pendingSignOut.ts). It stays until the login page, or the
 * start page of whoever is signed in now, has replaced it. Only a public page that was
 * loaded behind it, where nothing had run yet, is opened as asked: a reset link keeps
 * its address.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState } from '@/components/ui/state';
import { CelestialThemeProvider } from '@/components/theme/CelestialThemeProvider';
import { leaveToOtherPlayer, noteSignedOut } from '@/lib/keptPage';
import { pendingSignOut, subscribeToSignOut } from '@/lib/pendingSignOut';
import { forgetRosterPlace } from '@/lib/rosterPlace';
import { finishSignOut, isTryingToSignOut, noteCard, trySignOut } from '@/lib/signOut';
import { isOpenPath } from './EmailVerificationGuard';
import '@/styles/auth.css';

const nextTryMs = 30_000;
/** So many refusals in a row, and she is told how to finish it without us. */
const refusalsToSay = 3;

const usePendingSignOut = () => useSyncExternalStore(subscribeToSignOut, pendingSignOut);

export function SignOutGate({ children }: { children: ReactNode }) {
  const mark = usePendingSignOut();
  const [card, setCard] = useState<'down' | 'sinceLoad' | 'up'>(mark ? 'sinceLoad' : 'down');
  if (card === 'down' && mark?.state === 'waiting') setCard('up');

  if (card === 'down') return children;
  return <StillSignedIn isSinceLoad={card === 'sinceLoad'} onOpenPage={() => setCard('down')} />;
}

function StillSignedIn({
  isSinceLoad,
  onOpenPage,
}: {
  isSinceLoad: boolean;
  onOpenPage: () => void;
}) {
  const queryClient = useQueryClient();
  const mark = usePendingSignOut();
  const [isTrying, setIsTrying] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const isAsking = useRef(false);

  // The game under the card is gone by now. What was read for her goes with it.
  useLayoutEffect(() => {
    queryClient.clear();
    forgetRosterPlace();
    noteSignedOut();
    return noteCard();
  }, [queryClient]);

  const attempt = useCallback(async () => {
    if (isAsking.current) return;
    isAsking.current = true;
    setIsTrying(true);
    const result = await trySignOut();
    if (pendingSignOut() !== null) {
      isAsking.current = false;
      setIsTrying(false);
      setRefusals((count) => (result === 'refused' ? count + 1 : 0));
      return;
    }
    // It is over, and only once: `isAsking` stays.
    if (isSinceLoad && isOpenPath(window.location.pathname)) onOpenPage();
    else if (result === 'finished') finishSignOut(queryClient);
    else leaveToOtherPlayer();
  }, [isSinceLoad, onOpenPage, queryClient]);

  // At once on a page that was loaded with the mark. After a press the first try has
  // just failed, or is still out and is waited for.
  useEffect(() => {
    if (isSinceLoad || isTryingToSignOut()) void attempt();
  }, [attempt, isSinceLoad]);

  // Another tab ended it, or somebody signed in: `trySignOut` says so.
  const isGone = mark === null;
  useEffect(() => {
    if (isGone) void attempt();
  }, [attempt, isGone]);

  useEffect(() => {
    const tryIfSeen = () => {
      if (document.visibilityState === 'visible') void attempt();
    };
    const timer = setInterval(tryIfSeen, nextTryMs);
    window.addEventListener('online', tryIfSeen);
    document.addEventListener('visibilitychange', tryIfSeen);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', tryIfSeen);
      document.removeEventListener('visibilitychange', tryIfSeen);
    };
  }, [attempt]);

  // Back to this page after it was left: neither the card nor a hidden page is true any more.
  useEffect(() => {
    const loadAgain = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', loadAgain);
    return () => window.removeEventListener('pageshow', loadAgain);
  }, []);

  return (
    <main className="auth-session">
      <CelestialThemeProvider />
      <ErrorState
        severity="page"
        title="You're Still Signed In"
        message={
          refusals >= refusalsToSay
            ? "The stable can't finish logging you out on this browser. To finish it yourself, clear this site's cookies in your browser's settings, then press Try Again."
            : "We couldn't reach the stable to log you out on this browser. Keep this page open and we'll keep trying, or try again now."
        }
        retry={{
          label: isTrying ? 'Trying Again...' : 'Try Again',
          onClick: () => void attempt(),
        }}
      />
    </main>
  );
}
