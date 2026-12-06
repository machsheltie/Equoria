/**
 * SupportPage — Player Support & Account Recovery (/support, Equoria-gg8nb / BF-10).
 *
 * Publicly accessible without authentication so both signed-out players locked
 * out of their accounts and signed-in players can find help pathways immediately.
 */

import React from 'react';
import { Link } from 'react-router';
import { PublicInfoLayout } from '@/components/layout/PublicInfoLayout';

const supportLastUpdated = 'December 2026';

export const SupportPage: React.FC = () => (
  <PublicInfoLayout
    eyebrow="Player Assistance"
    title="Support"
    lead="Need a hand with your account, a bug report, or a community concern? Start with the right path below."
    lastUpdated={supportLastUpdated}
    testId="support-page"
  >
    <section className="public-info-section" aria-labelledby="support-ingame-heading">
      <h2 id="support-ingame-heading">In-Game Staff Directory (Signed-In Players)</h2>
      <p>
        If you can sign in to your account, the fastest way to reach Equoria&apos;s Owner, Admins,
        and Moderators is through the in-game <strong>Need Help?</strong> directory, which shows who
        is currently online and sends your message directly through Messages.
      </p>
      <div className="public-info-grid">
        <div className="public-info-tile">
          <h3>Need Help? Team Directory</h3>
          <p>Message an online Moderator, Admin, or the Owner directly inside Equoria.</p>
          <Link to="/help" className="public-info-inline-link">
            Open Need Help?
          </Link>
        </div>
        <div className="public-info-tile">
          <h3>New Player Guide</h3>
          <p>
            Learn how breeding, genetics, training, competitions, grooms, and stable management
            work.
          </p>
          <Link to="/guide" className="public-info-inline-link">
            Read the Guide
          </Link>
        </div>
      </div>
    </section>

    <section className="public-info-section" aria-labelledby="support-recovery-heading">
      <h2 id="support-recovery-heading">Account Access &amp; Recovery</h2>
      <p>Locked out or waiting on a confirmation email? Use the account recovery tools below:</p>
      <div className="public-info-grid">
        <div className="public-info-tile">
          <h3>Reset Your Password</h3>
          <p>Request a password reset link sent to your registered email address.</p>
          <Link to="/forgot-password" className="public-info-inline-link">
            Forgot Password
          </Link>
        </div>
        <div className="public-info-tile">
          <h3>Email Verification</h3>
          <p>
            Open your confirmation link from your inbox, or sign in to an unverified account to
            request a fresh verification email.
          </p>
          <Link to="/verify-email" className="public-info-inline-link">
            Verify Email
          </Link>
        </div>
      </div>
    </section>

    <section className="public-info-section" aria-labelledby="support-safety-heading">
      <h2 id="support-safety-heading">Reporting Issues &amp; Moderation Appeals</h2>
      <ul className="public-info-list">
        <li>
          <strong>Forum or community conduct:</strong> Use the report button on any forum post or
          reach a Moderator through{' '}
          <Link to="/help" className="public-info-inline-link">
            Need Help?
          </Link>
          .
        </li>
        <li>
          <strong>Bug reports:</strong> Include what page you were on, the horse or show involved,
          and what happened so the team can reproduce and resolve the issue cleanly.
        </li>
        <li>
          <strong>Policy reference:</strong> Review our{' '}
          <Link to="/terms" className="public-info-inline-link">
            Terms of Service
          </Link>
          ,{' '}
          <Link to="/privacy" className="public-info-inline-link">
            Privacy Policy
          </Link>
          , and{' '}
          <Link to="/legal" className="public-info-inline-link">
            Legal Notice
          </Link>
          .
        </li>
      </ul>
    </section>
  </PublicInfoLayout>
);

export default SupportPage;
