/**
 * Email Verification Page — Celestial Night design
 *
 * Migrated to AuthLayout shell (Equoria-o5hub.16):
 * - Background, wordmark h1, glass card, and footer owned by AuthLayout.
 * - Multi-state page: manages its own card headings as children.
 * - Raw rgb() literals replaced with CSS variable tokens.
 * - All behavior (auto-verify on mount, resend, state machine) preserved exactly.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useNavigate, useLocation } from 'react-router';
import { Mail, CheckCircle, XCircle, RefreshCw, Loader2 } from 'lucide-react';
import { useVerifyEmail, useResendVerification, useEmailConfirmation } from '../hooks/useAuth';
import { useAuth } from '../contexts/AuthContext';
import { mustOnboard } from '@/lib/utils/mustOnboard';
import { askWhetherThere } from '@/lib/utils/profileCache';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { RenewalUnavailable } from '@/components/auth/RenewalUnavailable';
import { Button } from '@/components/ui/button';
import { resendVerificationMessage, verifyLinkMessage } from '@/lib/http/authErrorMessages';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/auth.css';

type VerificationState = 'idle' | 'verifying' | 'success' | 'error' | 'already-verified';

const VerifyEmailPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const fromLogin = (location.state as { fromLogin?: boolean } | null)?.fromLogin === true;

  const queryClient = useQueryClient();
  const {
    user,
    isAuthenticated,
    isLoading: isAuthLoading,
    isEmailVerified,
    renewalError,
    logout,
    isLoggingOut,
  } = useAuth();
  const { mutate: verifyEmail, isPending: isVerifying, error: verifyError } = useVerifyEmail();
  const {
    mutate: resendVerification,
    isPending: isResending,
    isSuccess: resendSuccess,
    error: resendError,
    reset: resetResend,
  } = useResendVerification();
  const { confirmed, email: confirmedEmail } = useEmailConfirmation(user);

  const [state, setState] = useState<VerificationState>('idle');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [enterRefusal, setEnterRefusal] = useState<string | null>(null);
  const [isEntering, setIsEntering] = useState(false);
  const onCard = useRef(false);
  useEffect(() => {
    onCard.current = true;
    return () => {
      onCard.current = false;
    };
  }, []);

  // Only a page without a link is answered by the signed-in player's profile: a link may be
  // another player's, so the server alone answers for it (Equoria-gjkrh).
  useEffect(() => {
    if (token || isAuthLoading) return;
    if (isEmailVerified) {
      setState('already-verified');
      setVerifiedEmail(confirmedEmail);
    } else if (state === 'already-verified' && confirmed === false) {
      setState('idle');
      setVerifiedEmail(null);
    }
  }, [isAuthLoading, isEmailVerified, confirmed, confirmedEmail, token, state]);

  useEffect(() => {
    if (!token || state !== 'idle') return;
    // One send per link (Equoria-gjkrh): React's development double run clears the first
    // timer before it fires. The answer then reaches the component that stayed.
    const send = setTimeout(() => {
      setState('verifying');
      verifyEmail(token, {
        onSuccess: (data) => {
          setState('success');
          setVerifiedEmail(data.user.email);
        },
        onError: (error) => {
          // "already been used" means the email IS verified — map to already-verified
          // rather than error: she opened an old link again.
          if (error?.message?.includes('already been used')) {
            setState('already-verified');
          } else {
            setState('error');
          }
        },
      });
    }, 0);
    return () => clearTimeout(send);
  }, [token, state, verifyEmail]);

  const handleResend = () => {
    resetResend();
    resendVerification();
  };

  // Equoria-voasj: play opens once the profile says the email is confirmed, so wait for
  // that before leaving, or the email gate sends her back. Equoria-gjkrh: the wizard also
  // holds her back, which she may have finished in another tab since. While that cannot be
  // read she stays here and can press again. One press at a time: after a good answer the
  // button stays pending until the card is gone, or a second press would open the wizard anew.
  const enterGame = async () => {
    setEnterRefusal(null);
    setIsEntering(true);
    try {
      await askWhetherThere(
        queryClient,
        (player) => player.emailVerified === true && !mustOnboard(player)
      );
    } catch (error) {
      setEnterRefusal(userMessageFor(error).message);
      setIsEntering(false);
      return;
    }
    // She may have gone elsewhere while the answer was on its way.
    if (onCard.current) navigate('/');
  };
  const enterButton = (label: string) => (
    <div className="auth-actions">
      <Button
        type="button"
        className="auth-button"
        onClick={enterGame}
        pending={isEntering}
        keepFocusWhilePending
      >
        {label}
      </Button>
      {enterRefusal && (
        <p className="auth-refusal" role="alert">
          {enterRefusal}
        </p>
      )}
    </div>
  );

  // ── Already verified ─────────────────────────────────────────────────
  if (state === 'already-verified') {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion magical-glow">
              <CheckCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>
          <div className="auth-message">
            <h2 className="fantasy-header auth-heading">Already Verified</h2>
            <p className="auth-text">
              Your email
              {verifiedEmail && (
                <>
                  {' '}
                  <strong className="auth-text__address">{verifiedEmail}</strong>
                </>
              )}{' '}
              is already verified.
            </p>
          </div>
          {enterButton('Continue to Home')}
        </div>
      </AuthLayout>
    );
  }

  // ── Verifying ────────────────────────────────────────────────────────
  if (state === 'verifying' || isVerifying) {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion">
              <Loader2 className="auth-medallion__icon auth-medallion__icon--bright animate-spin" />
            </div>
          </div>
          <div className="auth-message">
            <h2 className="fantasy-header auth-heading">Verifying Your Email</h2>
            <p className="auth-text">Please wait while we verify your email…</p>
          </div>
        </div>
      </AuthLayout>
    );
  }

  // ── Success ──────────────────────────────────────────────────────────
  if (state === 'success') {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion magical-glow">
              <CheckCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>
          <div className="auth-message">
            <h2 className="fantasy-header auth-heading">Email Verified!</h2>
            <p className="auth-text">
              Your email
              {verifiedEmail && (
                <>
                  {' '}
                  <strong className="auth-text__address">{verifiedEmail}</strong>
                </>
              )}{' '}
              has been successfully verified.
            </p>
            <p className="auth-good-news">You now have full access to Equoria!</p>
          </div>
          {enterButton('Enter the Realm')}
        </div>
      </AuthLayout>
    );
  }

  if (renewalError && !isAuthenticated) return <RenewalUnavailable />;

  // ── Error ────────────────────────────────────────────────────────────
  if (state === 'error' || verifyError) {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion auth-medallion--refused">
              <XCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>
          <div className="auth-message">
            <h2 className="fantasy-header auth-heading">Verification Failed</h2>
            <p className="auth-text">{verifyLinkMessage(verifyError)}</p>
          </div>

          {isAuthLoading ? (
            <p className="auth-text auth-wait auth-wait--spaced">
              <Loader2 className="auth-small-icon animate-spin" aria-hidden="true" />
              Checking your account…
            </p>
          ) : isEmailVerified ? (
            enterButton('Continue to Home')
          ) : isAuthenticated ? (
            <div className="auth-actions auth-actions--spaced">
              <p className="auth-note">Would you like us to send a new verification email?</p>
              <Button
                type="button"
                className="auth-button"
                onClick={handleResend}
                disabled={isResending}
              >
                {isResending ? (
                  <span className="auth-button__label">
                    <RefreshCw className="auth-small-icon animate-spin" />
                    Sending…
                  </span>
                ) : (
                  <span className="auth-button__label">
                    <Mail className="auth-small-icon" />
                    Resend Verification Email
                  </span>
                )}
              </Button>
              {resendSuccess && (
                <p className="auth-good-news">
                  A new verification email has been sent. Check your inbox!
                </p>
              )}
              {resendError && (
                <p className="auth-refusal">{resendVerificationMessage(resendError)}</p>
              )}
            </div>
          ) : (
            <div className="auth-message auth-actions--spaced">
              <p className="auth-note">Please log in to request a new verification email.</p>
              <Button type="button" className="auth-button" onClick={() => navigate('/login')}>
                Go to Login
              </Button>
            </div>
          )}
        </div>
      </AuthLayout>
    );
  }

  // ── Idle (no token, not verified) ────────────────────────────────────
  return (
    <AuthLayout>
      <div className="auth-state auth-state--centered">
        <div className="auth-medallion-row">
          <div className="auth-medallion">
            <Mail className="auth-medallion__icon auth-medallion__icon--bright" />
          </div>
        </div>
        <div className="auth-message">
          <h2 className="fantasy-header auth-heading">Verify Your Email</h2>
        </div>

        {isAuthLoading ? (
          <div className="auth-actions" data-testid="verify-email-loading">
            {fromLogin && (
              <p role="status" data-testid="verify-email-login-gate" className="auth-gate">
                Your email address must be verified before you can enter Equoria.
              </p>
            )}
            <p className="auth-text auth-wait">
              <Loader2 className="auth-small-icon animate-spin" aria-hidden="true" />
              Checking your verification status…
            </p>
          </div>
        ) : isAuthenticated ? (
          <div className="auth-actions">
            {fromLogin && (
              <p role="status" data-testid="verify-email-login-gate" className="auth-gate">
                Your email address must be verified before you can enter Equoria.
              </p>
            )}
            <p className="auth-text">
              Please check your inbox for a verification email. Click the link to verify your
              account.
            </p>
            <Button
              type="button"
              className="auth-button"
              onClick={handleResend}
              disabled={isResending}
            >
              {isResending ? (
                <span className="auth-button__label">
                  <RefreshCw className="auth-small-icon animate-spin" />
                  Sending…
                </span>
              ) : (
                <span className="auth-button__label">
                  <Mail className="auth-small-icon" />
                  Resend Verification Email
                </span>
              )}
            </Button>
            {resendSuccess && (
              <p className="auth-good-news">
                A new verification email has been sent. Check your inbox!
              </p>
            )}
            {resendError && (
              <p className="auth-refusal">{resendVerificationMessage(resendError)}</p>
            )}
            {/* Equoria-voasj: nothing past this page opens until the email is
                confirmed, so the only other way out is signing out. */}
            <Button
              type="button"
              variant="secondary"
              className="auth-button"
              onClick={logout}
              disabled={isLoggingOut}
            >
              Sign Out
            </Button>
          </div>
        ) : (
          <div className="auth-message">
            <p className="auth-text">Please log in to verify your email or access your account.</p>
            <Button type="button" className="auth-button" onClick={() => navigate('/login')}>
              Go to Login
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="auth-button"
              onClick={() => navigate('/register')}
            >
              Create Account
            </Button>
          </div>
        )}
      </div>
    </AuthLayout>
  );
};

export default VerifyEmailPage;
