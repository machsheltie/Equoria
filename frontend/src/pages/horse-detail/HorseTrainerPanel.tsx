/**
 * HorseTrainerPanel — the trainer assigned to this horse (Equoria-r8a6h, owner
 * ruling 2026-10-23). Shows the trainer's name, personality and per-session fee,
 * or a way to assign one. The fee is charged once per weekly session; nothing
 * about trainer fit is shown (it is "Coming soon"). Equoria-mz0at.9: the horse
 * page's shared authored look. Equoria-iuh05: a horse too old to train is
 * offered no trainer. Equoria-6ylxn.3: `feeOnly` (a refused press named another
 * fee) means what was read here is old, so none of it is shown until it is read
 * again.
 */

import React from 'react';
import { Link } from 'react-router';
import Currency from '@/components/ui/Currency';
import TrainerPersonalityBadge from '@/components/trainer/TrainerPersonalityBadge';
import { useHorseTrainer } from '@/hooks/api/useTrainers';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import '@/styles/horsePage.css';
import '@/styles/horseTraining.css';

const HorseTrainerPanel: React.FC<{ horseId: number; age?: number }> = ({ horseId, age }) => {
  const { assignment, fee, feeOnly, isLoading, isFetching, isError } = useHorseTrainer(horseId);

  return (
    <div className="horse-page-section" data-testid="horse-trainer-panel">
      <p className="horse-page-label">Trainer</p>
      {isLoading || (feeOnly && isFetching) ? (
        <p className="horse-page-quiet">Loading trainer…</p>
      ) : isError || feeOnly ? (
        <p className="horse-page-quiet">The trainer could not be loaded right now.</p>
      ) : assignment ? (
        <div className="horse-training__trainer">
          <Link
            to={`/trainers/${assignment.trainerId}`}
            className="horse-page-link horse-page-link--standalone"
            data-testid="horse-trainer-link"
          >
            {assignment.trainerName}
          </Link>
          <TrainerPersonalityBadge personality={assignment.trainerPersonality} size="sm" />
          {!isTooOldToTrain(age) && (
            <span className="horse-page-quiet">
              <Currency amount={fee} /> per session
            </span>
          )}
        </div>
      ) : (
        <p className="horse-page-text">
          No trainer assigned.{' '}
          {!isTooOldToTrain(age) && !isTooYoungToTrain(age) && (
            <Link to={`/trainers?horseId=${horseId}`} className="horse-page-link">
              Assign Trainer
            </Link>
          )}
        </p>
      )}
    </div>
  );
};

export default HorseTrainerPanel;
