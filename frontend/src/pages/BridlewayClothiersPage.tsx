/**
 * BridlewayClothiersPage — World > Bridleway Clothiers (owner rulings BF-01-11,
 * BF-02-WORLD-DESTINATIONS and Q-DESK-467; Equoria-rouwz, Equoria-e31ko.4).
 *
 * Laid out like TackShopPage: PageHero (golden mood) with a World breadcrumb, the
 * clerk's painting, the rack of show pieces, and a short aside. Just a shop: buying a
 * piece puts it in the rider's wardrobe; dressing happens in the dressing room. The
 * rack (ClothiersCounter) stays an honest "Coming soon" until pieces are released.
 *
 *   useClothiersStorefront()     — GET  /api/v1/bridleway-clothiers/storefront
 *   usePurchaseClothiersPiece()  — POST /api/v1/bridleway-clothiers/purchase ({ item, color })
 */

import React from 'react';
import { Link } from 'react-router';
import { Shirt } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { ClothiersCounter } from './bridleway-clothiers/ClothiersCounter';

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
      <ClothiersCounter />

      <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
        <h3 className="font-semibold text-[var(--text-primary)] mb-2">About Bridleway Clothiers</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li>Clothing for riders only</li>
          <li>Every piece fits both the male and female rider</li>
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
