/**
 * "Show one of your horses" in a new Horse Sales post (Equoria-m2jpv.2, owner ruling
 * Q-DESK-910 A): the player's own horses that are for sale or at stud, and the chosen one
 * as readers will see it. Mount it only while the composer is open in Horse Sales:
 * useHorses reads the whole stable. Posting without a horse always works.
 *
 * The words already typed live in the composer, not here, so nothing in the picker may
 * lead away from the page while there are any (`offerStableLink`).
 */

import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { FormField, Select } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { HorsePicture } from '@/components/horse/HorsePicture';
import { useHorses } from '@/hooks/api/useHorses';
import { getBreedName } from '@/lib/utils';
import { listingTermsOf, type HorseTerms } from '@/lib/utils/horseListing';
import { salesHorseFacts, SalesHorseTerms } from './SalesHorseCard';
import '@/styles/salesHorse.css';

const label = 'Show one of your horses (optional)';

function offerWords({ sale, stud }: HorseTerms): string {
  if (sale && stud) return 'for sale and at stud';
  return sale ? 'for sale' : 'at stud';
}

/** The chosen horse stopped being listed: the player was told, then had a post held back. */
export type HorseGone = 'told' | 'held';

const goneWords: Record<HorseGone, string> = {
  told: 'The horse you chose is not for sale or at stud any more, so no horse is chosen.',
  held: 'Not posted yet: your horse is no longer listed, so press Post Thread again to post without it.',
};

interface SalesHorsePickerProps {
  value: number | null;
  onChange: (_horseId: number | null) => void;
  gone: HorseGone | null;
  onChoiceGone: () => void;
  offerStableLink: boolean;
}

export const SalesHorsePicker: React.FC<SalesHorsePickerProps> = ({
  value,
  onChange,
  gone,
  onChoiceGone,
  offerStableLink,
}) => {
  const { data: horses, isFetching, errorUpdateCount, refetch } = useHorses();
  const selectRef = useRef<HTMLSelectElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const retried = useRef(false);

  const offered = (horses ?? [])
    .map((horse) => ({ horse, terms: listingTermsOf(horse) }))
    .filter(({ terms }) => terms.sale || terms.stud)
    .sort((a, b) => a.horse.name.localeCompare(b.horse.name) || a.horse.id - b.horse.id);
  const chosen = offered.find(({ horse }) => horse.id === value);

  // The stable was read again and the chosen horse is not offered any more.
  const choiceGone = horses !== undefined && value !== null && !chosen;
  useEffect(() => {
    if (choiceGone) onChoiceGone();
  }, [choiceGone, onChoiceGone]);

  // "Try again" goes away once the list arrives: hand its focus to what replaced it,
  // unless the player has moved on to something else.
  const loaded = horses !== undefined;
  useEffect(() => {
    if (!loaded || !retried.current) return;
    retried.current = false;
    if (document.activeElement === document.body) {
      (selectRef.current ?? emptyRef.current)?.focus();
    }
  }, [loaded]);

  // A read after a failed one starts with no error, so ask whether one has ever failed:
  // the button has to stay where it is while it retries.
  if (!horses && (!isFetching || errorUpdateCount > 0)) {
    return (
      <div className="sales-horse-picker" role="group" aria-label={label}>
        <InlineError message="Your horses could not be loaded." />
        {/* aria-disabled, not disabled: a disabled button drops keyboard focus. */}
        <Button
          type="button"
          variant="secondary"
          aria-disabled={isFetching}
          onClick={() => {
            if (isFetching) return;
            retried.current = true;
            refetch();
          }}
        >
          {isFetching ? 'Trying again…' : 'Try again'}
        </Button>
      </div>
    );
  }

  const goneNotice = gone && (
    <InlineError message={goneWords[gone]} className="sales-horse-picker__gone" />
  );

  if (horses && offered.length === 0) {
    return (
      <div
        ref={emptyRef}
        tabIndex={-1}
        className="sales-horse-picker"
        role="group"
        aria-label={label}
      >
        {goneNotice}
        <p className="sales-horse-picker__empty">
          None of your horses is for sale or at stud. List one from its page, then you can show it
          here.
        </p>
        {offerStableLink && (
          <Link to="/stable" className="sales-horse__link">
            Go to your stable
          </Link>
        )}
      </div>
    );
  }

  const nameOf = ({ id, name }: { id: number; name: string }) =>
    offered.some(({ horse }) => horse.name === name && horse.id !== id) ? `${name} #${id}` : name;

  return (
    <div>
      <FormField label={label}>
        {(fieldProps) => (
          <Select
            {...fieldProps}
            ref={selectRef}
            className="sales-horse-picker__select"
            value={chosen?.horse.id ?? ''}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
            disabled={!horses}
            aria-busy={!horses}
          >
            <option value="">{horses ? 'No horse' : 'Looking in your stable…'}</option>
            {offered.map(({ horse, terms }) => (
              <option key={horse.id} value={horse.id}>
                {nameOf(horse)}: {offerWords(terms)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      {goneNotice}
      {chosen && (
        <div className="sales-horse-chosen" data-testid="chosen-sales-horse">
          <HorsePicture
            imageUrl={chosen.horse.imageUrl}
            breed={chosen.horse.breed}
            alt=""
            className="sales-horse-chosen__picture"
          />
          <div className="sales-horse__words">
            <p className="sales-horse-chosen__name">{chosen.horse.name}</p>
            <p className="sales-horse__facts">
              {salesHorseFacts({
                breed: getBreedName(chosen.horse.breed),
                age: chosen.horse.age,
                sex: chosen.horse.sex,
                color: chosen.horse.phenotype?.colorName,
              })}
            </p>
          </div>
          <SalesHorseTerms {...chosen.terms} />
        </div>
      )}
    </div>
  );
};
