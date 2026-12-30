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
import { InlineError } from '@/components/ui/state';
import { useSetStudStanding } from '@/hooks/api/useStuds';
import type { StudStanding as Standing } from '@/lib/api/studs';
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
  // A choice is made over the standing shown then: when that changes, the new one is shown.
  const [picked, setPicked] = useState<{ standing: Standing; over: Standing }>();
  const choice = picked?.over === saved ? picked.standing : saved;
  // An unknown fee is an empty field, never a believable 0 (doctrine §4).
  const [feeInput, setFeeInput] = useState(typeof studFee === 'number' ? String(studFee) : '');
  const [feeProblem, setFeeProblem] = useState<string | null>(null);
  const setStanding = useSetStudStanding(horseId);
  const tooYoung = ageYears !== null && ageYears < minBreedingAge;
  const retired = ageYears !== null && ageYears > maxBreedingAge;
  const cannotStand = tooYoung || retired;
  /** The standing the server answered with, which can be another than this page showed. */
  const written = setStanding.data && {
    standing: standingOf(setStanding.data.studStatus),
    fee: setStanding.data.studFee,
  };

  const save = (standing: Standing) => {
    setFeeProblem(null);
    const fee = Number(feeInput);
    if (standing !== 'none' && (feeInput.trim() === '' || !Number.isInteger(fee) || fee < 0)) {
      setFeeProblem('The stud fee is a whole number of EQ, 0 or more.');
      return;
    }
    setStanding.mutate({ standing, fee: standing === 'none' ? 0 : fee, saved });
  };

  const pick = (standing: Standing) => {
    setPicked({ standing, over: saved });
    setStanding.reset();
    if (standing === 'none' && saved !== 'none') save('none');
  };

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
            aria-invalid={feeProblem ? true : undefined}
            onChange={(event) => setFeeInput(event.target.value)}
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
          <InlineError message={standingRefusal(setStanding.error, horseName)} />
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
