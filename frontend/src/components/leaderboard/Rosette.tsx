/**
 * A show rosette in folded satin (Equoria-yaagy.3), drawn. It is ornament: the words
 * beside it always say what it means. Its size comes from the style sheet.
 */
import { useId } from 'react';
import './standings.css';

export type RosetteMetal = 'gold' | 'silver' | 'bronze' | 'navy' | 'plum';

export interface RosetteProps {
  metal: RosetteMetal;
  /** Short words in the middle, such as "1st". */
  text?: string;
  /** A star in the middle instead of words. */
  star?: boolean;
}

const point = (radius: number, angle: number) =>
  `${(50 + radius * Math.cos(angle)).toFixed(2)},${(50 + radius * Math.sin(angle)).toFixed(2)}`;

/** Folded satin: each pleat has a lit side and a shaded side. */
function drawPleats(radius: number, count: number, turn: number) {
  const half = Math.PI / count;
  const side = (direction: 1 | -1) =>
    Array.from({ length: count }, (_, i) => {
      const angle = 2 * half * i + turn;
      const outer = point(radius * 0.93, angle + direction * half);
      const bend = point(radius * 1.04, angle + (direction * half) / 2);
      return `M50,50 L${outer} Q${bend} ${point(radius, angle)} Z`;
    }).join('');
  return { lit: side(-1), shaded: side(1) };
}

const outerPleats = drawPleats(48, 22, 0);
const innerPleats = drawPleats(34, 16, 0.19);

const tails = [
  { ribbon: 'M37 66 L17 123 L30 118 L37 130 L55 76 Z', fold: 'M41 72 L27 113' },
  { ribbon: 'M63 66 L83 123 L70 118 L63 130 L45 76 Z', fold: 'M59 72 L73 113' },
];

const lit = { stopColor: 'var(--rosette-lit)' };
const satin = { stopColor: 'var(--rosette-satin)' };
const shade = { stopColor: 'var(--rosette-shade)' };

export default function Rosette({ metal, text, star = false }: RosetteProps) {
  const id = useId();
  const paint = (name: string) => `url(#${id}${name})`;
  return (
    <svg
      className={`standings-rosette standings-rosette--${metal}`}
      viewBox="0 0 100 132"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${id}lit`} gradientUnits="userSpaceOnUse" cx="38" cy="32" r="70">
          <stop offset=".25" style={lit} />
          <stop offset="1" style={satin} />
        </radialGradient>
        <radialGradient id={`${id}shaded`} gradientUnits="userSpaceOnUse" cx="38" cy="32" r="74">
          <stop offset=".2" style={satin} />
          <stop offset="1" style={shade} />
        </radialGradient>
        <linearGradient id={`${id}tail`}>
          <stop offset="0" style={shade} />
          <stop offset=".35" style={satin} />
          <stop offset=".55" style={lit} />
          <stop offset="1" style={shade} />
        </linearGradient>
        <radialGradient id={`${id}middle`} cx=".38" cy=".32" r=".8">
          <stop offset="0" style={{ stopColor: 'var(--rosette-middle-lit)' }} />
          <stop offset="1" style={{ stopColor: 'var(--rosette-middle)' }} />
        </radialGradient>
      </defs>
      {tails.map(({ ribbon, fold }) => (
        <g key={fold}>
          <path className="standings-rosette__tail" d={ribbon} fill={paint('tail')} />
          <path className="standings-rosette__fold" d={fold} />
        </g>
      ))}
      <path d={outerPleats.lit} fill={paint('lit')} />
      <path d={outerPleats.shaded} fill={paint('shaded')} />
      <circle className="standings-rosette__gap" cx="50" cy="50" r="35" />
      <path d={innerPleats.lit} fill={paint('lit')} />
      <path d={innerPleats.shaded} fill={paint('shaded')} />
      <circle
        className="standings-rosette__middle"
        cx="50"
        cy="50"
        r="23.5"
        fill={paint('middle')}
      />
      <circle className="standings-rosette__stitches" cx="50" cy="50" r="18.5" />
      {star && (
        <path
          className="standings-rosette__star"
          d="M50 34 L54 46 L66 50 L54 54 L50 66 L46 54 L34 50 L46 46 Z"
        />
      )}
      {text && (
        <text className="standings-rosette__text" x="50" y="56" textAnchor="middle">
          {text}
        </text>
      )}
    </svg>
  );
}
