import React from 'react';
import { Link } from 'react-router';
import { AlertTriangle, GitBranch } from 'lucide-react';
import { useHorseOffspring } from '@/hooks/api/useHorses';
import { userMessageFor } from '@/lib/http/userMessage';
import type { Horse } from './HorseDetailPageTypes';
import { useHorseVisitData } from './horseVisitContext';
import SlateLoading from './stud/SlateLoading';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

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
    return <SlateLoading label={`Loading ${horse.name}'s offspring`} />;
  }
  if (offspring.isError) {
    return (
      <div className="horse-page-notice horse-page-notice--danger" role="alert">
        <AlertTriangle className="horse-page-notice__mark" aria-hidden="true" />
        <div className="horse-page-notice__body">
          <h3 className="horse-page-notice__title">Couldn&apos;t load the offspring</h3>
          <p className="tack-room__words">{userMessageFor(offspring.error).message}</p>
          <div className="horse-page-actions">
            <button
              type="button"
              className="horse-page-button horse-page-button--quiet"
              onClick={() => void offspring.refetch()}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (offspring.data.length === 0) {
    return <p className="horse-page-quiet">{horse.name} has no foals yet.</p>;
  }
  return (
    <ul className="tack-room__foals" aria-label={`${horse.name}'s offspring`}>
      {offspring.data.map((foal) => (
        <li key={foal.id}>
          <Link
            to={`/horses/${foal.id}`}
            className="horse-page-link horse-page-link--standalone tack-room__foal"
          >
            <GitBranch aria-hidden="true" />
            {foal.name}
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default HorseOffspringList;
