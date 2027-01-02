/**
 * ClubParadeForm (Equoria-ni6lx)
 *
 * A club's president opens a Parade for the club (Q-DESK-1003, 1008, 1011). Owner rulings:
 * Q-DESK-487 (only the game's seasonal events and clubs make Parades), Q-DESK-800 and
 * Q-DESK-802 (the club's own EQ pays a fixed prize), Q-DESK-801 (fee and prize can
 * never change and nobody at the club can call it off), Q-DESK-527 (any player may
 * enter), and Q-DESK-1065 (a Parade is open to every horse, so no level is chosen).
 * The president sets only the name, discipline and entry fee.
 *
 * The prize is the club's regular show prize. The number is shown only so the president
 * knows what the club pays; the server decides it and ignores anything sent. It sits on
 * the button, and the form simply closes once the Parade is open: no receipt (owner
 * ruling 2026-10-26, just a game).
 */

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { InlineError } from '@/components/ui/state';
import { FormField, Input, NumberInput, Select } from '@/components/ui/form';
import { actionMessageFor, type ActionCodeCopy, type ActionCopy } from '@/lib/http/actionMessage';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import { showNameMaxLength } from '@/constants/showTextLimits';
import { clubParadeKey, isOpeningClubParade, useCreateClubParade } from '@/hooks/api/useClubs';
import { useMutationCacheNow } from '@/hooks/api/useMutatingNow';
import { useUnseenRefusal, useUnseenSuccess } from '@/hooks/api/useUnseenSuccess';
import type { ClubMembership } from '@/lib/api-client';
import type { ClubParadeInput } from '@/lib/api/clubs';

/** The EQ the club pays out as the Parade's prize (Q-DESK-800: a regular club show). */
const clubParadePrize = 1_000;
const maxEntryFee = 100_000;

const paradeRefused: ActionCopy = {
  403: 'Only the club’s president can open a Parade.',
  404: 'That club can’t be found any more.',
};

const paradeRefusedByCode: ActionCodeCopy = {
  notClubPresident: 'Only the club’s president can open a Parade.',
  clubTreasuryShort:
    'The club doesn’t have enough EQ for the prize right now. It can try again after the club’s next weekly pay.',
  clubWeeklyShowLimitReached:
    'The club has already opened ten shows this week. Try again next week.',
  showNameTaken: 'A show with that name already exists. Choose another name.',
  invalidClubShow: 'Check the name, discipline and entry fee, then try again.',
};

interface ClubParadeFormProps {
  membership: ClubMembership;
  onClose: () => void;
}

export const ClubParadeForm: React.FC<ClubParadeFormProps> = ({ membership, onClose }) => {
  const createParade = useCreateClubParade();
  const queryClient = useQueryClient();
  // Equoria-4ixyu.6: this club's Parade, read from the cache, so a reopened form shows it.
  const opening = useMutationCacheNow((client) => isOpeningClubParade(client, membership.club.id));
  // This club's Parade opened while no form was there to hear it: said here, not offered again.
  const { unseen, isUnseen, markSeen } = useUnseenSuccess<ClubParadeInput>(clubParadeKey, (sent) =>
    sent.clubId === membership.club.id ? sent.name : null
  );
  // Equoria-6ntwu: from the cache, so a refusal that found no form is said in the next one.
  const { refusal, forget } = useUnseenRefusal<ClubParadeInput>(
    clubParadeKey,
    (sent) => sent.clubId === membership.club.id
  );
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [entryFee, setEntryFee] = useState<number | string>(0);

  const fee = Number(entryFee);
  const feeValid = entryFee !== '' && Number.isInteger(fee) && fee >= 0 && fee <= maxEntryFee;
  const ready = name.trim().length >= 2 && discipline !== '' && feeValid;

  const submit = () => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (!ready || isOpeningClubParade(queryClient, membership.club.id) || isUnseen(name)) return;
    forget();
    createParade.mutate(
      {
        clubId: membership.club.id,
        name: name.trim(),
        discipline,
        entryFee: fee,
      },
      {
        onSuccess: (_made, sent) => {
          markSeen(sent);
          onClose();
        },
      }
    );
  };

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
        The club pays a prize of {clubParadePrize.toLocaleString()} EQ from its own EQ when the
        Parade opens, shared among the top three horses. Once it is open, neither the fee nor the
        prize can change, and the club cannot call it off. Any player can enter, with a horse at any
        level.
      </p>
      <FormField label="Parade name">
        {(fieldProps) => (
          <Input
            {...fieldProps}
            placeholder="Parade name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={showNameMaxLength}
            data-testid="club-parade-name"
          />
        )}
      </FormField>
      <FormField label="Discipline">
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
      <FormField
        label="Entry fee (EQ)"
        description="Between 0 and 100,000. Entry fees go into the club’s EQ."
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
      {unseen.map((parade) => (
        <p key={parade.id} role="status" className="text-sm text-role-secondary">
          <strong>{parade.name}</strong> is open.
        </p>
      ))}
      {refusal && (
        <InlineError message={actionMessageFor(refusal, paradeRefused, paradeRefusedByCode)} />
      )}
      <div className="flex gap-3 justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            createParade.reset();
            markSeen();
            forget();
            onClose();
          }}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!ready || opening || isUnseen(name)}
          onClick={submit}
          data-testid="club-parade-submit"
        >
          {opening ? 'Opening…' : `Open the Parade (${clubParadePrize.toLocaleString()} EQ)`}
        </Button>
      </div>
    </Surface>
  );
};
