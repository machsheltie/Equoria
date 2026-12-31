/** One horse in the Training Grounds list (Equoria-dcpyc.11). */

import type { TrainingListHorse } from '@/lib/api/trainingGrounds';
import { HorseArch } from '@/pages/stable/horseArch';
import { ignoreHeldEnter } from './heldEnter';
import { ageWords, readyWords } from './words';

/** The words at the right of a row: its entered shows, or why it cannot train. */
function RowEnd({ horse }: { horse: TrainingListHorse }) {
  if (horse.reasonKind === null) {
    if (horse.entered.length === 0) return <span>No entries</span>;
    return horse.entered.map((discipline) => <span key={discipline}>{discipline}</span>);
  }
  if (horse.reasonKind === 'trained') {
    return <span>{horse.nextEligibleAt ? readyWords(horse.nextEligibleAt) : 'Trained'}</span>;
  }
  if (horse.reasonKind === 'noTrainer') return <span>No trainer</span>;
  if (horse.reasonKind === 'badHealth') return <span>Bad health</span>;
  return <span>{horse.reason}</span>;
}

interface HorseLineProps {
  horse: TrainingListHorse;
  selected: boolean;
  onPick: (_horse: TrainingListHorse) => void;
  /** The first-visit tour rings this row. */
  tourTarget?: boolean;
}

export function HorseLine({ horse, selected, onPick, tourTarget }: HorseLineProps) {
  return (
    <button
      type="button"
      className="tg-line"
      aria-pressed={selected}
      data-horse={horse.id}
      data-onboarding-target={tourTarget ? 'training-start-button' : undefined}
      onKeyDown={ignoreHeldEnter}
      onClick={() => onPick(horse)}
    >
      <HorseArch horse={horse} className="tg-line__arch" />
      <span className="tg-line__who">
        <span className="tg-line__name">{horse.name}</span>
        <span className="tg-line__about">
          {[horse.breed, ageWords(horse.ageYears, 'yr')].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="tg-line__end">
        <RowEnd horse={horse} />
      </span>
    </button>
  );
}
