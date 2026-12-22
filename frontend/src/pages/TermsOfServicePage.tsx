/**
 * TermsOfServicePage — Terms of Service (/terms, Equoria-gg8nb / BF-10).
 *
 * Publicly accessible without authentication; reflects Equoria's actual account,
 * gameplay, community, and Steward moderation rules.
 */

import React from 'react';
import { Link } from 'react-router';
import { PublicInfoLayout } from '@/components/layout/PublicInfoLayout';

const termsLastUpdated = 'December 2026';

export const TermsOfServicePage: React.FC = () => (
  <PublicInfoLayout
    eyebrow="Legal Agreement"
    title="Terms of Service"
    lead="The rules that keep Equoria fair, welcoming, and safe for every stable and breeder."
    lastUpdated={termsLastUpdated}
    testId="terms-page"
  >
    <section className="public-info-section" aria-labelledby="terms-acceptance-heading">
      <h2 id="terms-acceptance-heading">1. Acceptance &amp; Account Eligibility</h2>
      <p>
        By creating an account or accessing Equoria, you agree to these Terms of Service and our{' '}
        <Link to="/privacy" className="public-info-inline-link">
          Privacy Policy
        </Link>
        . You are responsible for keeping your password confidential, confirming a valid email
        address, and ensuring all activity under your account follows these rules.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="terms-fairplay-heading">
      <h2 id="terms-fairplay-heading">2. Fair Play &amp; Account Integrity</h2>
      <p>
        Equoria is built around fair breeding, training, and competition. The following actions are
        prohibited:
      </p>
      <ul className="public-info-list">
        <li>
          Operating unauthorized alternate accounts to funnel currency, horses, stud services, or
          competition entries, or to evade a warning, freeze, or ban.
        </li>
        <li>
          Using bots, scripts, macros, or automated tools to interact with game actions, marketplace
          listings, or shows.
        </li>
        <li>
          Exploiting bugs, unintended mechanics, or server errors for gain instead of reporting them
          to the staff team.
        </li>
        <li>
          Attempting to probe, disrupt, or bypass Equoria&apos;s authentication, rate limits, or
          moderation controls.
        </li>
      </ul>
    </section>

    <section className="public-info-section" aria-labelledby="terms-conduct-heading">
      <h2 id="terms-conduct-heading">3. Community Conduct &amp; Content</h2>
      <p>
        Forum threads, replies, club spaces, player profiles, horse names, and private messages must
        remain respectful. Harassment, hate speech, threats, impersonating staff, sharing another
        player&apos;s personal information, or posting explicit or unlawful material is not
        permitted.
      </p>
      <p>
        Politics and religion are not allowed anywhere in Equoria. Stewards may remove posts about
        either.
      </p>
      <p>
        By posting messages, forum content, or profile text on Equoria, you grant Equoria permission
        to display and moderate that content as needed to operate the game and keep the community
        safe.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="terms-economy-heading">
      <h2 id="terms-economy-heading">4. Virtual Economy &amp; No Real-Money Trading</h2>
      <p>
        In-game currency, horses, breeding rights, tack, and items are virtual game records with no
        real-world cash value. Trading accounts, horses, or currency for real-world money, gift
        cards, or off-platform goods is strictly prohibited and may result in permanent account
        removal.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="terms-moderation-heading">
      <h2 id="terms-moderation-heading">5. Moderation &amp; Enforcement</h2>
      <p>
        Equoria&apos;s staff team (Owner, Admins, and Moderators) reviews player reports and
        enforces these terms using recorded Steward actions, including warnings, temporary account
        freezes, content removal, and account, network, or device bans. Every staff enforcement
        action is logged for accountability.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="terms-availability-heading">
      <h2 id="terms-availability-heading">6. Service Changes &amp; Availability</h2>
      <p>
        Equoria is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. Game
        balance, mechanics, features, and these terms may evolve over time as Equoria grows.
        Material changes to these terms will be announced and reflected in the updated date above.
      </p>
    </section>

    <section className="public-info-section" aria-labelledby="terms-contact-heading">
      <h2 id="terms-contact-heading">7. Questions &amp; Appeals</h2>
      <p>
        For questions about these Terms of Service or to appeal a moderation decision, visit the{' '}
        <Link to="/support" className="public-info-inline-link">
          Support page
        </Link>
        .
      </p>
    </section>
  </PublicInfoLayout>
);

export default TermsOfServicePage;
