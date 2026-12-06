import React from 'react';
import { Link } from 'react-router';
import { GitBranch } from 'lucide-react';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { useHorseOffspring } from '@/hooks/api/useHorses';
import { userMessageFor } from '@/lib/http/userMessage';
import type { Horse } from './HorseDetailPageTypes';
import { useHorseVisitData } from './horseVisitContext';

/** The Offspring section's four states: loading, error with retry, empty, list. */
const HorseOffspringList: React.FC<{ horse: Horse }> = ({ horse }) => {
  // Visitor mode (q205): the offspring come from the visit.
  const visit = useHorseVisitData();
  const own = useHorseOffspring(visit ? 0 : horse.id);
  const offspring = visit
    ? {
        isPending: false as const,
        isError: false as const,
        error: null,
        data: visit.offspring ?? [],
        refetch: own.refetch,
      }
    : own;

  if (offspring.isPending) {
    return <SectionLoading label={`Loading ${horse.name}'s offspring`} minHeight="64px" />;
  }
  if (offspring.isError) {
    return (
      <ErrorState
        title="Couldn't load the offspring"
        message={userMessageFor(offspring.error).message}
        retry={{ label: 'Try Again', onClick: () => void offspring.refetch() }}
        focusOnMount={false}
      />
    );
  }
  if (offspring.data.length === 0) {
    return (
      <p className="fantasy-body text-[var(--text-secondary)] text-sm italic">
        {horse.name} has no foals yet.
      </p>
    );
  }
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2" aria-label={`${horse.name}'s offspring`}>
      {offspring.data.map((foal) => (
        <li key={foal.id}>
          <Link
            to={`/horses/${foal.id}`}
            className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-[var(--gold-primary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <GitBranch className="w-4 h-4" aria-hidden="true" />
            {foal.name}
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default HorseOffspringList;
