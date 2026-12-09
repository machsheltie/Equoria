/**
 * BreedingSpecialistPage — World > Breeding Specialist (owner ruling 2026-12-07,
 * BF-02-WORLD-DESTINATIONS; Equoria-rouwz).
 *
 * Laid out like VeterinarianPage: PageHero with World breadcrumb, a centered
 * service panel and an aside. The office is not open yet. The owner ruled
 * (Q-DESK-472..476) that the Breeding Specialist is a job premium players offer,
 * that it returns a report on a chosen mare and stallion and never creates a
 * breeding, and that its services, prices and screens are designed later with
 * that player job (Equoria-omqzc, World page Equoria-7w8nw). So this page
 * promises only the report and sends players to where breeding happens today:
 * no game-run services, no fees, no odds.
 *
 * The aside's breeding rules mirror backend/modules/horses/services/
 * breedingPairRules.mjs (ages 3-20, dam rests 7 days after foaling, neither
 * horse in Bad health).
 */

import React from 'react';
import { Link, useNavigate } from 'react-router';
import { HeartHandshake } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import EmptyState from '@/components/ui/EmptyState';

const BreedingSpecialistPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen" data-testid="breeding-specialist-page">
      <PageHero
        title="Breeding Specialist"
        subtitle="Reports on the mare and stallion you have in mind"
        icon={<HeartHandshake className="w-7 h-7 text-[var(--gold-400)]" />}
      >
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-sm text-[var(--text-secondary)]"
        >
          <Link to="/world" className="hover:text-[var(--text-primary)] transition-colors">
            World
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[var(--text-primary)]">Breeding Specialist</span>
        </nav>
      </PageHero>

      <PageContainer variant="content" padded={false} className="pt-1 pb-4">
        <Surface variant="panel">
          <img
            src="/images/breedingspecialiststaff.webp"
            alt="Breeding Specialist office, with the specialist at work behind the counter"
            className="w-full h-auto rounded-[var(--radius-md)]"
          />
        </Surface>
      </PageContainer>

      <PageContainer variant="wide" padded={false} className="pb-8">
        <Surface variant="panel" data-testid="breeding-specialist-services">
          <EmptyState
            variant="unavailable"
            icon={<HeartHandshake className="w-8 h-8" aria-hidden="true" />}
            title="Not open yet"
            description="The Breeding Specialist's office has not opened its doors. Until it does, you can pair your mares and stallions from your Stable."
            primaryAction={{ label: 'Go to Stable', onClick: () => navigate('/stable') }}
          />
        </Surface>

        <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
          <h3 className="font-semibold text-[var(--text-primary)] mb-2">Breeding in your Stable</h3>
          <ul className="space-y-1 list-disc list-inside">
            <li>Mares and stallions may breed between ages 3 and 20</li>
            <li>A mare rests for 7 days after foaling before she can breed again</li>
            <li>Both horses must be in Fair health or better to breed</li>
            <li>
              Color genetics testing is handled at the{' '}
              <Link to="/vet" className="text-role-link underline">
                Vet Clinic
              </Link>
            </li>
            <li>
              Choose your pairings from your{' '}
              <Link to="/stable" className="text-role-link underline">
                Stable
              </Link>
            </li>
          </ul>
        </Surface>
      </PageContainer>
    </div>
  );
};

export default BreedingSpecialistPage;
