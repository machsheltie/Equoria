/**
 * The owner's stud standing for her stallion (Equoria-q4uem.9).
 *
 * Owner rulings: q93 (2026-10-26) one three-way choice, Not at stud / Public
 * Stud / Private Stud, with the fee beside the chosen mode; 2026-10-02 the fee
 * is hers to set, never the game's; 2026-10-23 a stallion stands at stud from
 * age 3. Choosing Not at stud takes him off at once; choosing a mode shows the
 * fee and one Save.
 */

import React, { useId, useRef, useState } from 'react';
import { InlineError } from '@/components/ui/state';
import BusyStatus from '@/components/common/BusyStatus';
import { useReadStanding, useSetStudStanding } from '@/hooks/api/useStuds';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import type { StudChange, StudStanding as Standing } from '@/lib/api/studs';
import { maxBreedingAge, minBreedingAge } from '@/lib/horseAgePolicy';
import { standingOf } from '@/lib/utils/horseListing';
import { standingRefusal } from './studBreeding';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';

const standingOptions: { value: Standing; label: string }[] = [
  { value: 'none', label: 'Not at stud' },
  { value: 'public', label: 'Public Stud' },
  { value: 'private', label: 'Private Stud' },
];

const EXPLAIN: Record<Standing, string> = {
  none: 'Not standing at stud. Other players cannot find him among the stallions at stud.',
  public: 'Public Stud: any player can breed a mare to him, and the fee is paid to you at once.',
  private:
    'Private Stud: players send a request, and you accept or reject each one. The fee moves only when you accept.',
};

export interface StudStandingProps {
  horseId: number;
  horseName: string;
  ageYears: number | null;
  studStatus: string | undefined;
  studFee: number | undefined;
}

const StudStanding: React.FC<StudStandingProps> = ({
  horseId,
  horseName,
  ageYears,
  studStatus,
  studFee,
}) => {
  const feeId = useId();
  const saved = standingOf(studStatus);
  /** Only what the player changed here, over the terms shown then. */
  const [draft, setDraft] = useState<{ standing?: Standing; fee?: string }>({});
  // Once the terms change the draft is gone for good, also when they change back
  // (Equoria-aqxv4.6). Set while rendering, so that no old choice is ever shown or sent.
  const [over, setOver] = useState({ saved, studFee });
  if (over.saved !== saved || over.studFee !== studFee) {
    setOver({ saved, studFee });
    setDraft({});
  }
  const choice = draft.standing ?? saved;
  // An unknown fee is an empty field, never a believable 0 (doctrine §4).
  const feeInput = draft.fee ?? (typeof studFee === 'number' ? String(studFee) : '');
  const [feeProblem, setFeeProblem] = useState<string | null>(null);
  const setStanding = useSetStudStanding(horseId);
  const readStanding = useReadStanding(horseId);
  const tooYoung = ageYears !== null && ageYears < minBreedingAge;
  const retired = ageYears !== null && ageYears > maxBreedingAge;
  const cannotStand = tooYoung || retired;
  /** The server's answer, to a save or to the read after a Save that changed nothing. */
  const answer = setStanding.data ?? readStanding.data;
  const written = answer && { standing: standingOf(answer.studStatus), fee: answer.studFee ?? 0 };

  // Both controls are off while a change is sent (Equoria-r4j5y). The keyboard comes back to
  // the one pressed; after a refused fee it goes to the field, to put the fee right.
  const feeField = useRef<HTMLInputElement>(null);
  const focus = useReturnFocus(setStanding.isPending, feeField);

  // What is saved is no draft any more, also when he is never read with it.
  const send = (change: StudChange | 'offStud') =>
    setStanding.mutate(change, {
      onSuccess: () => {
        setDraft({});
        focus.settled();
      },
      onError: () => (change === 'offStud' ? focus.settled() : focus.refused()),
    });

  const save = (standing: Standing) => {
    if (setStanding.isRunning()) return;
    setFeeProblem(null);
    readStanding.reset();
    if (standing === 'none') {
      send('offStud');
      return;
    }
    const fee = Number(feeInput);
    if (feeInput.trim() === '' || !Number.isInteger(fee) || fee < 0) {
      setFeeProblem('The stud fee is a whole number of EQ, 0 or more.');
      return;
    }
    // Only what was changed here: the listing may have another fee or mode by now.
    const newFee = fee === studFee ? undefined : fee;
    if (saved === 'none') send({ isNew: true, fee, mode: standing });
    else if (standing !== saved) send({ fee: newFee, mode: standing });
    else if (newFee !== undefined) send({ fee: newFee });
    else {
      setStanding.reset();
      readStanding.mutate();
    }
  };

  const pick = (standing: Standing) => {
    // Nothing is chosen, and nothing reset, while a change is on its way.
    if (setStanding.isRunning()) return;
    setDraft((before) => ({ ...before, standing }));
    setStanding.reset();
    readStanding.reset();
    if (standing === 'none' && saved !== 'none') save('none');
  };

  const failure = setStanding.error ?? readStanding.error;

  return (
    <section className="stud-plaque" aria-labelledby={`${feeId}-title`}>
      <h3 id={`${feeId}-title`} className="stud-plaque__title">
        Stud standing
      </h3>
      <div
        className="stud-three"
        role="radiogroup"
        aria-label="Stud standing"
        onKeyDown={ignoreHeldEnter}
      >
        {standingOptions.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            disabled={(cannotStand && value !== 'none') || setStanding.isPending}
            aria-busy={
              (value === 'none' && setStanding.isPending && setStanding.variables === 'offStud') ||
              undefined
            }
            onClick={(event) => {
              focus.pressed(event.currentTarget);
              pick(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tooYoung ? (
        <p className="stud-explain">{horseName} can stand at stud from age 3.</p>
      ) : retired ? (
        <p className="stud-explain">{horseName} is retired and cannot stand at stud.</p>
      ) : (
        <p className="stud-explain">{EXPLAIN[choice]}</p>
      )}

      {choice !== 'none' && !cannotStand && (
        <form
          className="stud-feeset"
          onSubmit={(event) => {
            event.preventDefault();
            save(choice);
          }}
          // Also the field: a held Enter there would press Save again and again.
          onKeyDown={ignoreHeldEnter}
        >
          <label htmlFor={feeId} className="stud-feeset__label">
            Stud fee (EQ)
          </label>
          <input
            ref={feeField}
            id={feeId}
            className="horse-page-field stud-feeset__field"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={feeInput}
            readOnly={setStanding.isPending}
            aria-invalid={feeProblem ? true : undefined}
            onChange={(event) => {
              const { value } = event.target;
              setDraft((before) => ({ ...before, fee: value }));
            }}
          />
          <button
            type="submit"
            className="horse-page-button"
            // A press by Enter in the field clicks this button too.
            onClick={(event) => focus.pressed(event.currentTarget)}
            disabled={setStanding.isPending}
            aria-busy={setStanding.isPending || undefined}
          >
            {setStanding.isPending ? 'Saving…' : 'Save'}
          </button>
        </form>
      )}

      {feeProblem && (
        <div className="tack-room__refusal">
          <InlineError message={feeProblem} />
        </div>
      )}
      {failure && (
        <div className="tack-room__refusal">
          <InlineError message={standingRefusal(failure, horseName)} />
        </div>
      )}
      {written && (
        <p className="stud-saved" role="status">
          {written.standing === 'none'
            ? `${horseName} is no longer standing at stud.`
            : `${horseName} stands at ${written.standing === 'public' ? 'Public' : 'Private'} Stud for ${written.fee.toLocaleString()} EQ.`}
        </p>
      )}
      <BusyStatus busy={setStanding.isPending} words="Saving the stud standing…" />
    </section>
  );
};

export default StudStanding;
