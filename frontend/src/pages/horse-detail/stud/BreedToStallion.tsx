/**
 * "Breed to <stallion> (<fee>)" and the mare picker (Equoria-q4uem.9).
 *
 * Owner rulings q91/q94 (2026-10-26): the player presses the button, which
 * names the fee, and picks one of her mares from a dropdown. Choosing the mare
 * is the one click; with the arrow keys she only looks, and Enter chooses. Her
 * own stallion or a Public Stud: the mare is in foal at once (7 days). A Private
 * Stud: her request is sent. No confirm page, no foal preview or odds, no
 * before/after balance and no receipt; the result is said in place. q106
 * (Private) and q286 (Public, 2026-10-29): the button is disabled when she
 * cannot afford the fee, which stays on the button; the server refuses it too
 * (insufficientFunds). Her own pair is free.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { InlineError } from '@/components/ui/state';
import { useAuth } from '@/contexts/AuthContext';
import { useHorses } from '@/hooks/api/useHorses';
import {
  studKeys,
  useBreedToStallion,
  type BreedingKind,
  type BreedToStallionVars,
} from '@/hooks/api/useStuds';
import type { ApiError } from '@/lib/api-client';
import { toBreedingHorses } from '@/lib/api/breedingHorse';
import { userMessageFor } from '@/lib/http/userMessage';
import SlateLoading from './SlateLoading';
import { breedButtonLabel, breedingDoneLine, breedingRefusal, mareChoices } from './studBreeding';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

export interface BreedToStallionProps {
  stallion: { id: number; name: string; breed: string | null };
  kind: BreedingKind;
  fee: number;
  /** The stallion owner's name, for the Private request line. */
  ownerName?: string | null;
  /** Shorter words for the button, where the stallion is named beside it. They name the fee too. */
  label?: string;
  /** A page that shows more of the stallion reads him again. */
  onRefused?: (error: ApiError) => void;
  /** The button's look away from the horse page. */
  buttonClass?: string;
}

/** A choice this soon after a key came from the key itself. */
const keyChoiceMs = 100;

const MarePicker: React.FC<{
  selectId: string;
  selectRef: React.Ref<HTMLSelectElement>;
  stallion: BreedToStallionProps['stallion'];
  value: string;
  disabled: boolean;
  onChoose: (damId: number) => void;
}> = ({ selectId, selectRef, stallion, value, disabled, onChoose }) => {
  const horses = useHorses();
  const lastKey = useRef(-Infinity);
  const mayBeOpen = useRef(false);
  const [lookedAt, setLookedAt] = useState('');
  const isLooking = lookedAt !== '';
  if (horses.isPending) return <SlateLoading label="Fetching your mares" />;
  if (horses.isError) {
    return (
      <div className="stud-breed__picker-error">
        <InlineError message={userMessageFor(horses.error).message} />
        <button
          type="button"
          className="horse-page-button horse-page-button--quiet"
          onClick={() => horses.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }
  const choices = mareChoices(toBreedingHorses(horses.data), stallion.breed);
  if (choices.length === 0) {
    return <p className="horse-page-quiet">You have no mares in your stable yet.</p>;
  }
  return (
    <>
      <label htmlFor={selectId} className="horse-page-label">
        Choose one of your mares
      </label>
      <select
        ref={selectRef}
        id={selectId}
        className="horse-page-field"
        value={isLooking ? lookedAt : value}
        disabled={disabled}
        // In a shut list on Windows each arrow press is a new choice at once, so the first one
        // would book a mare nobody chose. A key only looks: it chooses no mare until Enter.
        onPointerDown={() => {
          mayBeOpen.current = true;
        }}
        onKeyDown={(event) => {
          const { key } = event;
          lastKey.current = key === 'Enter' ? -Infinity : performance.now();
          if (event.altKey || key === ' ' || key === 'F4') mayBeOpen.current = true;
          if (key === 'Escape') mayBeOpen.current = false;
          if (key !== 'Enter' || !isLooking) return;
          // Enter in the open list chooses the mare marked there, not the one looked at before.
          // The browser says which with a change; without one, the next Enter chooses.
          if (mayBeOpen.current) {
            mayBeOpen.current = false;
            return;
          }
          event.preventDefault();
          if (event.repeat) return;
          setLookedAt('');
          onChoose(Number(lookedAt));
        }}
        onChange={({ target }) => {
          mayBeOpen.current = false;
          if (performance.now() - lastKey.current < keyChoiceMs) {
            setLookedAt(target.value);
            return;
          }
          setLookedAt('');
          if (target.value) onChoose(Number(target.value));
        }}
      >
        <option value="">Select a mare…</option>
        {choices.map(({ mare, unavailable }) => (
          <option key={mare.id} value={mare.id} disabled={unavailable !== null}>
            {unavailable
              ? `${mare.name} · ${unavailable}`
              : `${mare.name} · ${mare.breedName} · ${mare.age}`}
          </option>
        ))}
      </select>
      {isLooking && !disabled && (
        <p className="horse-page-quiet tack-room__words" role="status">
          Press Enter to choose{' '}
          {choices.find(({ mare }) => String(mare.id) === lookedAt)?.mare.name}.
        </p>
      )}
    </>
  );
};

const BreedToStallion: React.FC<BreedToStallionProps> = ({
  stallion,
  kind,
  fee,
  ownerName,
  label,
  onRefused,
  buttonClass = 'horse-page-button horse-page-button--primary',
}) => {
  const selectId = useId();
  const pickerId = useId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const breed = useBreedToStallion();
  const button = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const result = useRef<HTMLAnchorElement>(null);
  const givesFocusBack = useRef(false);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState('');
  const [done, setDone] = useState<{ damId: number; mareName: string } | null>(null);
  const { data: horses } = useHorses();

  const balance = typeof user?.money === 'number' ? user.money : null;
  const cannotAfford = kind !== 'own' && balance !== null && balance < fee;

  // The list is shut while the answer is awaited, and gone when it is yes: the keyboard's
  // place goes with it. It comes back to the list, or to the mare in foal.
  useEffect(() => {
    if (breed.isPending || !givesFocusBack.current) return;
    givesFocusBack.current = false;
    const held = document.activeElement;
    if (held && held !== document.body) return;
    (select.current ?? result.current ?? button.current)?.focus();
  }, [breed.isPending]);

  const choose = (damId: number) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    const isRunning = queryClient.isMutating({
      mutationKey: studKeys.breed(),
      predicate: ({ state }) =>
        (state.variables as BreedToStallionVars | undefined)?.sireId === stallion.id,
    });
    if (isRunning > 0) return;
    givesFocusBack.current = true;
    setChosen(String(damId));
    const mareName = horses?.find((horse) => horse.id === damId)?.name ?? 'Your mare';
    breed.mutate(
      { kind, sireId: stallion.id, damId, fee },
      {
        onSuccess: () => {
          setDone({ damId, mareName });
          setOpen(false);
          setChosen('');
        },
        onError: onRefused,
      }
    );
  };

  return (
    <div className="stud-breed">
      <button
        ref={button}
        type="button"
        className={buttonClass}
        aria-expanded={open}
        aria-controls={pickerId}
        disabled={cannotAfford || breed.isPending}
        aria-busy={breed.isPending || undefined}
        onClick={() => {
          setOpen((was) => !was);
          setDone(null);
          breed.reset();
        }}
      >
        {label ?? breedButtonLabel(stallion.name, kind, fee)}
      </button>
      {cannotAfford && (
        <p className="horse-page-quiet tack-room__words">
          You need {fee.toLocaleString()} EQ to {kind === 'private' ? 'ask for' : 'breed to'}{' '}
          {stallion.name}.
        </p>
      )}

      {open && (
        <div className="stud-breed__picker" id={pickerId}>
          <MarePicker
            selectId={selectId}
            selectRef={select}
            stallion={stallion}
            value={chosen}
            disabled={breed.isPending}
            onChoose={choose}
          />
          {breed.isPending && (
            <p className="horse-page-quiet tack-room__words" role="status">
              {kind === 'private' ? 'Sending your request…' : 'Breeding…'}
            </p>
          )}
          {breed.isError && (
            <div className="tack-room__refusal">
              <InlineError message={breedingRefusal(breed.error, stallion.name, kind)} />
            </div>
          )}
        </div>
      )}

      {done && (
        <div className="stud-breed__done" role="status">
          <p className="stud-breed__done-line">
            {breedingDoneLine(kind, done.mareName, stallion.name, ownerName ?? null)}
          </p>
          <Link
            ref={result}
            to={`/horses/${done.damId}`}
            className="horse-page-link horse-page-link--standalone"
          >
            Open {done.mareName}
          </Link>
        </div>
      )}
    </div>
  );
};

export default BreedToStallion;
