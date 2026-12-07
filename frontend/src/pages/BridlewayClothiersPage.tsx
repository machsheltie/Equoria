/**
 * BridlewayClothiersPage — World > Bridleway Clothiers (owner ruling 2026-12-07,
 * BF-02-WORLD-DESTINATIONS; Equoria-rouwz, Equoria-e31ko.3).
 *
 * Modeled on TackShopPage & PremiumShopPage: PageHero (golden mood) with World
 * breadcrumb, an honest "Coming soon" shop panel (no fake items or invented
 * prices while player avatars and the clothier catalog are built under
 * Equoria-e31ko), and an "About Bridleway Clothiers" aside explaining its
 * separation from the Tack Shop.
 */

import React from 'react';
import { Link } from 'react-router';
import { Shirt } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import EmptyState from '@/components/ui/EmptyState';

const BridlewayClothiersPage: React.FC = () => (
  <div className="min-h-screen" data-testid="bridleway-clothiers-page">
    <PageHero
      title="Bridleway Clothiers"
      subtitle="Rider outfits, show apparel, and seasonal attire tailored for your avatar"
      mood="golden"
      icon={<Shirt className="w-7 h-7 text-[var(--gold-400)]" />}
    >
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-sm text-[var(--text-secondary)]"
      >
        <Link to="/world" className="hover:text-[var(--text-primary)] transition-colors">
          World
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-[var(--text-primary)]">Bridleway Clothiers</span>
      </nav>
    </PageHero>

    <PageContainer variant="wide" padded={false} className="pt-1 pb-8">
      <Surface variant="panel" data-testid="bridleway-clothiers-coming-soon">
        <EmptyState
          variant="unavailable"
          icon={<Shirt className="w-8 h-8" aria-hidden="true" />}
          title="Coming soon"
          description="Bridleway Clothiers is stocking its rider outfits and seasonal avatar attire. Check back soon."
        />
      </Surface>

      <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
        <h3 className="font-semibold text-[var(--text-primary)] mb-2">About Bridleway Clothiers</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li>Dedicated to rider clothing, show attire, and seasonal outfits for player avatars</li>
          <li>
            Looking for horse saddles, bridles, or harnesses? Visit the{' '}
            <Link to="/tack-shop" className="text-role-link underline">
              Tack Shop
            </Link>
          </li>
          <li>Future Seamstress-crafted rider apparel will connect right here</li>
        </ul>
      </Surface>
    </PageContainer>
  </div>
);

export default BridlewayClothiersPage;
