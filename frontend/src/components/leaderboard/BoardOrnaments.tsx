/**
 * The brass on the champions' board (Equoria-yaagy.4): the horseshoe and laurel over it and
 * the four corner pieces, drawn. Ornament only.
 */
import { useId } from 'react';

const leaves = [
  [46, 52, 28],
  [36, 45, 52],
  [33, 58, 6],
  [22, 40, 40],
  [20, 53, -8],
  [9, 38, 22],
];

const nails = [
  [72, 14],
  [66, 30],
  [70, 45],
  [80, 55],
  [100, 55],
  [110, 45],
  [114, 30],
  [108, 14],
];

export function BoardHorseshoe() {
  const brass = useId();
  const fill = `url(#${brass})`;
  return (
    <svg className="board-horseshoe" viewBox="0 0 180 66" aria-hidden="true">
      <defs>
        <linearGradient id={brass} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--standings-brass-light)' }} />
          <stop offset=".45" style={{ stopColor: 'var(--gold-primary)' }} />
          <stop offset="1" style={{ stopColor: 'var(--standings-brass-deep)' }} />
        </linearGradient>
      </defs>
      {leaves.map(([x, y, turn]) => (
        <g key={`${x}-${y}`} className="board-horseshoe__leaf" fill={fill}>
          <ellipse cx={x} cy={y} rx="9" ry="3.6" transform={`rotate(${turn} ${x} ${y})`} />
          <ellipse
            cx={180 - x}
            cy={y}
            rx="9"
            ry="3.6"
            transform={`rotate(${-turn} ${180 - x} ${y})`}
          />
        </g>
      ))}
      <path
        className="board-horseshoe__iron"
        fill={fill}
        d="M70 4 C56 22 60 62 90 62 C120 62 124 22 110 4 L99 8 C108 24 108 48 90 48 C72 48 72 24 81 8 Z"
      />
      {nails.map(([x, y]) => (
        <circle key={`${x}-${y}`} className="board-horseshoe__nail" cx={x} cy={y} r="2" />
      ))}
      <path
        className="board-horseshoe__star"
        d="M90 16 L93 26 L103 29 L93 32 L90 42 L87 32 L77 29 L87 26 Z"
      />
    </svg>
  );
}

export function BoardCorners() {
  return (
    <>
      {['tl', 'tr', 'bl', 'br'].map((corner) => (
        <svg
          key={corner}
          className={`board-corner board-corner--${corner}`}
          viewBox="0 0 34 34"
          aria-hidden="true"
        >
          <path d="M2 2 H32 C32 6 28 9 24 9 H15 C11 9 9 11 9 15 V24 C9 28 6 32 2 32 Z" />
          <circle cx="7" cy="7" r="2.4" />
          <circle cx="25" cy="5.5" r="1.6" />
          <circle cx="5.5" cy="25" r="1.6" />
        </svg>
      ))}
    </>
  );
}
