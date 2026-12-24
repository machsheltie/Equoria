/**
 * StaffClubs: the Owner creates a club (Equoria-nsgsk, owner ruling chat-1224-club-founding,
 * 2026-12-24: "No members can found clubs. They should be created by me only.").
 *
 * The office shows this area only to the account that holds `clubs.create`, and the server refuses
 * everyone else. The club opens with no members and no president: players join it from the Clubs
 * page, and its first monthly vote seats its president.
 */

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Input, Select, Textarea } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import {
  clubCategoryMaxLength,
  clubDescriptionMaxLength,
  clubNameMaxLength,
} from '@/constants/clubTextLimits';
import { isCheckinRequired } from '@/hooks/api/useStaff';
import { useCreateStaffClub } from '@/hooks/api/useStaffContent';
import type { ClubType } from '@/lib/api/clubs';
import type { NewClubInput } from '@/lib/api/staffContent';
import { staffErrorMessage } from './staffMessages';
import StaffSection from './StaffSection';

const refusals = {
  400: 'Check the name, type, category and description.',
  409: 'A club with that name already exists. Choose another name.',
};

const clubTypeOptions = [
  { value: 'discipline', label: 'Discipline' },
  { value: 'breed', label: 'Breed' },
];

const blank: NewClubInput = { name: '', type: 'discipline', category: '', description: '' };

export interface StaffClubsProps {
  onCheckinRequired: () => void;
}

export function StaffClubs({ onCheckinRequired }: StaffClubsProps) {
  const create = useCreateStaffClub();
  const [club, setClub] = useState(blank);
  const change = (part: Partial<NewClubInput>) => setClub((current) => ({ ...current, ...part }));

  const lapsed = isCheckinRequired(create.error);
  useEffect(() => {
    if (lapsed) {
      onCheckinRequired();
    }
  }, [lapsed, onCheckinRequired]);

  const texts = {
    name: club.name.trim(),
    category: club.category.trim(),
    description: club.description.trim(),
  };
  const ready = texts.name !== '' && texts.category !== '' && texts.description !== '';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || create.isPending) return;
    // What was typed stays until the server has the club.
    create.mutate({ ...texts, type: club.type }, { onSuccess: () => setClub(blank) });
  };

  return (
    <StaffSection
      title="Clubs"
      intro="Only you can create a club. It opens with no members, and its members elect its president."
    >
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-3" noValidate>
        <FormField label="Club name">
          {(field) => (
            <Input
              {...field}
              value={club.name}
              onChange={(event) => change({ name: event.target.value })}
              maxLength={clubNameMaxLength}
              autoComplete="off"
            />
          )}
        </FormField>
        <div className="flex flex-wrap gap-3">
          <FormField label="Type" className="min-w-0 flex-1">
            {(field) => (
              <Select
                {...field}
                value={club.type}
                onChange={(event) => change({ type: event.target.value as ClubType })}
                options={clubTypeOptions}
              />
            )}
          </FormField>
          <FormField label="Category" className="min-w-0 flex-1">
            {(field) => (
              <Input
                {...field}
                placeholder={club.type === 'breed' ? 'Morgan' : 'Dressage'}
                value={club.category}
                onChange={(event) => change({ category: event.target.value })}
                maxLength={clubCategoryMaxLength}
                autoComplete="off"
              />
            )}
          </FormField>
        </div>
        <FormField label="Description">
          {(field) => (
            <Textarea
              {...field}
              rows={3}
              value={club.description}
              onChange={(event) => change({ description: event.target.value })}
              maxLength={clubDescriptionMaxLength}
            />
          )}
        </FormField>
        <div>
          <Button type="submit" variant="secondary" pending={create.isPending} disabled={!ready}>
            Create club
          </Button>
        </div>
        {create.isError && <InlineError message={staffErrorMessage(create.error, refusals)} />}
        {create.isSuccess && (
          <p role="status" className="break-words text-sm text-[var(--text-primary)]">
            {create.data.club.name} is open. Players can join it now, and its first President vote
            opens on the next 1st of the month.
          </p>
        )}
      </form>
    </StaffSection>
  );
}

export default StaffClubs;
