/**
 * BridlewayClothiersPage — World > Bridleway Clothiers (owner rulings BF-01-11
 * and BF-02-WORLD-DESTINATIONS 2026-12-07; Equoria-rouwz, Equoria-e31ko.3).
 *
 * Laid out like TackShopPage and PremiumShopPage: PageHero (golden mood) with a
 * World breadcrumb, an honest "Coming soon" panel and a short aside. The owner
 * ruled (Q-DESK-467) that the shop opens after the avatar creator
 * (Equoria-e31ko.1) and sells single rider pieces; until then there are no
 * items, prices or buy buttons here.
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
      subtitle="Show attire for riders"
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

    <PageContainer variant="content" padded={false} className="pt-1 pb-4">
      <Surface variant="panel">
        <img
          src="/images/bridlewayclothiersclerk.webp"
          alt="Bridleway Clothiers shop, with the clerk at work behind the counter"
          className="w-full h-auto rounded-[var(--radius-md)]"
        />
      </Surface>
    </PageContainer>

    <PageContainer variant="wide" padded={false} className="pb-8">
      <Surface variant="panel" data-testid="bridleway-clothiers-coming-soon">
        <EmptyState
          variant="unavailable"
          icon={<Shirt className="w-8 h-8" aria-hidden="true" />}
          title="Coming soon"
          description="Bridleway Clothiers opens once rider avatars arrive. It will dress your avatar in show jackets, shirts, breeches, boots, helmets and gloves."
        />
      </Surface>

      <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
        <h3 className="font-semibold text-[var(--text-primary)] mb-2">About Bridleway Clothiers</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li>Clothing for riders only</li>
          <li>
            Looking for saddles or bridles? Visit the{' '}
            <Link to="/tack-shop" className="text-role-link underline">
              Tack Shop
            </Link>
          </li>
        </ul>
      </Surface>
    </PageContainer>
  </div>
);

export default BridlewayClothiersPage;
