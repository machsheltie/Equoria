/**
 * Shown in place of a protected page that was opened while the sign-in could
 * not be renewed: the connection dropped or the server was busy or restarting
 * (Equoria-zvgzh). While online, Try Again and returning to the tab each ask
 * for the profile again. The connection returning also retries. The card and
 * address stay until the profile arrives or the server refuses the sign-in
 * (hooks/useRenewalHold.ts).
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';

type OfflineRetry = 'idle' | 'trying' | 'checked';

function subscribeOnline(onChange: () => void) {
  const unsubscribe = onlineManager.subscribe(onChange);
  // The browser can go offline before React Query starts listening. Record
  // that state so its next online event still triggers a profile retry.
  if (!navigator.onLine) onlineManager.setOnline(false);
  return unsubscribe;
}

const getOnline = () => navigator.onLine && onlineManager.isOnline();

export function RenewalUnavailable() {
  // `isRenewing` comes with the profile itself. A `useIsFetching` here froze the
  // browser when the page opened (Chromium, whole app): it rendered without end.
  const { renewalError, isRenewing, refetchProfile } = useAuth();
  const isOnline = useSyncExternalStore(subscribeOnline, getOnline);
  const [offlineRetry, setOfflineRetry] = useState<OfflineRetry>('idle');
  // Coming online ends this offline check, even if the server is still away.
  if (isOnline && offlineRetry !== 'idle') setOfflineRetry('idle');

  useEffect(() => {
    if (isOnline || offlineRetry !== 'trying') return;
    const timer = window.setTimeout(() => setOfflineRetry('checked'), 1000);
    return () => window.clearTimeout(timer);
  }, [isOnline, offlineRetry]);

  function retry() {
    if (getOnline()) {
      void refetchProfile();
    } else {
      // React Query retries on reconnect. Give this press an answer here.
      setOfflineRetry('trying');
    }
  }

  const serverError = userMessageFor(renewalError);
  const offlineMessage =
    offlineRetry === 'checked'
      ? 'Still offline. Check your Wi-Fi or mobile data. Your page will open by itself when the connection comes back.'
      : 'This device has lost its connection. Your page will open by itself when it comes back.';
  const isTrying = isOnline ? isRenewing : offlineRetry === 'trying';

  return (
    <main className="auth-session">
      <ErrorState
        severity="page"
        title={isOnline ? serverError.title : "You're Offline"}
        message={isOnline ? serverError.message : offlineMessage}
        retry={{ label: isTrying ? 'Trying Again...' : 'Try Again', onClick: retry }}
      />
    </main>
  );
}
