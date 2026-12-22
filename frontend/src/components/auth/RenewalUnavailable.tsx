/**
 * Shown in place of a protected page that was opened while the sign-in could
 * not be renewed: the connection dropped or the server was busy or restarting
 * (Equoria-zvgzh). The player has not been signed out, so the address stays
 * and they can try again; React Query also asks again when the connection returns or
 * the tab is focused.
 */

import { useAuth } from '@/contexts/AuthContext';
import { ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';

export function RenewalUnavailable() {
  const { error, refetchProfile } = useAuth();
  const { title, message } = userMessageFor(error);
  return (
    <main className="auth-session">
      <ErrorState
        severity="page"
        title={title}
        message={message}
        retry={{ label: 'Try Again', onClick: () => void refetchProfile() }}
      />
    </main>
  );
}
