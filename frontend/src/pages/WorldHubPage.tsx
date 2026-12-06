/**
 * WorldHubPage — Equoria Town (`/world`, Equoria-rouwz / BF-02).
 *
 * Replaces the legacy 11-card kitchen-sink grid (which mixed Marketplace staff
 * hiring and the removed Breeding Hall into World) with the curated Equoria
 * Town overview matching the attached WORLD submenu in codex2.png.
 */

import React from 'react';
import { Globe } from 'lucide-react';
import LocationCard, { type LocationCardProps } from '@/components/LocationCard';
import PageHero from '@/components/layout/PageHero';

const worldLocations: LocationCardProps[] = [
  {
    id: 'vet',
    name: 'Vet Clinic',
    description: 'Schedule check-ups, treat injuries, and monitor the health of your horses.',
    icon: '🏥',
    href: '/vet',
    paintingGradient:
      'linear-gradient(160deg, rgba(5,80,55,0.85) 0%, rgba(5,46,30,0.95) 60%, rgba(5,13,26,0.98) 100%)',
    backgroundImage: '/images/veterinarian.webp',
    backgroundPosition: '50% 40%',
  },
  {
    id: 'feed-shop',
    name: 'Feed Shop',
    description: 'Stock quality feed and supplements to keep your horses energized and healthy.',
    icon: '🌾',
    href: '/feed-shop',
    paintingGradient:
      'linear-gradient(160deg, rgba(45,78,10,0.85) 0%, rgba(28,48,5,0.95) 60%, rgba(5,13,26,0.98) 100%)',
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
    paintingGradient:
      'linear-gradient(160deg, rgba(14,50,100,0.85) 0%, rgba(8,30,64,0.95) 60%, rgba(5,13,26,0.98) 100%)',
    backgroundImage: '/images/tackstoreclerk.webp',
    backgroundPosition: '50% 25%',
  },
  {
    id: 'training-center',
    name: 'Training Center',
    description:
      'Sharpen skills and improve discipline stats through structured training sessions.',
    icon: '🏋️',
    href: '/training',
    paintingGradient:
      'linear-gradient(160deg, rgba(55,30,100,0.85) 0%, rgba(35,18,70,0.95) 60%, rgba(5,13,26,0.98) 100%)',
    backgroundImage: '/images/bg-stable.webp',
    backgroundPosition: '50% 45%',
  },
  {
    id: 'farrier',
    name: 'Farrier',
    description: 'Keep hooves trimmed and shod. Neglected hooves reduce performance.',
    icon: '🔨',
    href: '/farrier',
    paintingGradient:
      'linear-gradient(160deg, rgba(92,52,8,0.85) 0%, rgba(64,36,5,0.95) 60%, rgba(5,13,26,0.98) 100%)',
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
    paintingGradient:
      'linear-gradient(160deg, rgba(80,45,10,0.85) 0%, rgba(55,30,5,0.95) 60%, rgba(5,13,26,0.98) 100%)',
    backgroundImage: '/assets/art/farrier.webp',
    backgroundPosition: '50% 45%',
  },
  {
    id: 'premium-shop',
    name: 'Premium Shop',
    description: 'Rare finds and limited-edition goods for your stable.',
    icon: '💎',
    href: '/premium-shop',
    paintingGradient:
      'linear-gradient(160deg, rgba(90,60,12,0.85) 0%, rgba(60,40,8,0.95) 60%, rgba(5,13,26,0.98) 100%)',
  },
];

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
