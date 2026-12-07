/**
 * BreedingSpecialistPage — World > Breeding Specialist (owner ruling 2026-12-07,
 * BF-02-WORLD-DESTINATIONS; Equoria-rouwz, Equoria-em7s3).
 *
 * Modeled on VeterinarianPage: PageHero with World breadcrumb, a centered
 * service panel (honest "Coming soon" until specialist consultation services
 * are designed and priced by the owner — no invented fees or fake bookings),
 * and an "About the Breeding Specialist" aside panel linking to the Stable
 * (where breeding takes place) and the Vet Clinic (where color genetics panels
 * are run).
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
        subtitle="Breeding consultations, mare readiness guidance, and lineage care for your stable"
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

      <PageContainer variant="wide" padded={false} className="pt-1 pb-8">
        <Surface variant="panel" data-testid="breeding-specialist-services">
          <EmptyState
            variant="unavailable"
            icon={<HeartHandshake className="w-8 h-8" aria-hidden="true" />}
            title="Specialist services coming soon"
            description="In-clinic breeding consultations are opening soon. You can breed eligible mares and stallions right now from your Stable."
            primaryAction={{ label: 'Go to Stable', onClick: () => navigate('/stable') }}
          />
        </Surface>

        <Surface variant="panel" as="aside" className="mt-10 text-sm text-[var(--text-muted)]">
          <h3 className="font-semibold text-[var(--text-primary)] mb-2">
            About the Breeding Specialist
          </h3>
          <ul className="space-y-1 list-disc list-inside">
            <li>Mares and stallions may breed between ages 3 and 20</li>
            <li>A mare observes a 7-day rest cooldown after foaling before she can breed again</li>
            <li>Both horses must be in Fair health or better to breed</li>
            <li>
              Color genetics testing is handled at the{' '}
              <Link to="/vet" className="text-role-link underline">
                Vet Clinic
              </Link>
            </li>
            <li>
              Manage mare pairings and stud listings directly from your{' '}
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
