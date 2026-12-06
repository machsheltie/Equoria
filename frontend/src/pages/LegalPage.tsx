/**
 * LegalPage — Platform Legal Notice & Policy Hub (/legal, Equoria-gg8nb / BF-10).
 *
 * Publicly accessible without authentication; summarizes intellectual property,
 * virtual-asset terms, and links to Terms of Service, Privacy Policy, and Support.
 */

import React from 'react';
import { Link } from 'react-router';
import { PublicInfoLayout } from '@/components/layout/PublicInfoLayout';

const POLICY_LAST_UPDATED = 'December 2026';

export const LegalPage: React.FC = () => {
  const year = new Date().getFullYear();

  return (
    <PublicInfoLayout
      eyebrow="Platform Policies"
      title="Legal Notice"
      lead="Equoria's governing policies, intellectual property notice, and player protections in one place."
      lastUpdated={POLICY_LAST_UPDATED}
      testId="legal-page"
    >
      <section className="public-info-section" aria-labelledby="legal-documents-heading">
        <h2 id="legal-documents-heading">Governing Documents</h2>
        <p>
          Access to and play on Equoria are governed by the policies below. Please review them
          before creating an account or participating in community spaces.
        </p>
        <div className="public-info-grid">
          <div className="public-info-tile">
            <h3>Terms of Service</h3>
            <p>
              Rules of play, account integrity, virtual economy boundaries, and Steward moderation
              enforcement.
            </p>
            <Link to="/terms" className="public-info-inline-link">
              Read Terms of Service
            </Link>
          </div>
          <div className="public-info-tile">
            <h3>Privacy Policy</h3>
            <p>
              What account, gameplay, and security data Equoria stores, why it is collected, and how
              you control it.
            </p>
            <Link to="/privacy" className="public-info-inline-link">
              Read Privacy Policy
            </Link>
          </div>
          <div className="public-info-tile">
            <h3>Player Support</h3>
            <p>
              Account recovery links, how to reach Equoria&apos;s staff team in-game, and how
              moderation appeals work.
            </p>
            <Link to="/support" className="public-info-inline-link">
              Visit Support
            </Link>
          </div>
        </div>
      </section>

      <section className="public-info-section" aria-labelledby="legal-ip-heading">
        <h2 id="legal-ip-heading">Intellectual Property &amp; Copyright</h2>
        <p>
          &copy; {year} Equoria. All rights reserved. Equoria&apos;s game systems, artwork, visual
          design, text, breed lore, and source code are the exclusive property of Equoria and its
          contributors unless otherwise attributed. You may not copy, redistribute, scrape, or
          republish Equoria assets or content for commercial use without prior written permission.
        </p>
      </section>

      <section className="public-info-section" aria-labelledby="legal-virtual-heading">
        <h2 id="legal-virtual-heading">Virtual Items &amp; In-Game Economy</h2>
        <p>
          Horses, foals, tack, items, stables, titles, and in-game currency exist solely within
          Equoria. They carry no real-world monetary value, cannot be redeemed for currency or
          goods, and may not be bought, sold, or traded outside Equoria&apos;s official in-game
          marketplace.
        </p>
      </section>

      <section className="public-info-section" aria-labelledby="legal-questions-heading">
        <h2 id="legal-questions-heading">Questions &amp; Notices</h2>
        <p>
          If you have a question about these notices, need to report a policy concern, or want to
          reach the Equoria team, visit our{' '}
          <Link to="/support" className="public-info-inline-link">
            Support page
          </Link>
          .
        </p>
      </section>
    </PublicInfoLayout>
  );
};

export default LegalPage;
