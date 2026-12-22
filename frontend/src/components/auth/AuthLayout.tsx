/**
 * Authentication Layout Component
 *
 * Shared layout for authentication pages (login, register, forgot password, etc.)
 * Provides consistent header, footer, and card styling.
 *
 * Story 1.1: User Registration — Task 2 Component Extraction
 * Equoria-o5hub.16: Auth pilot migration — owns background painting for all auth pages.
 */

import React, { ReactNode } from 'react';
import { Link } from 'react-router';
import { Sparkles } from 'lucide-react';
import { usePageBackground, PageBackground } from '@/components/layout/PageBackground';
import { LegalFooterLinks } from '@/components/layout/LegalFooterLinks';
import '@/styles/auth.css';

// =============================================================================
// Types
// =============================================================================

export interface AuthLayoutProps {
  /** Page content */
  children: ReactNode;
  /**
   * Title displayed in the card header via AuthCardHeader.
   * Omit when the page manages its own headings (e.g. multi-state pages like
   * ForgotPassword / ResetPassword / VerifyEmail that switch h2 text by state).
   */
  title?: string;
  /**
   * Subtitle displayed below the title via AuthCardHeader.
   * Only rendered when title is also provided.
   */
  subtitle?: string;
  /** Optional icon component to override the default Sparkles icon */
  icon?: ReactNode;
  /** Optional className for the card container */
  cardClassName?: string;
  /** Optional test ID */
  testId?: string;
}

export interface AuthCardHeaderProps {
  title: string;
  subtitle: string;
  icon?: ReactNode;
}

export interface AuthErrorProps {
  /** Any error-like object with a message property, or a native Error, or null. */
  error: { message: string } | null;
  fallbackMessage?: string;
}

export interface AuthFooterLinkProps {
  prompt: string;
  linkText: string;
  linkTo: string;
}

// =============================================================================
// Sub-Components
// =============================================================================

/**
 * Authentication page header with logo wordmark.
 * Renders the Equoria h1 wordmark. AuthLayout renders this once — pages must NOT
 * render their own wordmark h1 (DECISIONS.md §2, Equoria-o5hub.16).
 * .auth-wordmark__title sets the size; .wordmark-title owns the face
 * (Dragon Tales via --font-wordmark).
 */
export const AuthHeader: React.FC = () => (
  <div className="auth-wordmark">
    <h1 className="wordmark-title auth-wordmark__title">Equoria</h1>
  </div>
);

/**
 * Copyright and legal navigation for authentication pages.
 */
export const AuthFooter: React.FC = () => (
  <footer className="auth-legal-footer">
    <p className="auth-legal-footer__copyright">
      &copy; {new Date().getFullYear()} Equoria. All rights reserved.
    </p>
    <LegalFooterLinks />
  </footer>
);

/**
 * Card header with icon, title, and subtitle
 */
export const AuthCardHeader: React.FC<AuthCardHeaderProps> = ({ title, subtitle, icon }) => (
  <div className="auth-message">
    <div className="auth-medallion-row">
      <div className="auth-medallion magical-glow">
        {icon || (
          <Sparkles
            className="auth-medallion__icon auth-medallion__icon--moonlit"
            aria-hidden="true"
          />
        )}
      </div>
    </div>
    <h2 className="fantasy-header auth-heading auth-heading--welcome">{title}</h2>
    <p className="auth-subtitle">{subtitle}</p>
  </div>
);

/**
 * API error display box.
 * Uses --role-danger-* tokens per DECISIONS.md §7 (Equoria-o5hub.16 token migration).
 * role="alert" enables accessible querying via screen.getByRole('alert').
 */
export const AuthError: React.FC<AuthErrorProps> = ({
  error,
  fallbackMessage = 'An error occurred. Please try again.',
}) => {
  if (!error) return null;

  return (
    <div className="auth-alert" role="alert">
      <p className="auth-refusal">{error.message || fallbackMessage}</p>
    </div>
  );
};

/**
 * Footer link section (e.g., "Already have an account? Sign In")
 * Uses react-router Link for SPA navigation.
 */
export const AuthFooterLink: React.FC<AuthFooterLinkProps> = ({ prompt, linkText, linkTo }) => {
  return (
    <div className="auth-crosslink">
      <p className="auth-subtitle">
        {prompt}{' '}
        <Link to={linkTo} className="auth-crosslink__link">
          {linkText}
        </Link>
      </p>
    </div>
  );
};

// =============================================================================
// Main Component
// =============================================================================

/**
 * Authentication Layout
 *
 * Provides consistent structure for all auth pages:
 * - Header with Equoria logo
 * - Centered card with icon, title, subtitle
 * - Footer with copyright
 *
 * @example
 * ```tsx
 * <AuthLayout title="Welcome Back" subtitle="Sign in to continue">
 *   <form onSubmit={handleSubmit}>
 *     ...form fields...
 *   </form>
 * </AuthLayout>
 * ```
 */
export const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  title,
  subtitle,
  icon,
  cardClassName = '',
  testId = 'auth-layout',
}) => {
  // Background painting — AuthLayout owns the background for all auth pages.
  // usePageBackground on the root div satisfies the iOS Safari fixed-attachment
  // workaround; <PageBackground> renders the fixed layered overlay behind content.
  // Pages must NOT call usePageBackground or render <PageBackground> themselves.
  const bgStyle = usePageBackground({ scene: 'auth' });

  return (
    <div className="auth-page" style={bgStyle} data-testid={testId}>
      <PageBackground scene="auth" />

      {/* Content sits above the fixed overlay */}
      <div className="auth-page__content">
        <AuthHeader />

        {/* Auth Card — one width for every auth page (Equoria-o5hub.16) */}
        <div className={`glass-panel auth-card ${cardClassName}`}>
          {/* AuthCardHeader only when title provided; multi-state pages omit it and render their own h2 */}
          {title && <AuthCardHeader title={title} subtitle={subtitle ?? ''} icon={icon} />}
          {children}
        </div>

        <AuthFooter />
      </div>
    </div>
  );
};

// =============================================================================
// Exports
// =============================================================================

export default AuthLayout;
