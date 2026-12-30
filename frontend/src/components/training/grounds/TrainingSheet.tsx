/**
 * One horse's training side (Equoria-dcpyc.11, piece T2; Q-DESK-1215 A): who it is, its
 * entered shows with what training makes of each, then every other discipline. Each has its
 * own Train button with the trainer's fee; there is no confirm step and no receipt.
 *
 * The fee and the press are useTrainAtShownFee's. After a session the result line is written
 * from the sheet read again, never from the figures promised before the press. The buttons
 * wait while the sheet is being read again, and while that read has failed.
 *
 * Keyboard focus goes to the horse's name on a press, so the buttons going away cannot drop
 * it, and a key still held reaches no button when they come back.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import Currency from '@/components/ui/Currency';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { useTrainingSheet } from '@/hooks/api/useTrainingGrounds';
import { useTrainAtShownFee } from '@/hooks/api/useTrainAtShownFee';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';
import { useProfile } from '@/hooks/useAuth';
import type { ApiError } from '@/lib/api-client';
import type { TrainingSheetData } from '@/lib/api/trainingGrounds';
import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';
import { isRefusal } from '@/lib/http/conflict';
import { userMessageFor } from '@/lib/http/userMessage';
import { HorseArch } from '@/pages/stable/horseArch';
import { DisciplineLesson } from './DisciplineLesson';
import { ShowLesson } from './ShowLesson';
import type { TrainPress } from './TrainButton';
import { readyWords } from './words';
import './trainingGrounds.css';

export interface TrainedLine {
  horseId: number;
  /** "Elegant Beauty · Saddleseat · 147 → 152" */
  line: string;
}

interface TrainingSheetProps {
  horseId: number;
  onTrained?: (_trained: TrainedLine) => void;
  /** Phones show one side at a time: the way back to the list. */
  onBack?: () => void;
  /**
   * Set when the player picks a horse: keyboard focus goes to its name, at once or when it
   * has been read. `onNameFocused` then says to clear it, so the next pick asks again.
   */
  focusName?: boolean;
  onNameFocused?: () => void;
}

const standingIn = (sheet: TrainingSheetData, discipline: string) =>
  sheet.disciplines.find((entry) => entry.name === discipline)?.standing;

function SheetOfHorse({
  horseId,
  onTrained,
  onBack,
  focusName,
  onNameFocused,
}: TrainingSheetProps) {
  const queryClient = useQueryClient();
  const query = useTrainingSheet(horseId);
  const { train, isTraining, isTrainingNow, fee, feeOnly, trainer } = useTrainAtShownFee(horseId);
  const money = useProfile().data?.user?.money;
  const [refusal, setRefusal] = useState<string | null>(null);
  // A session sent from this sheet: no second one is offered, even if the re-read fails.
  const [justTrained, setJustTrained] = useState(false);

  const nameRef = useRef<HTMLHeadingElement>(null);
  const focusGiven = useRef(false);
  const data = query.data;
  const hasName = data !== undefined;
  useEffect(() => {
    if (!focusName) {
      focusGiven.current = false;
      return;
    }
    if (!hasName || focusGiven.current) return;
    focusGiven.current = true;
    nameRef.current?.focus();
    onNameFocused?.();
  }, [focusName, hasName, onNameFocused]);

  if (!data) {
    return (
      <article className="tg-sheet" aria-label="Selected horse">
        {onBack && <BackButton onBack={onBack} />}
        {query.isError ? (
          <ErrorState
            title="Unable to load this horse"
            message={userMessageFor(query.error).message}
            retry={{ label: 'Try Again', onClick: () => void query.refetch() }}
          />
        ) : (
          <SectionLoading />
        )}
      </article>
    );
  }

  const { horse, care, shows, group } = data;
  const ready = group === 'ready' && !justTrained;
  const short = ready && typeof money === 'number' && fee > money;
  const feeUnread = ready && fee <= 0 && !feeOnly && !trainer.isLoading;
  // A sheet kept from before may no longer be true: no press until it has been read.
  const outOfDate = query.isFetching || query.isError;

  const handlePress = async (discipline: string) => {
    if (isTrainingNow()) return;
    setRefusal(null);
    nameRef.current?.focus();
    const before = standingIn(data, discipline);
    try {
      await train(discipline);
    } catch (error) {
      setRefusal(actionMessageFor(error, trainRefused, trainRefusalCodes));
      // The session may have counted. useTrainHorse reads again only once the control is
      // gone, which is for popups; this sheet stays, so it reads now.
      if (!isRefusal(error as ApiError)) refreshWhoCanTrain(queryClient);
      return;
    }
    setJustTrained(true);
    let line = `${horse.name} · ${discipline}`;
    // A failed re-read is said below (query.isError); the line then names no figures.
    const reread = await query.refetch();
    const after = reread.isError || !reread.data ? undefined : standingIn(reread.data, discipline);
    if (before !== undefined && after !== undefined) line += ` · ${before} → ${after}`;
    onTrained?.({ horseId, line });
  };

  const press: TrainPress | null = ready
    ? {
        fee,
        disabled: isTraining || outOfDate || short || fee <= 0,
        busy: isTraining,
        onPress: (discipline) => void handlePress(discipline),
      }
    : null;

  const entered = new Set(shows.map((show) => show.discipline));
  const others = data.disciplines.filter((discipline) => !entered.has(discipline.name));
  const half = Math.ceil(others.length / 2);
  const careWords = [
    care.fedToday ? 'Fed' : 'Not fed',
    care.shodThisWeek ? 'Shod' : 'Shoeing due',
    care.hasTack ? 'Tacked' : 'No tack',
  ].join(' · ');

  const status = () => {
    if (justTrained) return <span>Ready in 7 days</span>;
    if (group === 'ready') {
      return <span>{short ? 'Insufficient funds' : 'One session every 7 days'}</span>;
    }
    if (group === 'trained') {
      return <span>{data.nextEligibleAt ? readyWords(data.nextEligibleAt) : 'Trained'}</span>;
    }
    if (group === 'noTrainer') {
      return (
        <Link className="tg-link" to={`/trainers?horseId=${horse.id}`}>
          Assign Trainer
        </Link>
      );
    }
    return (
      <span>
        <span>{data.reason}</span>
        {data.reasonKind === 'badHealth' && (
          <>
            {' '}
            <Link className="tg-link" to={`/vet?horseId=${horse.id}`}>
              See the Vet
            </Link>
          </>
        )}
      </span>
    );
  };

  const lessons = (list: typeof others) => (
    <ul className="tg-sheet__column">
      {list.map((discipline) => (
        <DisciplineLesson
          key={discipline.name}
          horseName={horse.name}
          {...discipline}
          press={press}
        />
      ))}
    </ul>
  );

  return (
    <article className="tg-sheet" aria-label="Selected horse">
      {onBack && <BackButton onBack={onBack} />}
      <header className="tg-sheet__identity">
        <HorseArch horse={horse} className="tg-sheet__arch" />
        <div className="tg-sheet__who">
          <h2 ref={nameRef} tabIndex={-1} className="tg-sheet__name">
            <Link to={`/horses/${horse.id}`}>{horse.name}</Link>
          </h2>
          <p>{[horse.breed, `${horse.ageYears} years`].filter(Boolean).join(' · ')}</p>
          <p className="tg-sheet__trainer">
            {data.trainer ? `Trainer · ${data.trainer.name}` : 'No trainer assigned'}
          </p>
        </div>
        {ready && fee > 0 && (
          <p className="tg-sheet__fee">
            <Currency amount={fee} className="tg-sheet__price" />
            <span>Trainer fee</span>
          </p>
        )}
      </header>

      <div className="tg-sheet__status">
        {status()}
        <span>{careWords}</span>
      </div>

      {refusal && (
        <p className="tg-sheet__refusal" role="alert">
          {refusal}
        </p>
      )}
      {query.isError && (
        <p className="tg-sheet__refusal" role="alert">
          We couldn’t read this horse again.{' '}
          <button type="button" className="tg-link" onClick={() => void query.refetch()}>
            Try Again
          </button>
        </p>
      )}
      {feeUnread && (
        <p className="tg-sheet__refusal" role="alert">
          We couldn’t read your trainer’s fee.{' '}
          <button type="button" className="tg-link" onClick={() => void trainer.refetch()}>
            Try Again
          </button>
        </p>
      )}

      <div className="tg-sheet__lessons">
        <section className="tg-sheet__shows" aria-labelledby="tg-shows-heading">
          <h3 id="tg-shows-heading" className="tg-sheet__heading">
            Upcoming shows
          </h3>
          {shows.length === 0 ? (
            <p>No upcoming entries</p>
          ) : (
            <ul className="tg-sheet__column">
              {shows.map((show) => (
                <ShowLesson
                  key={`${show.discipline}-${show.levelMin}-${show.levelMax}`}
                  horseName={horse.name}
                  show={show}
                  press={press}
                />
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="tg-others-heading">
          <div className="tg-sheet__rest">
            <h3 id="tg-others-heading" className="tg-sheet__heading">
              {shows.length > 0 ? 'Other disciplines' : 'All disciplines'}
            </h3>
            <span>Standing &amp; level</span>
          </div>
          <div className="tg-sheet__columns">
            {lessons(others.slice(0, half))}
            {lessons(others.slice(half))}
          </div>
        </section>
      </div>
    </article>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className="tg-sheet__back" onClick={onBack}>
      ‹ Back to horses
    </button>
  );
}

/** Keyed by horse: nothing said about the last one stays on the next. */
export function TrainingSheet(props: TrainingSheetProps) {
  return <SheetOfHorse key={props.horseId} {...props} />;
}
