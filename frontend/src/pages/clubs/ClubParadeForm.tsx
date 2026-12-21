/**
 * ClubParadeForm (Equoria-ni6lx)
 *
 * A club's president or an officer opens a Parade for the club. Owner rulings:
 * Q-DESK-487 (only the game's seasonal events and clubs make Parades), Q-DESK-800 and
 * Q-DESK-802 (the club's own coins pay a fixed prize), Q-DESK-801 (fee and prize can
 * never change and nobody at the club can call it off), Q-DESK-527 (any player may
 * enter). The officer sets only the name, discipline, level and entry fee.
 *
 * The prize is the club's regular show prize. The number is shown only so the officer
 * knows what the club pays; the server decides it and ignores anything sent.
 */

import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { InlineError } from '@/components/ui/state';
import { FormField, Input, NumberInput, Select } from '@/components/ui/form';
import { actionMessageFor, type ActionCodeCopy, type ActionCopy } from '@/lib/http/actionMessage';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import { useCreateClubParade } from '@/hooks/api/useClubs';
import type { ClubMembership } from '@/lib/api-client';

/** The coins the club pays out as the Parade's prize (Q-DESK-800: a regular club show). */
const clubParadePrize = 1_000;
const maxEntryFee = 100_000;
const horseLevels = Array.from({ length: 20 }, (_, i) => i + 1);

const paradeRefused: ActionCopy = {
  403: 'Only the club’s president or an officer can open a Parade.',
  404: 'That club can’t be found any more.',
};

const paradeRefusedByCode: ActionCodeCopy = {
  notClubOfficer: 'Only the club’s president or an officer can open a Parade.',
  clubTreasuryShort:
    'The club doesn’t have enough coins for the prize right now. It can try again after the club’s next weekly pay.',
  clubWeeklyShowLimitReached:
    'The club has already opened ten shows this week. Try again next week.',
  showNameTaken: 'A show with that name already exists. Choose another name.',
  invalidClubShow: 'Check the name, discipline, level and entry fee, then try again.',
};

interface ClubParadeFormProps {
  membership: ClubMembership;
  onClose: () => void;
}

export const ClubParadeForm: React.FC<ClubParadeFormProps> = ({ membership, onClose }) => {
  const createParade = useCreateClubParade();
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [level, setLevel] = useState('');
  const [entryFee, setEntryFee] = useState<number | string>(0);
  const [openedName, setOpenedName] = useState<string | null>(null);

  const fee = Number(entryFee);
  const feeValid = entryFee !== '' && Number.isInteger(fee) && fee >= 0 && fee <= maxEntryFee;
  const ready = name.trim().length >= 2 && discipline !== '' && feeValid;

  const submit = () => {
    if (!ready || createParade.isPending) return;
    const paradeName = name.trim();
    createParade.mutate(
      {
        clubId: membership.club.id,
        name: paradeName,
        discipline,
        level: level === '' ? undefined : Number(level),
        entryFee: fee,
      },
      { onSuccess: () => setOpenedName(paradeName) }
    );
  };

  if (openedName !== null) {
    return (
      <Surface
        variant="panel"
        className="mt-3 space-y-3"
        data-testid={`club-parade-opened-${membership.club.id}`}
      >
        <p role="status" className="text-sm text-role-primary">
          <span className="font-semibold">{openedName}</span> is open. {membership.club.name} has
          set aside {clubParadePrize.toLocaleString()} coins for its prize, and the Parade runs in
          seven days.
        </p>
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </Surface>
    );
  }

  return (
    <Surface
      variant="panel"
      className="mt-3 space-y-3"
      data-testid={`club-parade-form-${membership.club.id}`}
    >
      <h3 className="text-sm font-semibold text-role-secondary flex items-center gap-2">
        <Sparkles className="w-4 h-4" aria-hidden="true" />A Parade for {membership.club.name}
      </h3>
      <p className="text-xs text-role-muted">
        The club pays a prize of {clubParadePrize.toLocaleString()} coins from its own coins when
        the Parade opens, shared among the top three horses. Once it is open, neither the fee nor
        the prize can change, and the club cannot call it off. Any player can enter.
      </p>
      <FormField label="Parade name">
        {(fieldProps) => (
          <Input
            {...fieldProps}
            placeholder="Parade name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            data-testid="club-parade-name"
          />
        )}
      </FormField>
      <div className="flex gap-2">
        <FormField label="Discipline" className="flex-1">
          {(fieldProps) => (
            <Select
              {...fieldProps}
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
              placeholder="Choose a discipline"
              options={DISCIPLINES.map((d) => ({ value: d.name, label: d.name }))}
              data-testid="club-parade-discipline"
            />
          )}
        </FormField>
        <FormField label="Horse level" className="flex-1">
          {(fieldProps) => (
            <Select
              {...fieldProps}
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              options={[
                { value: '', label: 'Every level' },
                ...horseLevels.map((n) => ({ value: String(n), label: `Level ${n}` })),
              ]}
              data-testid="club-parade-level"
            />
          )}
        </FormField>
      </div>
      <FormField
        label="Entry fee (coins)"
        description="Between 0 and 100,000. Entry fees go into the club’s coins."
        error={entryFee !== '' && !feeValid ? 'Enter a whole number from 0 to 100,000.' : null}
      >
        {(fieldProps) => (
          <NumberInput
            {...fieldProps}
            min={0}
            max={maxEntryFee}
            value={entryFee}
            onChange={setEntryFee}
            data-testid="club-parade-fee"
          />
        )}
      </FormField>
      {createParade.isError && (
        <InlineError
          message={actionMessageFor(createParade.error, paradeRefused, paradeRefusedByCode)}
        />
      )}
      <div className="flex gap-3 justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            createParade.reset();
            onClose();
          }}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!ready || createParade.isPending}
          onClick={submit}
          data-testid="club-parade-submit"
        >
          {createParade.isPending ? 'Opening…' : 'Open the Parade'}
        </Button>
      </div>
    </Surface>
  );
};
