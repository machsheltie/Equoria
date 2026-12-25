/**
 * The horses a trainer can be given, in the assign dialog (Equoria-sriba).
 *
 * A trainer trains any number of horses and a horse has one trainer (owner ruling
 * 2026-12-25, chat-1225-trainers), so each horse says who trains it now: one already
 * with this trainer cannot be picked again, and one with another trainer says that
 * trainer will be replaced.
 */

import React from 'react';
import { Button } from '@/components/ui/button';
import { getBreedName } from '@/lib/utils';
import { trainerHorseNote } from '@/lib/utils/trainerHorseNote';
import type { useHorses } from '@/hooks/api/useHorses';
import type { TrainerAssignmentEntry } from '@/hooks/api/useTrainers';
import '@/styles/trainerHorses.css';

type StableHorse = NonNullable<ReturnType<typeof useHorses>['data']>[number];

interface TrainerHorseChoicesProps {
  trainerId: number;
  horses: StableHorse[];
  assignments: TrainerAssignmentEntry[];
  /** The horse the player came from: listed first. */
  viewedHorseId?: number;
  disabled: boolean;
  onPick: (_horseId: number) => void;
}

const TrainerHorseChoices: React.FC<TrainerHorseChoicesProps> = ({
  trainerId,
  horses,
  assignments,
  viewedHorseId,
  disabled,
  onPick,
}) => {
  const ordered = [
    ...horses.filter((horse) => horse.id === viewedHorseId),
    ...horses.filter((horse) => horse.id !== viewedHorseId),
  ];

  return (
    <>
      {ordered.map((horse) => {
        const note = trainerHorseNote(assignments, horse.id, trainerId);
        return (
          <Button
            key={horse.id}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onPick(horse.id)}
            disabled={disabled || note?.isTheirs}
            className="w-full justify-start text-left h-auto py-3"
          >
            <span className="trainer-horse-choice">
              <span className="trainer-horse-choice__name">{horse.name}</span>
              <span className="trainer-horse-choice__detail">
                {getBreedName(horse.breed)} · Age {horse.age}
              </span>
              {note && <span className="trainer-horse-choice__note">{note.words}</span>}
            </span>
          </Button>
        );
      })}
    </>
  );
};

export default TrainerHorseChoices;
