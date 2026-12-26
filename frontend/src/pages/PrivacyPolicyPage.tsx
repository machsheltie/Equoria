/**
 * PrivacyPolicyPage — Privacy Policy (/privacy, Equoria-gg8nb / BF-10).
 *
 * Publicly accessible without authentication; accurately documents what data
 * Equoria collects, how cookies and storage are used, and player rights.
 */

import React from 'react';
import { Link } from 'react-router';
import { PublicInfoLayout } from '@/components/layout/PublicInfoLayout';

const privacyLastUpdated = 'December 2026';

export const PrivacyPolicyPage: React.FC = () => (
  <PublicInfoLayout
    eyebrow="Data & Privacy"
    title="Privacy Policy"
    lead="How Equoria collects, protects, and uses account and gameplay information."
    lastUpdated={privacyLastUpdated}
    testId="privacy-page"
  >
    <section className="public-info-section" aria-labelledby="privacy-collected-heading">
      <h2 id="privacy-collected-heading">1. Information We Collect</h2>
      <p>
        When you register and play Equoria, we store only the information needed to run the game:
      </p>
      <ul className="public-info-list">
        <li>
          <strong>Account details:</strong> username, email address, securely hashed password,
          email-verification status, and display preferences.
        </li>
        <li>
          <strong>Gameplay records:</strong> your stable, horses, pedigrees, training and show
          history, staff assignments, marketplace transactions, club memberships, friends and friend
          requests, forum posts, and in-game messages.
        </li>
        <li>
          <strong>Security &amp; moderation logs:</strong> session cookies, IP/device integrity
          signals used to prevent multi-account abuse and ban evasion, player reports, and staff
          audit records.
        </li>
      </ul>
    </section>

    <section className="public-info-section" aria-labelledby="privacy-usage-heading">
      <h2 id="privacy-usage-heading">2. How We Use Information</h2>
      <ul className="public-info-list">
        <li>Authenticate your account, protect sessions, and prevent unauthorized access.</li>
        <li>
          Send transactional account emails (email verification, password reset, and recovery-email
          confirmations).
        </li>
        <li>Persist your horses, competitions, economy ledger, and community activity.</li>
        <li>Enforce fair-play rules, investigate reports, and protect players from abuse.</li>
      </ul>
    </section>

    <section className="public-info-section" aria-labelledby="privacy-cookies-heading">
      <h2 id="privacy-cookies-heading">3. Cookies &amp; Browser Storage</h2>
      <p>
        Equoria uses essential HTTP-only authentication cookies and CSRF protection tokens so your
        session stays signed in and protected against cross-site request forgery. Local browser
        storage is used for non-sensitive UI preferences such as display settings. We do not use
        third-party advertising trackers.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="privacy-sharing-heading">
      <h2 id="privacy-sharing-heading">4. Visibility &amp; Data Sharing</h2>
      <p>
        We do not sell your personal information. Your public player profile (username, stable bio,
        and non-private stable records) and public forum posts are visible to other players in the
        game. Private email addresses and security records are restricted to authorized account
        recovery and senior staff safety review.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="privacy-controls-heading">
      <h2 id="privacy-controls-heading">5. Retention &amp; Your Controls</h2>
      <p>
        You can update your account email, password, and display preferences from your in-game
        Settings page once signed in. Moderation and audit logs may be retained where necessary to
        prevent repeat abuse and maintain integrity of the game ledger.
      </p>
      <p>
        To ask a privacy question or request help with account data or removal, please visit our{' '}
        <Link to="/support" className="public-info-inline-link">
          Support page
        </Link>
        .
      </p>
    </section>
  </PublicInfoLayout>
);

export default PrivacyPolicyPage;
