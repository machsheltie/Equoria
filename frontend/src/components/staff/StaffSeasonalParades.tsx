/**
 * StaffSeasonalParades: the Head Admin opens a Parade of the current month's event
 * (Equoria-ni6lx; owner rulings Q-DESK-487, Q-DESK-524, Q-DESK-801).
 *
 * Only the game's seasonal events and clubs make Parades. Stacey names each Parade,
 * picks its discipline and sets its entry fee once the month's theme is published; the
 * game then pays out all of the fees to the top three. How many Parades a month has,
 * and when, is hers to decide: each one is opened here, one at a time. Once opened,
 * the fee cannot change and only the owner can cancel it (Q-DESK-801).
 */

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Input, NumberInput, Select } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { isCheckinRequired } from '@/hooks/api/useStaff';
import { useOpenEventParade } from '@/hooks/api/useStaffSeasonal';
import type { ApiError } from '@/lib/http/types';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import { monthWords, seasonalError } from './seasonalWords';

const maxEntryFee = 100_000;
const horseLevels = Array.from({ length: 20 }, (_, i) => i + 1);

const paradeCodes: Record<string, string> = {
  invalidEventParade:
    'Check the name, discipline, level and entry fee. The fee is a whole number from 0 to 100,000.',
  themeNotPublished: 'This month’s theme is not published, so it opens no Parades.',
  showNameTaken: 'A show with that name already exists. Choose another name.',
};

function paradeError(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as ApiError).code : undefined;
  if (typeof code === 'string' && paradeCodes[code]) return paradeCodes[code];
  return seasonalError(error);
}

export function StaffSeasonalParades({
  monthKey,
  onCheckinRequired,
}: {
  monthKey: string;
  onCheckinRequired: () => void;
}) {
  const open = useOpenEventParade();
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [level, setLevel] = useState('');
  const [entryFee, setEntryFee] = useState<number | string>('');
  const [opened, setOpened] = useState<string[]>([]);

  const lapsed = isCheckinRequired(open.error);
  React.useEffect(() => {
    if (lapsed) onCheckinRequired();
  }, [lapsed, onCheckinRequired]);

  const fee = Number(entryFee);
  const feeValid = entryFee !== '' && Number.isInteger(fee) && fee >= 0 && fee <= maxEntryFee;
  const ready = name.trim().length >= 2 && discipline !== '' && feeValid;

  const submit = () => {
    if (!ready || open.isPending) return;
    const paradeName = name.trim();
    open.mutate(
      {
        name: paradeName,
        discipline,
        level: level === '' ? undefined : Number(level),
        entryFee: fee,
      },
      {
        onSuccess: () => {
          setOpened((names) => [...names, paradeName]);
          setName('');
        },
      }
    );
  };

  return (
    <div className="staff-seasonal__stack staff-seasonal__stack--wide">
      <h3 className="type-section-heading">Parades of {monthWords(monthKey)}</h3>
      <p className="staff-seasonal__note">
        Open a Parade for this month’s event. You set the entry fee; the game pays all of the fees
        out to the top three horses. Once it is open, the fee cannot change.
      </p>
      {opened.length > 0 && (
        <ul
          aria-label="Parades opened now"
          className="staff-seasonal__list staff-seasonal__list--bullets"
        >
          {opened.map((paradeName) => (
            <li key={paradeName}>{paradeName} is open.</li>
          ))}
        </ul>
      )}
      <FormField label="Parade name">
        {(field) => (
          <Input
            {...field}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            data-testid="event-parade-name"
          />
        )}
      </FormField>
      <FormField label="Discipline">
        {(field) => (
          <Select
            {...field}
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
            placeholder="Choose a discipline"
            options={DISCIPLINES.map((d) => ({ value: d.name, label: d.name }))}
            data-testid="event-parade-discipline"
          />
        )}
      </FormField>
      <FormField label="Horse level">
        {(field) => (
          <Select
            {...field}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            options={[
              { value: '', label: 'Every level' },
              ...horseLevels.map((n) => ({ value: String(n), label: `Level ${n}` })),
            ]}
            data-testid="event-parade-level"
          />
        )}
      </FormField>
      <FormField
        label="Entry fee (coins)"
        description="A whole number from 0 to 100,000."
        error={entryFee !== '' && !feeValid ? 'Enter a whole number from 0 to 100,000.' : null}
      >
        {(field) => (
          <NumberInput
            {...field}
            min={0}
            max={maxEntryFee}
            value={entryFee}
            onChange={setEntryFee}
            data-testid="event-parade-fee"
          />
        )}
      </FormField>
      <div>
        <Button
          pending={open.isPending}
          disabled={!ready}
          onClick={submit}
          data-testid="event-parade-submit"
        >
          Open this Parade
        </Button>
      </div>
      {open.isError && <InlineError message={paradeError(open.error)} />}
    </div>
  );
}

export default StaffSeasonalParades;
