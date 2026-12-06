/**
 * LegalFooterLinks — canonical Legal, Terms of Service, Privacy Policy & Support
 * navigation shared across AuthFooter and DashboardLayout footer (Equoria-gg8nb / BF-10).
 *
 * Uses react-router <Link> whenever mounted inside a Router (always true in the
 * app), with a graceful <a href> fallback if a unit test mounts AuthFooter standalone.
 */

import React from 'react';
import { Link, useInRouterContext } from 'react-router';
import '@/styles/publicInfo.css';

export interface LegalLinkItem {
  readonly label: string;
  readonly to: '/legal' | '/terms' | '/privacy' | '/support';
}

export const LEGAL_FOOTER_LINKS: readonly LegalLinkItem[] = [
  { label: 'Legal', to: '/legal' },
  { label: 'Terms of Service', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Support', to: '/support' },
] as const;

export interface LegalFooterLinksProps {
  className?: string;
}

export const LegalFooterLinks: React.FC<LegalFooterLinksProps> = ({ className }) => {
  const inRouter = useInRouterContext();

  return (
    <nav aria-label="Legal and support" className={className}>
      <ul className="legal-footer-links">
        {LEGAL_FOOTER_LINKS.map((item) => (
          <li key={item.to}>
            {inRouter ? (
              <Link to={item.to} className="legal-footer-links__link">
                {item.label}
              </Link>
            ) : (
              <a href={item.to} className="legal-footer-links__link">
                {item.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default LegalFooterLinks;
