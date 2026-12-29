/**
 * The drawn show platform under the winners (Equoria-yaagy.3): planks, a lit front edge
 * and straw. A stand-in until the show ground is painted. All of it is ornament, worked
 * out once when the file loads: nothing is measured on screen.
 */
import { useId } from 'react';
import './standings.css';
import './standingsLayouts.css';

type Random = (_from: number, _to: number) => number;

/** The same "random" straw every time, so the platform never changes between visits. */
function makeRandom(seed: number): Random {
  let state = seed;
  return (from, to) => {
    state = (state * 16807) % 2147483647;
    return from + ((to - from) * state) / 2147483647;
  };
}

const strawColors = 5;

/** Straw as one path per color, so a platform stays a handful of shapes. */
function makeStraw(random: Random) {
  const paths: string[] = Array.from({ length: strawColors }, () => '');
  const stalk = (x0: number, y0: number, x1: number, y1: number, lift: number) => {
    const at = (value: number) => value.toFixed(1);
    paths[Math.floor(random(0, strawColors - 0.001))] +=
      `M${at(x0)} ${at(y0)}Q${at((x0 + x1) / 2)} ${at(Math.min(y0, y1) - lift)} ${at(x1)} ${at(y1)}`;
  };
  return {
    paths,
    loose(x: number, y: number) {
      const angle = random(-0.55, 0.55);
      const length = random(7, 19);
      const x1 = x + Math.cos(angle) * length;
      stalk(x, y, x1, y + Math.sin(angle) * length * 0.45, random(0, 2.5));
    },
    tuft(x: number, y: number, size: number) {
      for (let i = 0; i < size * 1.25; i++) {
        const direction = random(0, 1) < 0.5 ? -1 : 1;
        const x0 = x + random(-size * 0.55, size * 0.55);
        const y0 = y + random(-2.5, 3);
        const length = random(size * 0.35, size * 0.95);
        const y1 = y0 + random(-length * 0.22, length * 0.2);
        stalk(x0, y0, x0 + direction * length, y1, random(0, 5));
      }
    },
  };
}

const StrawPaths = ({ paths }: { paths: string[] }) => (
  <>
    {paths.map((d, i) => (
      <path key={i} className={`standings-straw standings-straw--${i + 1}`} d={d} />
    ))}
  </>
);

interface PlatformSize {
  width: number;
  /** How far the back edge draws in on each side. */
  inset: number;
  /** From the back edge to the front edge. */
  deck: number;
  /** The height of the front edge itself. */
  lip: number;
  /** Where the plinths stand, down from the back edge. */
  ground: number;
}

function drawPlatform(size: PlatformSize, tufts: number[]) {
  const { width, inset, deck, ground } = size;
  const random = makeRandom(41);
  const middle = width / 2;
  let seams = '';
  for (let x = 46; x < width - 20; x += random(58, 84)) {
    const back = middle + ((x - middle) * (width - 2 * inset)) / width;
    seams += `M${back.toFixed(1)} 0L${x.toFixed(1)} ${deck}`;
  }
  const straw = makeStraw(random);
  for (let i = 0; i < width / 26; i++) {
    straw.loose(random(16, width - 28), random(ground - 2, deck - 3));
  }
  tufts.forEach((x) => straw.tuft(x, deck - 6, 9));
  return { ...size, seams, straw: straw.paths };
}

const platforms = {
  /** All three plinths on one platform. */
  wide: drawPlatform({ width: 830, inset: 22, deck: 70, lip: 9, ground: 46 }, [170, 390, 700]),
  /** One row of a phone. */
  narrow: drawPlatform({ width: 384, inset: 12, deck: 46, lip: 10, ground: 34 }, [110, 290]),
};

/** The height of each shape is fixed in the style sheet; only the width gives. */
export function StandPlatform({
  shape,
  className = '',
}: {
  shape: keyof typeof platforms;
  className?: string;
}) {
  const id = useId();
  const { width, inset, deck, lip, seams, straw } = platforms[shape];
  return (
    <svg
      className={`stand-platform stand-platform--${shape} ${className}`}
      viewBox={`0 0 ${width} ${deck + lip}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}deck`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--standings-deck-back)' }} />
          <stop offset=".55" style={{ stopColor: 'var(--standings-deck-middle)' }} />
          <stop offset="1" style={{ stopColor: 'var(--standings-deck-front)' }} />
        </linearGradient>
        <linearGradient id={`${id}lip`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--standings-deck-middle)' }} />
          <stop offset="1" style={{ stopColor: 'var(--standings-wood-shadow)' }} />
        </linearGradient>
      </defs>
      <path d={`M${inset} 0H${width - inset}L${width} ${deck}H0Z`} fill={`url(#${id}deck)`} />
      <path className="stand-platform__seam-light" d={seams} transform="translate(1.7 0)" />
      <path className="stand-platform__seam" d={seams} />
      <path className="stand-platform__back" d={`M${inset} .5H${width - inset}`} />
      <rect y={deck} width={width} height={lip} fill={`url(#${id}lip)`} />
      <path className="stand-platform__edge" d={`M0 ${deck + 1}H${width}`} />
      <StrawPaths paths={straw} />
    </svg>
  );
}

const footStraw = makeStraw(makeRandom(97));
footStraw.tuft(34, 12, 17);
footStraw.tuft(34, 9, 10);

/** Straw against both feet of a plinth. */
export const PlinthStraw = () => (
  <>
    {['left', 'right'].map((side) => (
      <svg
        key={side}
        className={`stand-tuft stand-tuft--${side}`}
        viewBox="0 0 68 20"
        aria-hidden="true"
      >
        <ellipse className="stand-tuft__bed" cx="34" cy="13" rx="16" ry="3.4" />
        <StrawPaths paths={footStraw.paths} />
      </svg>
    ))}
  </>
);

/**
 * The boarded front below the platform, down to the foot of the screen. It fills the box
 * its `className` gives it.
 */
export const PlatformFront = ({ className = '' }: { className?: string }) => (
  <div className={`platform-front ${className}`} aria-hidden="true" />
);
