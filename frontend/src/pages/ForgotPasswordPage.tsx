/**
 * Forgot Password Page — Celestial Night design
 *
 * Migrated to AuthLayout shell (Equoria-o5hub.16):
 * - Background, wordmark h1, glass card, and footer owned by AuthLayout.
 * - Multi-state page (form / success): manages its own card headings as children.
 * - Raw rgb() colour literals replaced with CSS variable tokens.
 * - Fields migrated to FormField + Input (Equoria-o5hub.12); API error uses
 *   text-role-danger with role="alert".
 */

import { actionMessageFor } from '@/lib/http/actionMessage';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Mail, ArrowLeft, CheckCircle } from 'lucide-react';
import { forgotPasswordSchema, type ForgotPasswordFormData } from '../lib/validation-schemas';
import { useForgotPassword } from '../hooks/useAuth';
import { Button } from '@/components/ui/button';
import { FormField, Input } from '@/components/ui/form';
import { AuthLayout } from '@/components/auth/AuthLayout';
import '@/styles/auth.css';

const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { mutate: forgotPassword, isPending, isSuccess, error, reset } = useForgotPassword();
  const [email, setEmail] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    if (validationErrors.email) setValidationErrors({});
    if (isSuccess || error) reset();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const formData: ForgotPasswordFormData = { email };
    const result = forgotPasswordSchema.safeParse(formData);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        if (issue.path[0]) errors[issue.path[0] as string] = issue.message;
      });
      setValidationErrors(errors);
      return;
    }
    forgotPassword(result.data.email);
  };

  if (isSuccess) {
    /* ── Success state ─────────────────────────────────── */
    return (
      <AuthLayout>
        <div className="auth-state auth-state--close auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion magical-glow">
              <CheckCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>

          <h2 className="fantasy-header auth-heading">Check Your Inbox</h2>

          <p className="auth-text">
            If an account exists with <strong className="auth-text__address">{email}</strong>, we've
            sent instructions to reset your password.
          </p>

          <p className="auth-note">
            The link will expire in 1 hour. Check your spam folder if you don't see it.
          </p>

          <div className="auth-message auth-message--actions">
            <Button
              type="button"
              variant="secondary"
              className="auth-button"
              onClick={() => {
                reset();
                setEmail('');
              }}
            >
              Try Another Email
            </Button>
            <Button type="button" className="auth-button" onClick={() => navigate('/login')}>
              Return to Login
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  /* ── Form state ────────────────────────────────────── */
  return (
    <AuthLayout>
      <div className="auth-state">
        {/* Back link */}
        <Link to="/login" className="auth-link auth-link--back">
          <ArrowLeft className="auth-link__icon" />
          Back to Login
        </Link>

        {/* Heading */}
        <div className="auth-heading-group">
          <h2 className="fantasy-header auth-heading">Forgot Password?</h2>
          <p className="auth-note">
            No worries! Enter your email and we'll send you reset instructions.
          </p>
        </div>

        {/* API error */}
        {error && (
          <p className="auth-refusal" role="alert">
            {actionMessageFor(error, {
              400: "That email address couldn't be used. Check it and try again.",
            })}
          </p>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {/* Email — FormField + Input (Equoria-o5hub.12) */}
          <FormField label="Email Address" htmlFor="email" error={validationErrors.email}>
            {({ id, ...ariaProps }) => (
              <div className="auth-field">
                <Mail className="auth-field__icon" />
                <Input
                  id={id}
                  name="email"
                  type="email"
                  placeholder="your@email.com"
                  value={email}
                  onChange={handleChange}
                  autoComplete="email"
                  className="auth-field__input"
                  {...ariaProps}
                />
              </div>
            )}
          </FormField>

          <Button type="submit" disabled={isPending} className="auth-button">
            {isPending ? 'Sending...' : 'Send Reset Link'}
          </Button>
        </form>

        {/* Sign in link */}
        <p className="auth-footer-line auth-footer-line--muted">
          Remember your password?{' '}
          <Link to="/login" className="auth-footer-line__link">
            Sign In
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
