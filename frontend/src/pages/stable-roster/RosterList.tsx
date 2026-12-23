/**
 * The Roster's list view: one row per horse, opening its page. Narrow screens
 * give the name its own line; see rosterList.css.
 */

import { useId } from 'react';
import { CareChip } from '@/components/common/CareChip';
import { BadHealthLine, badHealthSentence } from '@/components/horse/BadHealthLine';
import { HorsePicture } from '@/components/horse/HorsePicture';
import type { HorseCardData } from '@/lib/api-client';
import type { SimpleHorseStats } from '@/lib/api/types';
import { rosterTrainingWords, type RosterTrainableHorse } from '@/lib/rosterStates';
import { careChipStatus, shodChipStatus } from '@/lib/utils/care-status-utils';
import { trainingMarks, type TrainingMarks } from '@/lib/utils/training-marks';
import './rosterList.css';

const statNames: (keyof SimpleHorseStats)[] = [
  'speed',
  'agility',
  'stamina',
  'precision',
  'strength',
  'intelligence',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];

function topStatOf(horse: HorseCardData) {
  return statNames.reduce(
    (best, stat) => {
      const value = horse[stat] ?? 0;
      return value > best.value ? { label: stat as string, value } : best;
    },
    { label: '', value: 0 }
  );
}

/** The Cooldown column: the wait, Ready, or the Ledger's word for why not. */
function cooldownWords(chip: TrainingMarks['chip'], trainable: RosterTrainableHorse | undefined) {
  if (chip.status === 'warn') return 'On cooldown';
  if (chip.status === 'good') return 'Ready';
  if (chip.status === 'bad') return chip.label;
  // No mark: too young, retired, or not known yet.
  return rosterTrainingWords(trainable) ?? '—';
}

interface RosterListRowProps {
  horse: HorseCardData;
  trainable: RosterTrainableHorse | undefined;
  onOpen: () => void;
}

function RosterListRow({ horse, trainable, onOpen }: RosterListRowProps) {
  const topStat = topStatOf(horse);
  const training = trainingMarks(horse, trainable).chip;
  const badHealth = badHealthSentence(horse);
  const badHealthId = useId();

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-describedby={badHealth ? badHealthId : undefined}
      className="roster-list__row"
    >
      <span className="roster-list__horse">
        <HorsePicture imageUrl={horse.imageUrl} breed={horse.breed} alt="" size="row" />
        <span className="roster-list__name">{horse.name}</span>
      </span>
      <span className="roster-list__stat">
        {topStat.label ? `${topStat.label} ${topStat.value}` : '—'}
      </span>
      <span className="roster-list__care">
        <CareChip label="Fed" status={careChipStatus(horse.lastFedDate, 1, 3)} />
        <CareChip label="Shod" status={shodChipStatus(horse)} />
        <CareChip label={training.label} status={training.status} />
      </span>
      <span className="roster-list__cooldown">{cooldownWords(training, trainable)}</span>
      {badHealth && (
        // Hidden here because the row is described by it: said once, not twice.
        <span className="roster-list__bad-health" aria-hidden="true">
          <BadHealthLine id={badHealthId} sentence={badHealth} />
        </span>
      )}
    </button>
  );
}

export function RosterList({
  horses,
  trainableOf,
  onOpen,
}: {
  horses: HorseCardData[];
  /** The server's training verdict for one horse; undefined while unknown. */
  trainableOf: (_horseId: number) => RosterTrainableHorse | undefined;
  onOpen: (_horseId: number) => void;
}) {
  return (
    <div className="roster-list">
      <div className="roster-list__head">
        <span>Horse</span>
        <span>Top Stat</span>
        <span>Status</span>
        <span>Cooldown</span>
      </div>
      {horses.map((horse) => (
        <RosterListRow
          key={horse.id}
          horse={horse}
          trainable={trainableOf(horse.id)}
          onOpen={() => onOpen(horse.id)}
        />
      ))}
    </div>
  );
}
