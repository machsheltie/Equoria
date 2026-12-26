/**
 * Reset Password Page — Celestial Night design
 *
 * Migrated to AuthLayout shell (Equoria-o5hub.16):
 * - Background, wordmark h1, glass card, and footer owned by AuthLayout.
 * - Multi-state page (no-token / form / success): manages its own card headings as children.
 * - Raw rgb() literals replaced with CSS variable tokens.
 * - RequirementCheck uses --status-success / --text-muted tokens (D-11 compliant).
 */

import React, { useState, useMemo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router';
import { Lock, CheckCircle, XCircle, Check, X } from 'lucide-react';
import {
  resetPasswordSchema,
  calculatePasswordStrength,
  type ResetPasswordFormData,
} from '../lib/validation-schemas';
import { passwordPolicy } from '../lib/constants';
import { useResetPassword } from '../hooks/useAuth';
import { resetPasswordMessage } from '@/lib/http/authErrorMessages';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/button';
import { FormField, PasswordInput } from '@/components/ui/form';
import '@/styles/auth.css';

const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const { mutate: resetPassword, isPending, isSuccess, error } = useResetPassword();

  const [formData, setFormData] = useState<ResetPasswordFormData>({
    password: '',
    confirmPassword: '',
  });
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const passwordStrength = useMemo(
    () => calculatePasswordStrength(formData.password),
    [formData.password]
  );

  const passwordRequirements = useMemo(() => {
    const p = formData.password;
    return {
      minLength: p.length >= passwordPolicy.minLength,
      hasLowercase: /[a-z]/.test(p),
      hasUppercase: /[A-Z]/.test(p),
      hasNumber: /[0-9]/.test(p),
      hasSpecialChar: /[@$!%*?&]/.test(p),
    };
  }, [formData.password]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    const result = resetPasswordSchema.safeParse(formData);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        if (issue.path[0]) errors[issue.path[0] as string] = issue.message;
      });
      setValidationErrors(errors);
      return;
    }

    resetPassword({ token, newPassword: result.data.password });
  };

  // RequirementCheck — met: --status-success token; unmet: --text-muted token (D-11 compliant)
  const RequirementCheck = ({ met, label }: { met: boolean; label: string }) => (
    <div className="auth-check">
      {met ? (
        <Check className="auth-check__icon auth-check__icon--met" />
      ) : (
        <X className="auth-check__icon" />
      )}
      <span className={met ? 'auth-check__label auth-check__label--met' : 'auth-check__label'}>
        {label}
      </span>
    </div>
  );

  // ── No token ────────────────────────────────────────────────────────
  if (!token) {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion auth-medallion--refused">
              <XCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>

          <div className="auth-message">
            <h2 className="fantasy-header auth-heading auth-reset__heading">Invalid Reset Link</h2>
            <p className="auth-text">This password reset link is invalid or has expired.</p>
          </div>

          <div className="auth-message auth-actions--spaced">
            <Button asChild className="auth-button">
              <Link to="/forgot-password">Request New Reset Link</Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="auth-button"
              onClick={() => navigate('/login')}
            >
              Return to Login
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  // ── Success ─────────────────────────────────────────────────────────
  if (isSuccess) {
    return (
      <AuthLayout>
        <div className="auth-state auth-state--centered">
          <div className="auth-medallion-row">
            <div className="auth-medallion magical-glow">
              <CheckCircle className="auth-medallion__icon auth-medallion__icon--bright" />
            </div>
          </div>

          <div className="auth-message">
            <h2 className="fantasy-header auth-heading auth-reset__heading">Password Reset!</h2>
            <p className="auth-text">
              Your password has been successfully changed. You can now log in with your new
              password.
            </p>
          </div>

          <Button type="button" className="auth-button" onClick={() => navigate('/login')}>
            Go to Login
          </Button>
        </div>
      </AuthLayout>
    );
  }

  // ── Form ─────────────────────────────────────────────────────────────
  return (
    <AuthLayout>
      <div className="auth-state">
        {/* Heading */}
        <div className="auth-heading-group">
          <h2 className="fantasy-header auth-heading auth-reset__heading">Create New Password</h2>
          <p className="auth-note">Choose a strong password to secure your account.</p>
        </div>

        {/* API error */}
        {error && (
          <p className="auth-refusal text-role-danger" role="alert">
            {resetPasswordMessage(error) ?? 'Failed to reset password. The link may have expired.'}
          </p>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {/* New Password — FormField + PasswordInput (Equoria-o5hub.12) */}
          <div className="auth-password">
            <FormField label="New Password" htmlFor="password" error={validationErrors.password}>
              {({ id, ...ariaProps }) => (
                <div className="auth-field">
                  <Lock className="auth-field__icon auth-field__icon--raised" />
                  <PasswordInput
                    id={id}
                    name="password"
                    placeholder="Create a new password"
                    value={formData.password}
                    onChange={handleChange}
                    autoComplete="new-password"
                    className="auth-field__input"
                    {...ariaProps}
                  />
                </div>
              )}
            </FormField>

            {/* Strength indicator */}
            {formData.password && (
              <div className="auth-strength">
                <div className="auth-strength__meter">
                  <div className="auth-strength__track">
                    <div
                      className="auth-strength__fill"
                      style={{
                        width: `${(passwordStrength.score / 4) * 100}%`,
                        backgroundColor: passwordStrength.color,
                      }}
                    />
                  </div>
                  <span className="auth-strength__label" style={{ color: passwordStrength.color }}>
                    {passwordStrength.label}
                  </span>
                </div>
                <div className="auth-checks">
                  <RequirementCheck
                    met={passwordRequirements.minLength}
                    label={`${passwordPolicy.minLength}+ characters`}
                  />
                  <RequirementCheck met={passwordRequirements.hasLowercase} label="Lowercase" />
                  <RequirementCheck met={passwordRequirements.hasUppercase} label="Uppercase" />
                  <RequirementCheck met={passwordRequirements.hasNumber} label="Number" />
                  <RequirementCheck
                    met={passwordRequirements.hasSpecialChar}
                    label="Special character"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Confirm Password — FormField + PasswordInput (Equoria-o5hub.12) */}
          <FormField
            label="Confirm New Password"
            htmlFor="confirmPassword"
            error={validationErrors.confirmPassword}
          >
            {({ id, ...ariaProps }) => (
              <div className="auth-field">
                <Lock className="auth-field__icon auth-field__icon--raised" />
                <PasswordInput
                  id={id}
                  name="confirmPassword"
                  placeholder="Confirm your new password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  autoComplete="new-password"
                  className="auth-field__input"
                  {...ariaProps}
                />
              </div>
            )}
          </FormField>

          <Button type="submit" disabled={isPending} className="auth-button">
            {isPending ? 'Resetting...' : 'Reset Password'}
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

export default ResetPasswordPage;
