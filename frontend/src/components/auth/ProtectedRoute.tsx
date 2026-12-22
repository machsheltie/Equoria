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

import React, { ReactNode, useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { RenewalUnavailable } from './RenewalUnavailable';
import { useSessionGuard } from '../../hooks/useSessionGuard';
import { subscribeSessionEnd, type SessionEndReason } from '../../lib/sessionEnd';
import { safeRedirectTarget } from '../../lib/safeRedirect';
import { rosterOwner } from '../../lib/rosterPlace';
import '@/styles/auth.css';

export interface ProtectedRouteProps {
  children: ReactNode;
}

const DefaultLoading: React.FC = () => (
  <div data-testid="protected-route-loading" className="auth-session">
    <div className="auth-session__body">
      <div className="auth-session__spinner animate-spin" />
      <p className="fantasy-body auth-session__text">Verifying session...</p>
    </div>
  </div>
);

const sessionEndMessages: Record<SessionEndReason, string> = {
  expired: 'Your session has expired. Please log in again.',
  'signed-out-elsewhere': 'You were signed out in another tab. Please log in again.',
};

/**
 * Equoria-bvddn.29: when the session ends (lib/sessionEnd.ts), leave the
 * protected page for /login and carry a same-origin return path. Only
 * protected routes subscribe, so /login and the other public pages never
 * redirect to themselves.
 */
function useSessionEndRedirect() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(
    () =>
      subscribeSessionEnd((reason) => {
        const { pathname, search, hash } = locationRef.current;
        navigate('/login', {
          replace: true,
          state: {
            from: safeRedirectTarget(pathname + search + hash, '/'),
            fromPlayerId: rosterOwner() ?? undefined,
            message: sessionEndMessages[reason],
          },
        });
      }),
    [navigate]
  );
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isLoading, shouldRedirect, renewalUnavailable, redirectPath, redirectState } =
    useSessionGuard();
  useSessionEndRedirect();

  if (isLoading) return <DefaultLoading />;
  if (renewalUnavailable) return <RenewalUnavailable />;
  if (shouldRedirect) return <Navigate to={redirectPath} replace state={redirectState} />;
  return <>{children}</>;
};

export default ProtectedRoute;
