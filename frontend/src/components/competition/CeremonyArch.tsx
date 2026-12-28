/**
 * The carved and gilded arch round the Championship scene (Equoria-km1aw).
 *
 * The moulding is one path stroked from the outside in: gilt edge, dark wood, gilding, a groove
 * and a row of gold beads. It stretches to any window without thickening, and matches the
 * window's own elliptical top (championshipScene.css). The crest and corner blocks are drawn at
 * fixed sizes, so they never stretch with it.
 */

/** A half ellipse 36% high over straight sides, in a box of 1 by 1. */
const arch = 'M0 1V.36A.5 .36 0 0 1 1 .36V1Z';

const mouldings = ['edge', 'wood', 'gilt', 'groove', 'bed', 'beads'] as const;

function CornerBlock({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      className={`championship-arch__block championship-arch__block--${side}`}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <rect className="championship-arch__plate" x="2" y="2" width="44" height="44" rx="4" />
      <rect className="championship-arch__inlay" x="7" y="7" width="34" height="34" rx="2" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
        <path
          key={turn}
          className="championship-arch__petal"
          d="M24 24C19 18 20 11 24 9C28 11 29 18 24 24Z"
          transform={`rotate(${turn} 24 24)`}
        />
      ))}
      <circle className="championship-arch__boss" cx="24" cy="24" r="4.5" />
    </svg>
  );
}

/** The keystone: a four-pointed star between two carved scrolls. */
function Crest() {
  return (
    <svg
      className="championship-arch__crest"
      viewBox="0 0 160 72"
      aria-hidden="true"
      focusable="false"
    >
      {['', 'translate(160 0) scale(-1 1)'].map((turn) => (
        <g key={turn || 'left'} transform={turn || undefined}>
          <path
            className="championship-arch__scroll"
            d="M66 40C54 24 30 22 18 34C9 43 14 56 25 55C33 54 36 45 30 42C26 40 22 43 24 46"
          />
          <path
            className="championship-arch__leaf"
            d="M62 46C50 42 40 48 34 60C48 62 60 56 66 48Z"
          />
        </g>
      ))}
      <circle className="championship-arch__plate" cx="80" cy="36" r="22" />
      <circle className="championship-arch__inlay" cx="80" cy="36" r="17" />
      <path
        className="championship-arch__star"
        d="M80 4L86 30L108 36L86 42L80 68L74 42L52 36L74 30Z"
      />
    </svg>
  );
}

export function CeremonyArch() {
  return (
    <>
      <svg
        className="championship-arch"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="championship-gilt" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="championship-arch__lit" />
            <stop offset="0.3" className="championship-arch__mid" />
            <stop offset="0.55" className="championship-arch__lit" />
            <stop offset="0.8" className="championship-arch__dim" />
            <stop offset="1" className="championship-arch__mid" />
          </linearGradient>
        </defs>
        {mouldings.map((moulding) => (
          <path
            key={moulding}
            className={`championship-arch__${moulding}`}
            d={arch}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <Crest />
      <CornerBlock side="left" />
      <CornerBlock side="right" />
    </>
  );
}
