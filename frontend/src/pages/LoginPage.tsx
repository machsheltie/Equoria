/**
 * Login Page — Celestial Night design
 *
 * Migrated to AuthLayout shell (Equoria-o5hub.16):
 * - Background, wordmark h1, glass card, and footer are owned by AuthLayout.
 * - D-08 fix: one gold primary CTA ("Enter"); "Create an Account" uses variant="secondary".
 * - Form validation and API-error display preserved exactly.
 * - Fields migrated to FormField + Input/PasswordInput (Finding 2, Equoria-o5hub.16 review).
 *
 * Authenticator-app (TOTP) sign-in and its second-factor step were removed by the
 * owner's 2026-10-29 ruling (q305). A correct password opens the session, except
 * for a player who switched on emailed sign-in codes (Q-DESK-836): she enters the
 * code first, and can always go back to sign in for a fresh one.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router';
import { Mail, Lock } from 'lucide-react';
import { loginSchema, type LoginFormData } from '../lib/validation-schemas';
import { useLogin, useVerifyLoginCode } from '../hooks/useAuth';
import type { RedirectState } from '../hooks/useSessionGuard';
import type { LoginResult } from '../lib/api/auth';
import { Button } from '@/components/ui/button';
import { safeRedirectTarget } from '../lib/safeRedirect';
import { rosterOwner } from '../lib/rosterPlace';
import { mustConfirmEmail } from '../lib/utils/mustConfirmEmail';
import { AuthLayout, AuthError } from '@/components/auth/AuthLayout';
import { FormField, Input, PasswordInput } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { credentialsMessage, signInCodeMessage } from '@/lib/http/authErrorMessages';
import '@/styles/auth.css';

/** What the pages that send a player here say about her visit. */
type LoginVisit = RedirectState & { accountReady?: boolean };

/**
 * Equoria-0rp5v, Q-DESK-1125: one sentence, however her sign-in ended. The element is
 * drawn empty and filled right after, or a screen reader may not announce it.
 */
const SignedOutReason: React.FC = () => {
  const [words, setWords] = useState('');
  useEffect(() => setWords('You were signed out. Log in to keep playing.'), []);
  return (
    <p role="status" className="text-role-secondary">
      {words}
    </p>
  );
};

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const visit = useLocation().state as LoginVisit | null;
  const { mutate: login, isPending, isIdle, error } = useLogin();
  const verifyLoginCode = useVerifyLoginCode();
  const [formData, setFormData] = useState<LoginFormData>({ email: '', password: '' });
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationError, setVerificationError] = useState<string | null>(null);
  // Whose pages the return path points back to: the redirect says, or else the
  // last player here, read before anyone signs in.
  const [lastPlayerId] = useState(() => visit?.fromPlayerId ?? rosterOwner());

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (validationErrors[name]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  /**
   * The single session-finalization path. Cookies are already set by the
   * server, the user-bound CSRF token was seeded by the API layer, and the
   * profile query was invalidated by the hook. Unverified accounts go straight
   * to /verify-email instead of entering gameplay routes (Equoria-ymshj / BF-01).
   */
  const enterTheGame = (result: LoginResult) => {
    if (result.status !== 'authenticated') {
      setChallengeToken(result.challengeToken);
      setVerificationCode('');
      setVerificationError(null);
      return;
    }
    if (mustConfirmEmail(result.user)) {
      navigate('/verify-email', { replace: true, state: { fromLogin: true } });
      return;
    }
    // CWE-601: validate redirect target before navigating (Equoria-rxkna).
    const target = safeRedirectTarget(visit?.from, '/');
    // Another player's stable address, new or old, carries their search and filters.
    const someoneElse = lastPlayerId !== null && lastPlayerId !== result.user.id;
    const isStable = /^\/(?:stable\/?)?(?=[?#])/i.test(target);
    navigate(someoneElse && isStable ? '/' : target, { replace: true });
  };

  /**
   * Equoria-nqky1: sign-up created the account but could not open its session,
   * so registration sent the player here. Say so, so she simply signs in.
   */
  const accountReady = visit?.accountReady === true;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    const result = loginSchema.safeParse(formData);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        if (issue.path[0]) errors[issue.path[0] as string] = issue.message;
      });
      setValidationErrors(errors);
      return;
    }
    login(result.data, { onSuccess: enterTheGame });
  };

  const handleVerificationCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6));
    setVerificationError(null);
  };

  const handleVerifyCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken || verifyLoginCode.isPending) return;
    if (!/^\d{6}$/.test(verificationCode)) {
      setVerificationError('Enter the six-digit code from your email.');
      return;
    }
    setVerificationError(null);
    verifyLoginCode.mutate(
      { challengeToken, code: verificationCode },
      {
        onSuccess: enterTheGame,
        onError: (refusal) => setVerificationError(signInCodeMessage(refusal)),
      }
    );
  };

  /** Drop this code and return to the filled-in form; signing in sends a new code. */
  const handleBackToSignIn = () => {
    setChallengeToken(null);
    setVerificationCode('');
    setVerificationError(null);
  };

  return (
    <AuthLayout title="Welcome Back" subtitle="Enter your credentials to continue playing">
      {/* API error — AuthError renders role="alert" with text-role-danger token.
          FRONTEND_ASYNC_STATE_DOCTRINE §4: AuthError prints `error.message`
          verbatim, so the transport error is classified here first and the raw
          server string never reaches the player. */}
      <AuthError
        error={!challengeToken && error ? { message: credentialsMessage(error) as string } : null}
        fallbackMessage="Login failed. Please try again."
      />

      {accountReady && !error && (
        <p role="status" className="text-role-secondary" data-testid="login-account-ready">
          Your account is ready. Sign in to continue.
        </p>
      )}

      {visit?.wasSignedIn && isIdle && <SignedOutReason />}

      {challengeToken ? (
        <form onSubmit={handleVerifyCode} className="auth-form">
          <p role="status" className="text-role-secondary">
            We sent a six-digit sign-in code to your email. Enter it here to continue.
          </p>

          <FormField label="Six-digit email sign-in code" htmlFor="email-login-code">
            {(fieldProps) => (
              <Input
                {...fieldProps}
                id="email-login-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={verificationCode}
                onChange={handleVerificationCodeChange}
                aria-describedby="email-login-code-help"
              />
            )}
          </FormField>
          <p id="email-login-code-help" className="auth-note">
            The code is six numbers and works for ten minutes. Need a new one? Go back to sign in.
          </p>

          <Button
            type="submit"
            pending={verifyLoginCode.isPending}
            size="default"
            className="auth-button"
          >
            Verify Code
          </Button>
          {verificationError && <InlineError message={verificationError} />}
          <Button
            type="button"
            variant="secondary"
            size="default"
            className="auth-button"
            disabled={verifyLoginCode.isPending}
            onClick={handleBackToSignIn}
          >
            Back to Sign In
          </Button>
        </form>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form">
          {/* Email — FormField + Input (Finding 2 migration) */}
          <FormField label="Email Address" htmlFor="email" error={validationErrors.email}>
            {({ id, ...ariaProps }) => (
              <div className="auth-field">
                <Mail className="auth-field__icon" />
                <Input
                  id={id}
                  name="email"
                  type="email"
                  placeholder="your@email.com"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  className="auth-field__input"
                  {...ariaProps}
                />
              </div>
            )}
          </FormField>

          {/* Password — FormField + PasswordInput (Finding 2 migration) */}
          <FormField label="Password" htmlFor="password" error={validationErrors.password}>
            {({ id, ...ariaProps }) => (
              <div className="auth-field">
                <Lock className="auth-field__icon" />
                <PasswordInput
                  id={id}
                  name="password"
                  placeholder="Your password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="current-password"
                  className="auth-field__input"
                  {...ariaProps}
                />
              </div>
            )}
          </FormField>

          <div className="auth-form__aside">
            <Link to="/forgot-password" className="auth-link">
              Forgot Your Password?
            </Link>
          </div>

          {/* Primary CTA — D-08: one gold primary per surface */}
          <Button type="submit" disabled={isPending} size="default" className="auth-button">
            {isPending ? 'Entering…' : 'Enter'}
          </Button>
        </form>
      )}

      {/* Secondary CTA — D-08: register link is secondary, not a competing gold primary */}
      <Button asChild variant="secondary" size="default" className="auth-button">
        <Link to="/register">Create an Account</Link>
      </Button>
    </AuthLayout>
  );
};

export default LoginPage;
