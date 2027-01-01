/**
 * ProtectedRoute Component (Story 8.1: Authentication End-to-End)
 *
 * Wraps routes requiring authentication. Uses the existing useSessionGuard hook
 * to check session state and redirect unauthenticated users to /login.
 *
 * Shows a loading spinner while session is being verified, then either:
 * - Renders children if authenticated
 * - Offers another try if the sign-in could not be renewed just now
 * - Redirects to /login (with session-expired message if 401) if not authenticated
 */

import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { RenewalUnavailable } from './RenewalUnavailable';
import { SlowPage, useIsSlow } from '../ui/SlowPage';
import { useSessionGuard } from '../../hooks/useSessionGuard';
import { subscribeSessionEnd, type SessionEndReason } from '../../lib/sessionEnd';
import { pendingSignOut } from '../../lib/pendingSignOut';
import { safeRedirectTarget } from '../../lib/safeRedirect';
import { returnAddressOwner } from '../../lib/rosterPlace';
import '@/styles/auth.css';

export interface ProtectedRouteProps {
  children: ReactNode;
}

const DefaultLoading: React.FC = () => {
  const isSlow = useIsSlow();
  return (
    <div data-testid="protected-route-loading" className="auth-session">
      {isSlow ? (
        <SlowPage />
      ) : (
        <div className="auth-session__body">
          <div className="auth-session__spinner animate-spin" />
          <p className="fantasy-body auth-session__text">Verifying session...</p>
        </div>
      )}
    </div>
  );
};

const sessionEndMessages: Record<SessionEndReason, string> = {
  expired: 'Your session has expired. Please log in again.',
  'signed-out-elsewhere': 'You were signed out in another tab. Please log in again.',
};

/**
 * Equoria-bvddn.29: when the session ends (lib/sessionEnd.ts), leave the
 * protected page for /login and carry a same-origin return path. Only
 * protected routes subscribe, so /login and the other public pages never
 * redirect to themselves.
 *
 * Returns true once her sign-in has ended here without her own log-out: the login page
 * tells her so (Equoria-0rp5v).
 */
function useSessionEndRedirect(): boolean {
  const [wasSignedOut, setWasSignedOut] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(
    () =>
      subscribeSessionEnd((reason) => {
        const { pathname, search, hash, state } = locationRef.current;
        const wasSignedIn = pendingSignOut() === null;
        setWasSignedOut(wasSignedIn);
        navigate('/login', {
          replace: true,
          state: {
            from: safeRedirectTarget(pathname + search + hash, '/'),
            fromPlayerId: returnAddressOwner(state),
            message: sessionEndMessages[reason],
            wasSignedIn,
          },
        });
      }),
    [navigate]
  );
  return wasSignedOut;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isLoading, shouldRedirect, renewalUnavailable, redirectPath, redirectState } =
    useSessionGuard();
  const wasSignedOut = useSessionEndRedirect();
  // This page stays up until the login page has been loaded. The guard may redirect in
  // that time too, when nobody is named any more, and its state replaces the first one's.
  // Kept as one object: Navigate goes again whenever it is given a new one.
  const loginState = useMemo(
    () => (wasSignedOut ? { ...redirectState, wasSignedIn: true } : redirectState),
    [wasSignedOut, redirectState]
  );

  if (isLoading) return <DefaultLoading />;
  if (renewalUnavailable) return <RenewalUnavailable />;
  if (shouldRedirect) return <Navigate to={redirectPath} replace state={loginState} />;
  return <>{children}</>;
};

export default ProtectedRoute;
