/**
 * The owner's stud standing for her stallion (Equoria-q4uem.9).
 *
 * Owner rulings: q93 (2026-10-26) one three-way choice, Not at stud / Public
 * Stud / Private Stud, with the fee beside the chosen mode; 2026-10-02 the fee
 * is hers to set, never the game's; 2026-10-23 a stallion stands at stud from
 * age 3. Choosing Not at stud takes him off at once; choosing a mode shows the
 * fee and one Save.
 */

import React, { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { InlineError } from '@/components/ui/state';
import { useSetStudStanding } from '@/hooks/api/useStuds';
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
  const client = useQueryClient();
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
  const [isUnchanged, setIsUnchanged] = useState(false);
  const setStanding = useSetStudStanding(horseId);
  const tooYoung = ageYears !== null && ageYears < minBreedingAge;
  const retired = ageYears !== null && ageYears > maxBreedingAge;
  const cannotStand = tooYoung || retired;
  /** The standing the server answered with, or has, which can be another than this page showed. */
  const answer = setStanding.data ?? (isUnchanged ? { studStatus, studFee } : undefined);
  const written = answer && { standing: standingOf(answer.studStatus), fee: answer.studFee ?? 0 };

  // What is saved is no draft any more, also when he is never read with it.
  const send = (change: StudChange | 'offStud') =>
    setStanding.mutate(change, { onSuccess: () => setDraft({}) });

  const save = (standing: Standing) => {
    setFeeProblem(null);
    setIsUnchanged(false);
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
      setIsUnchanged(true);
      void client.invalidateQueries({ queryKey: ['horses', horseId], exact: true });
    }
  };

  const pick = (standing: Standing) => {
    setDraft((before) => ({ ...before, standing }));
    setStanding.reset();
    setIsUnchanged(false);
    if (standing === 'none' && saved !== 'none') save('none');
  };

  const asked = setStanding.variables;
  const isModeChange = asked !== undefined && asked !== 'offStud' && asked.mode !== undefined;
  const refusal = standingRefusal(setStanding.error, horseName, isModeChange);

  return (
    <section className="stud-plaque" aria-labelledby={`${feeId}-title`}>
      <h3 id={`${feeId}-title`} className="stud-plaque__title">
        Stud standing
      </h3>
      <div className="stud-three" role="radiogroup" aria-label="Stud standing">
        {standingOptions.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            disabled={(cannotStand && value !== 'none') || setStanding.isPending}
            onClick={() => pick(value)}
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
        >
          <label htmlFor={feeId} className="stud-feeset__label">
            Stud fee (EQ)
          </label>
          <input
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
      {setStanding.isError && (
        <div className="tack-room__refusal">
          <InlineError message={refusal} />
        </div>
      )}
      {written && (
        <p className="stud-saved" role="status">
          {written.standing === 'none'
            ? `${horseName} is no longer standing at stud.`
            : `${horseName} stands at ${written.standing === 'public' ? 'Public' : 'Private'} Stud for ${written.fee.toLocaleString()} EQ.`}
        </p>
      )}
    </section>
  );
};

export default StudStanding;
