/**
 * The winners' yard the Championship horse stands in (Equoria-km1aw), drawn in the game because
 * no painting of an empty show yard exists yet: far pines, a moonlit paddock rail with two
 * lanterns, the raked footing the horse stands on, and grass with blue flowers in front.
 *
 * The drawing fills the width of the arch and is never stretched or cut at its top: its box is at
 * least as high as its proportions ask (championshipScene.css). A narrow phone shows only the
 * middle of it (xMidYMax slice), where the horse fills the yard and the lanterns are not missed.
 */

const posts = [0, 85, 170, 255, 340, 425, 510, 595, 680];
const lanterns = [85, 595];

/** Pines along the far side, as [x, height]. */
const pines = [
  [8, 34],
  [34, 22],
  [62, 40],
  [94, 18],
  [122, 30],
  [152, 16],
  [196, 12],
  [236, 20],
  [268, 10],
  [306, 14],
  [372, 12],
  [408, 22],
  [446, 12],
  [484, 18],
  [528, 28],
  [558, 16],
  [590, 42],
  [622, 24],
  [648, 36],
  [674, 26],
];

/** Tufts of grass along the front, as [x, y]; the frame covers the lowest 20 or so units. */
const tufts = [
  [22, 168],
  [74, 156],
  [128, 172],
  [176, 180],
  [204, 172],
  [478, 176],
  [512, 166],
  [552, 180],
  [606, 154],
  [656, 170],
];

const flowers = [
  [52, 160],
  [64, 172],
  [142, 163],
  [188, 170],
  [200, 177],
  [492, 176],
  [530, 169],
  [540, 158],
  [622, 164],
  [638, 152],
];

export function WinnersGround() {
  return (
    <svg
      className="championship-ground"
      viewBox="0 0 680 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="championship-meadow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="championship-ground__meadow-far" />
          <stop offset="1" className="championship-ground__meadow-near" />
        </linearGradient>
        <radialGradient id="championship-footing" cx="0.5" cy="0.45" r="0.55">
          <stop offset="0" className="championship-ground__footing-lit" />
          <stop offset="0.6" className="championship-ground__footing-mid" />
          <stop offset="1" className="championship-ground__footing-edge" />
        </radialGradient>
        <radialGradient id="championship-lamplight">
          <stop offset="0" className="championship-ground__lamp-near" />
          <stop offset="1" className="championship-ground__lamp-far" />
        </radialGradient>
      </defs>

      {pines.map(([x, height]) => (
        <path
          key={x}
          className="championship-ground__pine"
          d={`M${x} ${64 - height}l7 ${height * 0.4}h-3l9 ${height * 0.35}h-4l11 ${height * 0.35}H${x - 20}l11-${height * 0.35}h-4l9-${height * 0.35}h-3Z`}
        />
      ))}
      <path fill="url(#championship-meadow)" d="M0 62C110 54 220 66 340 60S570 54 680 62V200H0Z" />

      <path className="championship-ground__rail" d="M0 58H680M0 74H680" />
      {posts.map((x) => (
        <path key={x} className="championship-ground__post" d={`M${x} 49V92`} />
      ))}
      {lanterns.map((x) => (
        <g key={x} transform={`translate(${x} 44)`}>
          <circle r="38" fill="url(#championship-lamplight)" />
          <path className="championship-ground__lamp-iron" d="M-7-9L0-16L7-9ZM-6 11H6V15H-6Z" />
          <path className="championship-ground__lamp-glass" d="M-6-9H6L4 11H-4Z" />
        </g>
      ))}

      <ellipse cx="340" cy="152" rx="292" ry="62" fill="url(#championship-footing)" />
      <path
        className="championship-ground__rake"
        d="M96 148C150 112 530 112 584 148M132 170C200 196 480 196 548 170M190 133C260 118 420 118 490 133M230 188C290 198 390 198 450 188"
      />

      {tufts.map(([x, y]) => (
        <path
          key={x}
          className="championship-ground__tuft"
          d={`M${x - 16} 204Q${x - 12} ${y + 6} ${x - 15} ${y - 2}Q${x - 4} ${y + 6} ${x - 3} 196Q${x - 2} ${y - 6} ${x + 3} ${y - 12}Q${x + 6} ${y} ${x + 4} 196Q${x + 8} ${y + 2} ${x + 17} ${y - 4}Q${x + 13} ${y + 8} ${x + 17} 204Z`}
        />
      ))}
      {flowers.map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((turn) => (
            <ellipse
              key={turn}
              className="championship-ground__petal"
              cy="-3.2"
              rx="2"
              ry="3.2"
              transform={`rotate(${turn})`}
            />
          ))}
          <circle className="championship-ground__eye" r="1.5" />
        </g>
      ))}
    </svg>
  );
}
