/**
 * The hanging signs that choose a leaderboard (Equoria-yaagy.3; Stacey's approved
 * pictures, Q-DESK-1249): Players, Horses, Disciplines and Clubs, and under the lit one
 * the brass plates for what is counted. Every choice stays usable while a board loads
 * (Q-DESK-1111). The arrow keys, Home and End move along the signs and open each.
 */
import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { Select } from '@/components/ui/form';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import type { LeaderboardCategory } from './LeaderboardCategorySelector';
import './standings.css';
import './boardSigns.css';

export interface BoardSignsProps {
  category: LeaderboardCategory;
  /** The discipline on show, by id. Without one the first is shown. */
  discipline?: string;
  /**
   * Opens a board. Going back to Disciplines also hands over the discipline chosen
   * last, or undefined when none was: set both at once.
   */
  onCategoryChange: (_category: LeaderboardCategory, _discipline?: string) => void;
  onDisciplineChange: (_discipline: string) => void;
}

interface Sign {
  name: string;
  emblem: string;
  /** What can be counted; the first opens with the sign. */
  boards: { category: LeaderboardCategory; label: string }[];
}

const signs: Sign[] = [
  {
    name: 'Players',
    emblem: '/images/leaderboard/players-emblem.webp',
    boards: [
      { category: 'player-xp', label: 'XP' },
      { category: 'player-earnings', label: 'Earnings' },
      { category: 'player-wins', label: 'Wins' },
      { category: 'player-win-rate', label: 'Win %' },
    ],
  },
  {
    name: 'Horses',
    emblem: '/images/leaderboard/horses-emblem.webp',
    boards: [
      { category: 'horse-points', label: 'Points' },
      { category: 'horse-earnings', label: 'Earnings' },
      { category: 'horse-wins', label: 'Wins' },
      { category: 'horse-win-rate', label: 'Win %' },
    ],
  },
  {
    name: 'Disciplines',
    emblem: '/images/leaderboard/disciplines-emblem.webp',
    boards: [{ category: 'discipline', label: 'Wins' }],
  },
  {
    name: 'Clubs',
    emblem: '/images/leaderboard/clubs-emblem.webp',
    boards: [{ category: 'club-wins', label: 'Wins' }],
  },
];

/** Shown in harness, so no saddle belongs beside them. */
const drivingDisciplines = new Set([
  'combined-driving',
  'fine-harness',
  'pleasure-driving',
  'harness-racing',
]);

export default function BoardSigns({
  category,
  discipline,
  onCategoryChange,
  onDisciplineChange,
}: BoardSignsProps) {
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // An address can name a discipline that does not exist: then none is chosen.
  const known = DISCIPLINES.some(({ id: value }) => value === discipline);
  const shownDiscipline = discipline === undefined ? DISCIPLINES[0].id : known ? discipline : '';
  const lastDiscipline = useRef(known ? discipline : undefined);
  useEffect(() => {
    if (known) lastDiscipline.current = discipline;
  }, [discipline, known]);

  const openIndex = signs.findIndex(({ boards }) => boards.some((b) => b.category === category));
  // An address can name a board that does not exist: no sign is lit, but the keyboard
  // still reaches them.
  const focusIndex = Math.max(openIndex, 0);

  const open = (next: LeaderboardCategory) => {
    if (next !== category) {
      onCategoryChange(next, next === 'discipline' ? lastDiscipline.current : undefined);
    }
  };
  const openSign = (index: number) => {
    if (index !== openIndex) open(signs[index].boards[0].category);
  };

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const next = {
      ArrowRight: (index + 1) % signs.length,
      ArrowLeft: (index + signs.length - 1) % signs.length,
      Home: 0,
      End: signs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs.current[next]?.focus();
    openSign(next);
  };

  return (
    <div className="board-signs">
      <div className="board-signs__row" role="tablist" aria-label="Leaderboards">
        {signs.map(({ name, emblem }, i) => (
          <button
            key={name}
            ref={(element) => {
              tabs.current[i] = element;
            }}
            type="button"
            role="tab"
            id={`${id}sign${i}`}
            aria-selected={i === openIndex}
            aria-controls={`${id}plates`}
            tabIndex={i === focusIndex ? 0 : -1}
            className="board-sign"
            onClick={() => openSign(i)}
            onKeyDown={(event) => handleKeyDown(event, i)}
          >
            <span className="board-sign__face">
              <span className="board-sign__emblem">
                <img src={emblem} alt="" />
              </span>
              <span className="board-sign__name">{name}</span>
            </span>
          </button>
        ))}
      </div>

      <div
        className="board-plates"
        role="tabpanel"
        id={`${id}plates`}
        aria-labelledby={`${id}sign${focusIndex}`}
        style={{ '--board-sign-index': openIndex } as CSSProperties}
      >
        {category === 'discipline' ? (
          <div className="board-discipline">
            {shownDiscipline && !drivingDisciplines.has(shownDiscipline) && (
              <img src={`/images/leaderboard/saddles/${shownDiscipline}.webp`} alt="" />
            )}
            <Select
              className="board-discipline__choice"
              style={{
                backgroundImage: 'var(--standings-choice-arrow), var(--standings-brass-choice)',
                backgroundPosition: 'right 0.5rem center, 0 0',
              }}
              aria-label="Choose a discipline"
              value={shownDiscipline}
              onChange={(event) => onDisciplineChange(event.target.value)}
              placeholder={shownDiscipline ? undefined : 'Choose a discipline'}
              options={DISCIPLINES.map(({ id: value, name }) => ({ value, label: name }))}
            />
          </div>
        ) : (
          <div className="board-plates__group" role="group" aria-label="What is counted">
            {signs[openIndex]?.boards.map((board) => (
              <button
                key={board.category}
                type="button"
                className="brass-plate"
                aria-pressed={board.category === category}
                onClick={() => open(board.category)}
              >
                {board.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
