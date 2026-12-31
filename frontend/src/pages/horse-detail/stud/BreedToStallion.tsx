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

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Told, useToldPlace } from '@/components/common/Told';
import { InlineError } from '@/components/ui/state';
import { useAuth } from '@/contexts/AuthContext';
import { useHorses } from '@/hooks/api/useHorses';
import { useFreshPress } from '@/hooks/useFreshPress';
import {
  lastBooking,
  lastBookingPress,
  useBookingToTell,
  useBreedToStallion,
  type BreedingKind,
} from '@/hooks/api/useStuds';
import type { ApiError } from '@/lib/api-client';
import { toBreedingHorses } from '@/lib/api/breedingHorse';
import { userMessageFor } from '@/lib/http/userMessage';
import SlateLoading from './SlateLoading';
import {
  breedButtonLabel,
  breedingDoneLine,
  breedingRefusal,
  mareChoices,
  termsChangedLine,
} from './studBreeding';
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
  onRefused?: (error: ApiError, press: number) => void;
  /** The button's look away from the horse page. */
  buttonClass?: string;
  /** He cannot be booked here any more: only what became of a booking is said. */
  isAnswerOnly?: boolean;
  /**
   * Runs with the press whose answer this part tells. What the page itself says of that
   * answer, it says only then: another part may be the one that tells it.
   */
  onTold?: (press: number) => void;
  /** The page says itself that he left stud, so a 404 is not told a second time. */
  isLeftStudSaid?: boolean;
}

/** A choice this soon after a key came from the key itself. */
const keyChoiceMs = 100;

const arrowKeys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];

/**
 * Safari remembers the last mare chosen and says nothing when she is chosen again. Setting the
 * list from code does not change what it remembers; getting the focus does. So the list gets
 * the focus while it stands on no option at all, and then shows its mare again. The player has
 * just used it, so nothing is scrolled: in the ring that would move Buy.
 */
function focusAfresh(list: HTMLSelectElement) {
  const { value } = list;
  list.blur();
  list.selectedIndex = -1;
  list.focus({ preventScroll: true });
  list.value = value;
}

const MarePicker: React.FC<{
  selectId: string;
  selectRef: React.Ref<HTMLSelectElement>;
  stallion: BreedToStallionProps['stallion'];
  /** What a choice agrees to, in one string. */
  terms: string;
  disabled: boolean;
  onChoose: (damId: number) => void;
  /** A mare was chosen in a list opened under other terms, so she is not sent. */
  onOtherTerms: () => void;
}> = ({ selectId, selectRef, stallion, terms, disabled, onChoose, onOtherTerms }) => {
  const horses = useHorses();
  const lastKey = useRef(-Infinity);
  const press = useFreshPress(terms);
  /** The terms on the page when the player opened the list, which can stay open for long. */
  const termsSeen = useRef(terms);
  /** The mare the list stands on; after a refusal still the one who was sent. */
  const [shown, setShown] = useState('');
  /** A key brought the list there, so nothing is chosen until Enter. */
  const [isLooking, setIsLooking] = useState(false);
  /** A finger's or a pencil's press, whose mousedown comes only when it is lifted. */
  const isMouseDownLate = useRef(false);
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
  const mareShown = choices.find(
    ({ mare, unavailable }) => String(mare.id) === shown && unavailable === null
  )?.mare;
  // A list says nothing when the mare it already stands on is chosen again, and after a refusal
  // she may be the only one. So an opened list starts from nobody: every choice in it is new.
  const startAgain = () => {
    termsSeen.current = terms;
    setShown('');
    setIsLooking(false);
  };
  const chooseMare = (damId: number) => {
    if (termsSeen.current === terms) {
      onChoose(damId);
      return;
    }
    startAgain();
    onOtherTerms();
  };
  return (
    <>
      <label htmlFor={selectId} className="horse-page-label">
        Choose one of your mares
      </label>
      <select
        ref={selectRef}
        id={selectId}
        className="horse-page-field"
        value={shown}
        disabled={disabled}
        onPointerDown={({ pointerType }) => {
          isMouseDownLate.current = pointerType === 'touch' || pointerType === 'pen';
          startAgain();
        }}
        // Safari on a Mac: after a choice in its menu the next press can come without a
        // pointerdown. Both come before the list opens. Firefox sends another one on the chosen
        // mare, which opens nothing.
        onMouseDown={({ target, currentTarget }) => {
          if (target !== currentTarget) return;
          // The terms may have changed under the finger, so its press began before.
          if (!isMouseDownLate.current) startAgain();
          isMouseDownLate.current = false;
        }}
        // In a shut list on Windows each arrow press is a new choice at once, so the first one
        // would book a mare nobody chose. A key only looks: it chooses no mare until Enter.
        onKeyDown={(event) => {
          const { key, altKey } = event;
          const isArrow = arrowKeys.includes(key);
          lastKey.current = key === 'Enter' ? -Infinity : performance.now();
          if (key === ' ' || key === 'F4' || (altKey && isArrow)) {
            startAgain();
            return;
          }
          if (!mareShown || (key !== 'Enter' && !isArrow)) return;
          if (key === 'Enter') event.preventDefault();
          if (!isLooking) {
            termsSeen.current = terms;
            setIsLooking(true);
            return;
          }
          if (key !== 'Enter' || event.repeat || !press.isFresh(event)) return;
          setIsLooking(false);
          chooseMare(mareShown.id);
        }}
        onChange={({ target }) => {
          const isByKey = performance.now() - lastKey.current < keyChoiceMs;
          setShown(target.value);
          setIsLooking(isByKey);
          if (!isByKey && target.value) chooseMare(Number(target.value));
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
      {isLooking && mareShown && !disabled && (
        <p className="horse-page-quiet tack-room__words" role="status">
          Press Enter to choose {mareShown.name}.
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
  isAnswerOnly = false,
  onTold,
  isLeftStudSaid = false,
}) => {
  const selectId = useId();
  const pickerId = useId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const book = useBreedToStallion();
  // From the cache: the answer can come after this part was taken away and put back.
  const { booking, told, isTakingYes, forget } = useBookingToTell(stallion.id);
  useLayoutEffect(() => {
    if (told !== undefined) onTold?.(told);
  }, [told, onTold]);
  const button = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const result = useRef<HTMLAnchorElement>(null);
  const givesFocusBack = useRef(false);
  const isListElsewhere = Boolean(useToldPlace());
  const isOpenedByKey = useRef(false);
  const [open, setOpen] = useState(false);
  /** How many choices in a row were not sent, because the terms had changed. */
  const [notSent, setNotSent] = useState(0);
  const { data: horses } = useHorses();

  const status = booking?.state.status;
  const sent = booking?.state.variables;
  const error = booking?.state.error;
  const isPending = status === 'pending';
  const done = status === 'success' ? sent : undefined;
  const isOpen = open && !done && !isAnswerOnly;

  const balance = typeof user?.money === 'number' ? user.money : null;
  const cannotAfford = kind !== 'own' && balance !== null && balance < fee;

  // The list is shut while the answer is awaited, and gone when it is yes: the keyboard's
  // place goes with it in most browsers. It comes back to the list, or to the mare in foal.
  useEffect(() => {
    // A yes takes the list away in the next draw; after a refusal it stays and is ready now.
    if (isPending || isTakingYes || !givesFocusBack.current) return;
    givesFocusBack.current = false;
    const list = select.current;
    const held = document.activeElement;
    if (held && held !== document.body && held !== list) return;
    if (list) focusAfresh(list);
    else (result.current ?? button.current)?.focus();
  }, [isPending, isTakingYes]);

  useEffect(() => {
    if (notSent > 0 && select.current) focusAfresh(select.current);
  }, [notSent]);

  // Under the button the list is the next stop of the Tab key; elsewhere the keyboard is taken
  // there.
  useEffect(() => {
    const isByKey = isOpenedByKey.current;
    isOpenedByKey.current = false;
    if (isOpen && isByKey && isListElsewhere) select.current?.focus({ preventScroll: true });
  }, [isOpen, isListElsewhere]);

  const choose = (damId: number) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (lastBooking(queryClient, stallion.id)?.state.status === 'pending') return;
    setNotSent(0);
    givesFocusBack.current = true;
    const mareName = horses?.find((horse) => horse.id === damId)?.name ?? 'Your mare';
    const doneLine = breedingDoneLine(kind, mareName, stallion.name, ownerName ?? null);
    // The promise, not the callbacks of `mutate`: those are dropped once this part is gone.
    const { press, answer } = book({
      kind,
      sireId: stallion.id,
      damId,
      fee,
      mareName,
      doneLine,
    });
    answer.then(
      () => setOpen(false),
      (refusal: ApiError) => {
        // After a sign-out it is not this player's any more.
        if (lastBookingPress(queryClient, stallion.id) === press) onRefused?.(refusal, press);
      }
    );
  };

  const words = (
    <>
      {isPending && (
        <p className="horse-page-quiet tack-room__words" role="status">
          {sent?.kind === 'private' ? 'Sending your request…' : 'Breeding…'}
        </p>
      )}
      {error && !(isLeftStudSaid && error.statusCode === 404) && (
        <div className="tack-room__refusal">
          <InlineError
            message={breedingRefusal(
              error,
              stallion.name,
              sent?.kind,
              !isAnswerOnly && fee !== sent?.fee
            )}
          />
        </div>
      )}
    </>
  );

  return (
    <div className="stud-breed">
      {!isAnswerOnly && (
        <button
          ref={button}
          type="button"
          className={buttonClass}
          aria-expanded={isOpen}
          aria-controls={pickerId}
          disabled={cannotAfford || isPending}
          aria-busy={isPending || undefined}
          onClick={({ detail }) => {
            isOpenedByKey.current = detail === 0 && !open;
            setOpen((was) => !was);
            setNotSent(0);
            forget();
          }}
        >
          {label ?? breedButtonLabel(stallion.name, kind, fee)}
        </button>
      )}
      <Told>
        {!isAnswerOnly && cannotAfford && (
          <p className="horse-page-quiet tack-room__words">
            You need {fee.toLocaleString()} EQ to {kind === 'private' ? 'ask for' : 'breed to'}{' '}
            {stallion.name}.
          </p>
        )}

        {!isOpen && words}
        {isOpen && (
          <div className="stud-breed__picker" id={pickerId}>
            <MarePicker
              selectId={selectId}
              selectRef={select}
              stallion={stallion}
              terms={`${kind} ${fee}`}
              disabled={isPending}
              onChoose={choose}
              onOtherTerms={() => {
                forget();
                setNotSent((before) => before + 1);
              }}
            />
            {words}
            {notSent > 0 && (
              <div className="tack-room__refusal">
                <InlineError message={termsChangedLine(kind, stallion.name, fee)} />
              </div>
            )}
          </div>
        )}

        {done && (
          <div className="stud-breed__done" role="status">
            <p className="stud-breed__done-line">{done.doneLine}</p>
            <Link
              ref={result}
              to={`/horses/${done.damId}`}
              className="horse-page-link horse-page-link--standalone"
            >
              Open {done.mareName}
            </Link>
          </div>
        )}
      </Told>
    </div>
  );
};

export default BreedToStallion;
