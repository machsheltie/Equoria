/** One discipline the horse has shows entered in, and what training makes of it. */

import type { TrainingShow } from '@/lib/api/trainingGrounds';
import { TrainButton, type TrainPress } from './TrainButton';
import { rangeWords, runDayWords, showLevelWords, staysWords } from './words';

interface ShowLessonProps {
  horseName: string;
  show: TrainingShow;
  /** Null when the horse cannot train now: no button, and only today's figures. */
  press: TrainPress | null;
}

export function ShowLesson({ horseName, show, press }: ShowLessonProps) {
  const { standing, standingAfter, standingAfterHighest, level, levelAfter, levelAfterHighest } =
    show;
  const after =
    press && standingAfter !== null && standingAfterHighest !== null
      ? rangeWords(standingAfter, standingAfterHighest)
      : null;
  const levelChanges =
    press &&
    levelAfter !== null &&
    levelAfterHighest !== null &&
    (levelAfter !== level || levelAfterHighest !== level);
  return (
    <li className="tg-show">
      <div className="tg-show__what">
        <span className="tg-show__name">{show.discipline}</span>
        <span>
          {show.count} {show.count === 1 ? 'show' : 'shows'} ·{' '}
          {showLevelWords(show.levelMin, show.levelMax)}
        </span>
        <span>{runDayWords(show.nextRunDay)}</span>
        {show.staysInLevel && (
          <span className="tg-show__stays">{staysWords(show.levelMin, show.levelMax)}</span>
        )}
      </div>
      <div className="tg-show__standing">
        <span>{after ? 'Standing with training' : 'Standing now'}</span>
        <span className="tg-show__figure">{after ? `${standing} → ${after}` : standing}</span>
        <span>
          Level {level}
          {levelChanges && ` → Level ${rangeWords(levelAfter, levelAfterHighest)}`}
        </span>
      </div>
      {press && <TrainButton horseName={horseName} discipline={show.discipline} {...press} />}
    </li>
  );
}
