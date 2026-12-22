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
import { careChipStatus, trainingCooldownChip } from '@/lib/utils/care-status-utils';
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

function RosterListRow({ horse, onOpen }: { horse: HorseCardData; onOpen: () => void }) {
  const topStat = topStatOf(horse);
  const cooldown = trainingCooldownChip(horse.trainingCooldown);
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
        <CareChip label="Shod" status={careChipStatus(horse.lastShod, 7, 14)} />
        <CareChip label={cooldown.label} status={cooldown.status} />
      </span>
      <span className="roster-list__cooldown">
        {cooldown.status === 'warn' ? 'On cooldown' : 'Ready'}
      </span>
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
  onOpen,
}: {
  horses: HorseCardData[];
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
        <RosterListRow key={horse.id} horse={horse} onOpen={() => onOpen(horse.id)} />
      ))}
    </div>
  );
}
