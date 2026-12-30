/** One discipline with no show entered: its standing, level and Train button. */

import { TrainButton, type TrainPress } from './TrainButton';

interface DisciplineLessonProps {
  horseName: string;
  name: string;
  standing: number;
  level: number;
  press: TrainPress | null;
}

export function DisciplineLesson({
  horseName,
  name,
  standing,
  level,
  press,
}: DisciplineLessonProps) {
  return (
    <li className="tg-lesson">
      <span className="tg-lesson__name">{name}</span>
      <span className="tg-lesson__standing">
        <span className="tg-lesson__figure">{standing}</span>
        <span className="tg-lesson__level">Lv {level}</span>
      </span>
      {press && <TrainButton horseName={horseName} discipline={name} {...press} />}
    </li>
  );
}
