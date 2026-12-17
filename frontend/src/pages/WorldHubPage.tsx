/**
 * WorldHubPage — Equoria Town (`/world`, Equoria-rouwz / BF-02).
 *
 * Replaces the legacy 11-card kitchen-sink grid (which mixed Marketplace staff
 * hiring and the removed Breeding Hall into World) with the curated Equoria
 * Town overview matching the attached WORLD submenu in codex2.png.
 */

import React from 'react';
import { Globe } from 'lucide-react';
import LocationCard, { type LocationCardProps } from '@/components/common/LocationCard';
import PageHero from '@/components/layout/PageHero';
import { sortWorldPlaces } from '@/constants/worldPlaces';

const worldLocations: LocationCardProps[] = sortWorldPlaces<LocationCardProps>([
  {
    id: 'vet',
    name: 'Vet Clinic',
    description: 'Schedule check-ups and keep your horses healthy.',
    icon: '🏥',
    href: '/vet',
    paintingGradient: 'var(--world-gradient-vet)',
    backgroundImage: '/images/veterinarian.webp',
    backgroundPosition: '50% 40%',
  },
  {
    id: 'feed-shop',
    name: 'Feed Shop',
    description: 'Stock quality feed and supplements to keep your horses energized and healthy.',
    icon: '🌾',
    href: '/feed-shop',
    paintingGradient: 'var(--world-gradient-feed)',
    backgroundImage: '/images/feedstore.webp',
    backgroundPosition: '55% 35%',
  },
  {
    id: 'tack-shop',
    name: 'Tack Shop',
    description:
      'Browse saddles, bridles, and specialized gear to boost your horses in competition.',
    icon: '🧴',
    href: '/tack-shop',
    paintingGradient: 'var(--world-gradient-tack)',
    backgroundImage: '/images/tackstoreclerk.webp',
    backgroundPosition: '50% 25%',
  },
  {
    id: 'bridleway-clothiers',
    name: 'Bridleway Clothiers',
    description: 'Show attire for riders. Opens once rider avatars arrive.',
    icon: '🧥',
    href: '/bridleway-clothiers',
    paintingGradient: 'var(--world-gradient-clothiers)',
    backgroundImage: '/images/bridlewayclothiers.webp',
    // Keep the window lettering and the jacket display in the card crop.
    backgroundPosition: '25% 50%',
  },
  {
    id: 'training-center',
    name: 'Training Center',
    description:
      'Sharpen skills and improve discipline stats through structured training sessions.',
    icon: '🏋️',
    href: '/training',
    paintingGradient: 'var(--world-gradient-training)',
    backgroundImage: '/images/bg-stable.webp',
    backgroundPosition: '50% 45%',
  },
  {
    id: 'breeding-specialist',
    name: 'Breeding Specialist',
    description: 'Reports on the mare and stallion you have in mind. Not open yet.',
    icon: '🧬',
    href: '/breeding-specialist',
    paintingGradient: 'var(--world-gradient-breeding)',
    backgroundImage: '/images/breedingspecialist.webp',
    // Keep the window lettering and the door in the card crop.
    backgroundPosition: '15% 50%',
  },
  {
    id: 'farrier',
    name: 'Farrier',
    description: 'Keep hooves trimmed and shod. Neglected hooves reduce performance.',
    icon: '🔨',
    href: '/farrier',
    paintingGradient: 'var(--world-gradient-farrier)',
    backgroundImage: '/images/farriershop.webp',
    backgroundPosition: '50% 50%',
  },
  {
    id: 'crafting',
    name: 'Leathersmith Workshop',
    description:
      'Craft custom tack from leather, metal, and rare materials. Upgrade your workshop for better recipes.',
    icon: '🔧',
    href: '/crafting',
    paintingGradient: 'var(--world-gradient-crafting)',
    backgroundImage: '/assets/art/farrier.webp',
    backgroundPosition: '50% 45%',
  },
  {
    id: 'premium-shop',
    name: 'Premium Shop',
    description: 'Rare finds and limited-edition goods for your stable.',
    icon: '💎',
    href: '/premium-shop',
    paintingGradient: 'var(--world-gradient-premium)',
  },
]);

const WorldHubPage: React.FC = () => (
  <div className="min-h-screen" data-testid="world-hub-page">
    <PageHero
      title="The World of Equoria"
      subtitle="Equoria Town — visit shops, specialists, and training grounds, or jump directly from the WORLD submenu below."
      mood="default"
      icon={<Globe className="w-7 h-7 text-[var(--gold-400)]" aria-hidden="true" />}
    />

    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
      <section
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
        aria-label="Equoria Town locations"
        data-onboarding-target="world-hub-explore"
      >
        {worldLocations.map((location) => (
          <LocationCard key={location.id} {...location} />
        ))}
      </section>
    </div>
  </div>
);

export default WorldHubPage;
