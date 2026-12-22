/**
 * StaffSeasonalParades: the Parades of a month's theme (Equoria-ni6lx; owner rulings
 * Q-DESK-968 B, 524, 801). The Head Admin says how many (one line for each Parade), which
 * disciplines and the one entry fee; the game opens them on the 1st of the month once the
 * theme is published, and pays all of the fees out to the top three horses.
 *
 * Part of the theme's own form, so they are saved with the theme. The game suggests no
 * number, discipline or fee. Once they have opened they are shown read-only.
 */

import React from 'react';
import { Button } from '@/components/ui/button';
import { FormField, NumberInput, Select } from '@/components/ui/form';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import { monthWords } from './seasonalWords';

const maxEntryFee = 100_000;
const disciplineOptions = DISCIPLINES.map((d) => ({ value: d.name, label: d.name }));

function feeValid(entryFee: number | string): boolean {
  const fee = Number(entryFee);
  return entryFee !== '' && Number.isInteger(fee) && fee >= 0 && fee <= maxEntryFee;
}

/** Whether the set can be saved: none at all, or a discipline for each and a fee. */
export function paradesReady(disciplines: string[], entryFee: number | string): boolean {
  return disciplines.length === 0 || (disciplines.every(Boolean) && feeValid(entryFee));
}

export interface StaffSeasonalParadesProps {
  monthKey: string;
  /** One discipline for each Parade; empty text while none is chosen. */
  disciplines: string[];
  entryFee: number | string;
  onDisciplines: (disciplines: string[]) => void;
  onEntryFee: (entryFee: number | string) => void;
  monthStarted: boolean;
  published: boolean;
  opened: boolean;
}

export function StaffSeasonalParades({
  monthKey,
  disciplines,
  entryFee,
  onDisciplines,
  onEntryFee,
  monthStarted,
  published,
  opened,
}: StaffSeasonalParadesProps) {
  if (opened) {
    return (
      <div className="staff-seasonal__stack staff-seasonal__stack--snug">
        <p className="staff-seasonal__note">
          The Parades of {monthWords(monthKey)} have opened, so they can no longer be changed.
        </p>
        <ul aria-label="Parades" className="staff-seasonal__list staff-seasonal__list--bullets">
          {disciplines.map((discipline, index) => (
            <li key={index}>{discipline}</li>
          ))}
        </ul>
        <p className="staff-seasonal__text">Entry fee: {Number(entryFee).toLocaleString()} EQ</p>
      </div>
    );
  }

  let when = 'The game opens them on the 1st of the month, once the theme is published.';
  if (monthStarted) {
    when = published
      ? 'This month has started, so they open as soon as you save them.'
      : 'This month has started, so they open as soon as the theme is published.';
  }

  return (
    <fieldset className="staff-seasonal__stack staff-seasonal__stack--roomy">
      <legend className="staff-seasonal__text">Parades of {monthWords(monthKey)}</legend>
      <p className="staff-seasonal__note">
        {when} All of the entry fees are paid out to the top three horses. Once the Parades are
        open, they cannot be changed.
      </p>
      {disciplines.length === 0 && (
        <p className="staff-seasonal__note">No Parades are set for this month.</p>
      )}
      {disciplines.map((discipline, index) => (
        <div key={index} className="staff-seasonal__parade">
          <FormField label={`Parade ${index + 1} discipline`}>
            {(field) => (
              <Select
                {...field}
                value={discipline}
                placeholder="Choose a discipline"
                options={disciplineOptions}
                onChange={(e) =>
                  onDisciplines(disciplines.map((one, at) => (at === index ? e.target.value : one)))
                }
              />
            )}
          </FormField>
          <Button
            variant="secondary"
            aria-label={`Remove Parade ${index + 1}`}
            onClick={() => onDisciplines(disciplines.filter((_, at) => at !== index))}
          >
            Remove
          </Button>
        </div>
      ))}
      <div>
        <Button variant="secondary" onClick={() => onDisciplines([...disciplines, ''])}>
          Add a Parade
        </Button>
      </div>
      {disciplines.length > 0 && (
        <FormField
          label="Entry fee for each Parade (EQ)"
          description="A whole number from 0 to 100,000."
          error={
            entryFee !== '' && !feeValid(entryFee)
              ? 'Enter a whole number from 0 to 100,000.'
              : null
          }
        >
          {(field) => (
            <NumberInput
              {...field}
              min={0}
              max={maxEntryFee}
              value={entryFee}
              onChange={onEntryFee}
            />
          )}
        </FormField>
      )}
    </fieldset>
  );
}

export default StaffSeasonalParades;
