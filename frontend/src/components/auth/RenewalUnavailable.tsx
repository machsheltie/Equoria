/**
 * Shown in place of a protected page that was opened while the sign-in could
 * not be renewed: the connection dropped or the server was busy or restarting
 * (Equoria-zvgzh). The player has not been signed out. Try Again, coming back to
 * the tab and the connection returning each ask for the profile again. Whatever
 * those meet, the card and the address stay until the profile arrives or the
 * server refuses the sign-in (hooks/useRenewalHold.ts).
 */

import { useAuth } from '@/contexts/AuthContext';
import { ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';

export function RenewalUnavailable() {
  // `isRenewing` comes with the profile itself. A `useIsFetching` here froze the
  // browser when the page opened (Chromium, whole app): it rendered without end.
  const { renewalError, isRenewing, refetchProfile } = useAuth();
  const { title, message } = userMessageFor(renewalError);
  return (
    <main className="auth-session">
      <ErrorState
        severity="page"
        title={title}
        message={message}
        retry={{
          label: isRenewing ? 'Trying Again...' : 'Try Again',
          onClick: () => void refetchProfile(),
        }}
      />
    </main>
  );
}
