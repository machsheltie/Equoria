/**
 * PublicInfoLayout — Celestial Night shell for public platform information pages
 * (/legal, /terms, /privacy, /support — Equoria-gg8nb / BF-10).
 *
 * Accessible to signed-out visitors, unverified accounts, step-0 onboarding
 * accounts, and signed-in players without requiring authentication.
 */

import React, { type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { AuthFooter } from '@/components/auth/AuthLayout';
import { PageBackground, usePageBackground } from '@/components/layout/PageBackground';
import { legalFooterLinks } from '@/components/layout/LegalFooterLinks';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { mustConfirmEmail } from '@/lib/utils/mustConfirmEmail';
import '@/styles/publicInfo.css';

export interface PublicInfoLayoutProps {
  /** Small uppercase eyebrow above the page heading */
  eyebrow: string;
  /** Primary page heading rendered inside <h1> */
  title: string;
  /** Concise summary displayed beneath the heading */
  lead: string;
  /** Policy revision / last-updated notice */
  lastUpdated: string;
  /** Main body sections */
  children: ReactNode;
  /** Test identifier for the root landmark */
  testId: string;
}

export const PublicInfoLayout: React.FC<PublicInfoLayoutProps> = ({
  eyebrow,
  title,
  lead,
  lastUpdated,
  children,
  testId,
}) => {
  const location = useLocation();
  const normalizedPathname =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const needsEmailVerification = isAuthenticated && mustConfirmEmail(auth?.user);
  const needsOnboarding =
    isAuthenticated &&
    !needsEmailVerification &&
    auth?.user?.completedOnboarding === false &&
    (auth?.user?.onboardingStep ?? 0) === 0;
  const authenticatedHomeTarget = needsEmailVerification
    ? { to: '/verify-email', label: 'Verify Email' }
    : needsOnboarding
      ? { to: '/onboarding', label: 'Continue Setup' }
      : { to: '/', label: 'Back to Stable' };
  const bgStyle = usePageBackground({ scene: 'auth' });

  return (
    <div className="public-info-shell" style={bgStyle} data-testid={testId}>
      <PageBackground scene="auth" />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[var(--z-modal)] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[var(--gold-primary)] focus:text-[var(--bg-deep-space)] focus:font-semibold"
      >
        Skip to main content
      </a>

      <header className="public-info-header">
        <div className="public-info-header__inner">
          <Link
            to={isAuthenticated ? authenticatedHomeTarget.to : '/login'}
            className="public-info-brand"
          >
            Equoria
          </Link>

          <div className="public-info-header__actions">
            {isAuthenticated ? (
              <Link
                to={authenticatedHomeTarget.to}
                className="public-info-action public-info-action--primary"
              >
                {authenticatedHomeTarget.label}
              </Link>
            ) : (
              <>
                <Link to="/login" className="public-info-action">
                  Sign In
                </Link>
                <Link to="/register" className="public-info-action public-info-action--primary">
                  Join Equoria
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <nav aria-label="Platform policies and support" className="public-info-subnav">
        <ul className="public-info-subnav__list">
          {legalFooterLinks.map((item) => {
            const isCurrent = normalizedPathname === item.to;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={isCurrent ? 'page' : undefined}
                  className="public-info-subnav__link"
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <main id="main-content" className="public-info-main">
        <article className="public-info-card">
          <p className="public-info-eyebrow">{eyebrow}</p>
          <h1 className="public-info-title">{title}</h1>
          <p className="public-info-lead">{lead}</p>
          <p className="public-info-meta">Last updated: {lastUpdated}</p>
          <div className="public-info-sections">{children}</div>
        </article>
      </main>

      <div className="relative z-[var(--z-raised)]">
        <AuthFooter />
      </div>
    </div>
  );
};

export default PublicInfoLayout;
