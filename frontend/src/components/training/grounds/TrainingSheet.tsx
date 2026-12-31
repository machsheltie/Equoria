/**
 * One horse's training side (Equoria-dcpyc.11, piece T2; Q-DESK-1215 A): who it is, its
 * entered shows with what training makes of each, then every other discipline. Each has its
 * own Train button with the trainer's fee; there is no confirm step and no receipt.
 *
 * The fee and the press are useTrainAtShownFee's. After a session the result line is written
 * from the sheet read again, never from the figures promised before the press. The buttons
 * wait while the sheet is being read again, and while that read has failed.
 *
 * There is no confirm step, so a press must be meant for the discipline and the fee it is
 * charged for (Equoria-dcpyc.12): one begun before either changed trains nothing, and nothing
 * is said above the buttons, where it would push another discipline under the pointer. Nor does
 * a tap that follows too soon on what brought the buttons there (useSettledPress).
 *
 * What the sheet says went wrong stands at its foot, over the list, so it moves no button;
 * the room kept under the last row for it only grows, so a list scrolled to its end does
 * not slide when the line goes.
 *
 * Keyboard focus goes to the horse's name on a press, so the buttons going away cannot drop
 * it, and a key still held reaches no button when they come back.
 *
 * A sheet left open is read again when the horse's week ends.
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import Currency from '@/components/ui/Currency';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { useTrainingSheet } from '@/hooks/api/useTrainingGrounds';
import { useTrainAtShownFee } from '@/hooks/api/useTrainAtShownFee';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';
import { useProfile } from '@/hooks/useAuth';
import { useFreshPress } from '@/hooks/useFreshPress';
import type { ApiError } from '@/lib/api-client';
import type { TrainingGroup, TrainingSheetData, TrainingShow } from '@/lib/api/trainingGrounds';
import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';
import { isRefusal } from '@/lib/http/conflict';
import { userMessageFor } from '@/lib/http/userMessage';
import { HorseArch } from '@/pages/stable/horseArch';
import { DisciplineLesson } from './DisciplineLesson';
import { ignoreHeldEnter } from './heldEnter';
import { ReadAgain } from './ReadAgain';
import { ShowLesson } from './ShowLesson';
import type { TrainPress } from './TrainButton';
import { useFocusAfterTryAgain } from './useFocusAfterTryAgain';
import { useDaysLeft, useReadWhenReady } from './useReadWhenReady';
import { useSettledPress } from './useSettledPress';
import { ageWords, readyInWords, readyWords } from './words';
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
  /** Computers show both: the keyboard's way to the list without passing every row. */
  onToList?: () => void;
  /**
   * Set when the player picks a horse: keyboard focus goes to its name, at once or when it
   * has been read, unless the player has moved it elsewhere by then. `onNameFocused` then says
   * to clear it either way, so the next pick asks again.
   */
  focusName?: boolean;
  onNameFocused?: () => void;
  /** The group the horse was in when read, for a page opened on it by a link. */
  onGroupRead?: (_group: TrainingGroup) => void;
  /** The first-visit tour rings the first Train button. */
  tourButton?: boolean;
}

const standingIn = (sheet: TrainingSheetData, discipline: string) =>
  sheet.disciplines.find((entry) => entry.name === discipline)?.standing;

const showKey = (show: TrainingShow) => `${show.discipline}-${show.levelMin}-${show.levelMax}`;

/**
 * One press guard for all the Train buttons, on the box around them: when a row moves, the
 * button now under a finger can be one that has only just been drawn, and has heard nothing.
 * `terms` is the fee and the place of the rows, null while there is no fee. For the first ones
 * a key need not wait: it presses the button it is on. A pointer must (`isLive`, useSettledPress).
 */
function useLessonPress(terms: string | null, takesPress: boolean, isLive: boolean) {
  const [firstTerms, setFirstTerms] = useState(terms);
  if (firstTerms === null && terms !== null) setFirstTerms(terms);
  const { watch, isFresh } = useFreshPress(
    takesPress && terms !== null ? terms : '',
    terms === null || terms === firstTerms ? '' : terms
  );
  const isSettled = useSettledPress(isLive);
  const wasTooSoon = useRef(false);
  return {
    watch,
    isMeant: (click: MouseEvent) => {
      // Both are asked, whatever the other says: each must know that this press has ended.
      const isMeant = isFresh(click, wasTooSoon.current);
      wasTooSoon.current = !isSettled(click);
      return isMeant && !wasTooSoon.current;
    },
  };
}

function SheetOfHorse({
  horseId,
  onTrained,
  onBack,
  onToList,
  focusName,
  onNameFocused,
  onGroupRead,
  tourButton,
}: TrainingSheetProps) {
  const queryClient = useQueryClient();
  const query = useTrainingSheet(horseId);
  const { train, isTraining, isTrainingNow, fee, feeOnly, trainer } = useTrainAtShownFee(horseId);
  const money = useProfile().data?.user?.money;
  const [refusal, setRefusal] = useState<string | null>(null);
  // A session sent from this sheet: no second one is offered, even if the re-read fails.
  const [trainedAt, setTrainedAt] = useState<number | null>(null);

  const nameRef = useRef<HTMLHeadingElement>(null);
  const focusGiven = useRef(false);
  /** Where keyboard focus was when the player picked. */
  const pickedFrom = useRef<Element | null>(null);
  const data = query.data;
  // Over once a read made since says the horse is ready: the player can come back to the window
  // after the week, and be read again, before the timer below has fired.
  const isReadyAgain =
    trainedAt !== null && data?.group === 'ready' && query.dataUpdatedAt > trainedAt;
  if (isReadyAgain) setTrainedAt(null);
  const justTrained = trainedAt !== null && !isReadyAgain;
  useDaysLeft(justTrained ? (data?.nextEligibleAt ?? null) : null);
  // A week after a session sent from this sheet, it offers one again.
  useReadWhenReady([data?.nextEligibleAt ?? null], () => setTrainedAt(null));
  const readGroup = query.isFetchedAfterMount && !query.isError ? data?.group : undefined;
  useEffect(() => {
    if (readGroup) onGroupRead?.(readGroup);
  }, [readGroup, onGroupRead]);

  const footRef = useRef<HTMLDivElement>(null);
  const [footRoom, setFootRoom] = useState(0);
  useLayoutEffect(() => {
    const height = footRef.current?.offsetHeight ?? 0;
    if (height > footRoom) setFootRoom(height);
  });

  const tryAgain = useFocusAfterTryAgain(() => nameRef.current);

  const hasName = data !== undefined;
  useEffect(() => {
    if (!focusName) {
      focusGiven.current = false;
      pickedFrom.current = null;
      return;
    }
    pickedFrom.current ??= document.activeElement;
    if (!hasName || focusGiven.current) return;
    focusGiven.current = true;
    const now = document.activeElement;
    if (!now || now === document.body || now === pickedFrom.current) nameRef.current?.focus();
    onNameFocused?.();
  }, [focusName, hasName, onNameFocused]);

  // A sheet kept from before may no longer be true: no press until it has been read. Once it
  // has, a later read only makes the buttons wait: a disabled one would drop keyboard focus.
  const waiting = query.isFetching && query.isFetchedAfterMount && !query.isError;
  const outOfDate = query.isError || (query.isFetching && !waiting);
  const ready = data?.group === 'ready' && !justTrained;
  const short = ready && typeof money === 'number' && fee > money;
  const unpressable = outOfDate || short || fee <= 0;
  // All that is drawn above or between the buttons: a line more or less moves them.
  const layout = data && JSON.stringify([data.horse, data.trainer, data.care, data.shows]);
  const lessonPress = useLessonPress(
    data && fee > 0 ? `${fee} ${layout}` : null,
    !isTraining && !waiting && !outOfDate,
    ready && !unpressable
  );

  if (!data) {
    return (
      <article className="tg-sheet" aria-label="Selected horse">
        {onBack && <BackButton onBack={onBack} />}
        {query.isError ? (
          <ErrorState
            title="Unable to load this horse"
            message={userMessageFor(query.error).message}
            retry={{ label: 'Try Again', onClick: () => tryAgain(query.refetch) }}
          />
        ) : (
          <SectionLoading />
        )}
      </article>
    );
  }

  const { horse, care, shows, group } = data;
  const feeUnread = ready && fee <= 0 && !feeOnly && !trainer.isLoading;
  // Read before the session, and the read after it failed: not where the horse stands now.
  const isBeforeSession = justTrained && query.isError && query.dataUpdatedAt <= trainedAt;

  const handlePress = async (discipline: string) => {
    if (isTrainingNow() || waiting) return;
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
    setTrainedAt(Date.now());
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
        disabled: isTraining || unpressable,
        waiting,
        busy: isTraining,
        onPress: (discipline: string, click: MouseEvent) => {
          if (lessonPress.isMeant(click)) void handlePress(discipline);
        },
      }
    : null;

  const entered = new Set(shows.map((show) => show.discipline));
  const others = data.disciplines.filter((discipline) => !entered.has(discipline.name));
  if (press && tourButton) press.tourDiscipline = shows[0]?.discipline ?? others[0]?.name;
  const half = Math.ceil(others.length / 2);
  const careWords = [
    care.fedToday ? 'Fed' : 'Not fed',
    care.shodThisWeek ? 'Shod' : 'Shoeing due',
    care.hasTack ? 'Tacked' : 'No tack',
  ].join(' · ');

  const status = () => {
    if (justTrained) return <span>{readyInWords(data.nextEligibleAt)}</span>;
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
        {onToList && <BackButton onBack={onToList} forKeys />}
        <HorseArch horse={horse} className="tg-sheet__arch" />
        <div className="tg-sheet__who">
          <h2 ref={nameRef} tabIndex={-1} className="tg-sheet__name">
            <Link to={`/horses/${horse.id}`}>{horse.name}</Link>
          </h2>
          <p>{[horse.breed, ageWords(horse.ageYears, 'year')].filter(Boolean).join(' · ')}</p>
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

      {!isBeforeSession && (
        <div
          className="tg-sheet__lessons"
          style={{ '--tg-foot-room': `${footRoom}px` } as CSSProperties}
          {...lessonPress.watch}
        >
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
                    key={showKey(show)}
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
      )}

      {(refusal || query.isError || feeUnread) && (
        // With no list to lie over, it follows what is said above it.
        <div
          ref={footRef}
          className={isBeforeSession ? 'tg-sheet__foot tg-sheet__foot--alone' : 'tg-sheet__foot'}
        >
          {refusal && (
            <p className="tg-sheet__refusal" role="alert">
              {refusal}
            </p>
          )}
          {query.isError && (
            <ReadAgain
              className="tg-sheet__refusal"
              words="We couldn’t read this horse again."
              failures={query.errorUpdateCount}
              reading={query.isFetching}
              onTryAgain={() => tryAgain(query.refetch)}
            />
          )}
          {feeUnread && (
            <ReadAgain
              className="tg-sheet__refusal"
              words="We couldn’t read your trainer’s fee."
              reading={trainer.isFetching}
              onTryAgain={() => tryAgain(trainer.refetch)}
            />
          )}
        </div>
      )}
    </article>
  );
}

/** A phone's way back; or `forKeys`, a computer's, seen only while it has keyboard focus. */
function BackButton({ onBack, forKeys }: { onBack: () => void; forKeys?: boolean }) {
  return (
    <button
      type="button"
      className={forKeys ? 'tg-sheet__tolist' : 'tg-sheet__back'}
      onKeyDown={forKeys ? ignoreHeldEnter : undefined}
      onClick={onBack}
    >
      ‹ Back to horses
    </button>
  );
}

/** Keyed by horse: nothing said about the last one stays on the next. */
export function TrainingSheet(props: TrainingSheetProps) {
  return <SheetOfHorse key={props.horseId} {...props} />;
}
