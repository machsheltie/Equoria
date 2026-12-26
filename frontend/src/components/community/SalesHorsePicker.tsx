/**
 * "Show one of your horses" in a new Horse Sales post (Equoria-m2jpv.2, owner ruling
 * Q-DESK-910 A): the player's own horses that are for sale or at stud, and the chosen one
 * as readers will see it. Mount it only while the composer is open in Horse Sales:
 * useHorses reads the whole stable. Posting without a horse always works.
 */

import React, { useEffect } from 'react';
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

interface SalesHorsePickerProps {
  value: number | null;
  onChange: (_horseId: number | null) => void;
}

export const SalesHorsePicker: React.FC<SalesHorsePickerProps> = ({ value, onChange }) => {
  const { data: horses, isFetching, refetch } = useHorses();

  const offered = (horses ?? [])
    .map((horse) => ({ horse, terms: listingTermsOf(horse) }))
    .filter(({ terms }) => terms.sale || terms.stud)
    .sort((a, b) => a.horse.name.localeCompare(b.horse.name) || a.horse.id - b.horse.id);
  const chosen = offered.find(({ horse }) => horse.id === value);

  // The stable was read again and the chosen horse is not offered any more.
  const choiceGone = horses !== undefined && value !== null && !chosen;
  useEffect(() => {
    if (choiceGone) onChange(null);
  }, [choiceGone, onChange]);

  if (!horses && !isFetching) {
    return (
      <div className="sales-horse-picker" role="group" aria-label={label}>
        <InlineError message="Your horses could not be loaded." />
        <Button type="button" variant="secondary" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  if (horses && offered.length === 0) {
    return (
      <div className="sales-horse-picker" role="group" aria-label={label}>
        <p className="sales-horse-picker__empty">
          None of your horses is for sale or at stud. List one from its page, then you can show it
          here.
        </p>
        <Link to="/stable" className="sales-horse__link">
          Go to your stable
        </Link>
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
