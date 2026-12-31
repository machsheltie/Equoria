/** One discipline the horse has shows entered in, and what training makes of it. */

import { Fragment } from 'react';
import type { TrainingShow } from '@/lib/api/trainingGrounds';
import { TrainButton, type TrainPress } from './TrainButton';
import { rangeWords, runDayWords, showLevelWords, staysWords } from './words';

/**
 * Words whose ranges stay whole: a browser may break "100–149" after its dash. The joiner that
 * stops it is drawn by the stylesheet, so the words read, copied or searched are only these.
 */
function WholeRanges({ children }: { children: string }) {
  return (
    <span>
      {children.split('–').map((part, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <>
              –<span className="tg-show__joiner" />
            </>
          )}
          {part}
        </Fragment>
      ))}
    </span>
  );
}

interface ShowLessonProps {
  horseName: string;
  show: TrainingShow;
  /** Null when the horse cannot train now: no button, and only today's figures. */
  press: TrainPress | null;
}

export function ShowLesson({ horseName, show, press }: ShowLessonProps) {
  const { standing, standingAfter, standingAfterHighest, level, levelAfter, levelAfterHighest } =
    show;
  const count = `${show.count} ${show.count === 1 ? 'show' : 'shows'}`;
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
        <WholeRanges>{`${count} · ${showLevelWords(show.levelMin, show.levelMax)}`}</WholeRanges>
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
