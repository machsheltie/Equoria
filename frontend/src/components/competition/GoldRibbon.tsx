/**
 * The winner's gold rosette (Equoria-km1aw): two rows of pleats, a horseshoe in the middle and
 * three tails, hung from a brass nail.
 */
const around = (count: number) => Array.from({ length: count }, (_, i) => (360 / count) * i);

const nailHoles = [
  [55, 79],
  [53, 68],
  [58, 58],
  [70, 54],
  [82, 58],
  [87, 68],
  [85, 79],
];

export function GoldRibbon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 140 224" role="img" aria-label="Gold ribbon">
      <path className="gold-ribbon__tail" d="M50 92L14 196L34 190L46 208L72 104Z" />
      <path className="gold-ribbon__tail" d="M90 92L126 196L106 190L94 208L68 104Z" />
      <path className="gold-ribbon__sheen" d="M52 104L28 180M88 104L112 180" />
      <path className="gold-ribbon__tail" d="M52 100L50 220L70 204L90 220L88 100Z" />
      <path className="gold-ribbon__sheen" d="M60 112L59 204M80 112L81 204" />

      {around(24).map((turn) => (
        <g key={turn} transform={`rotate(${turn} 70 70)`}>
          <path className="gold-ribbon__pleat" d="M70 70L60 12Q70 2 80 12Z" />
          <path className="gold-ribbon__fold" d="M70 70L70 7Q76 8 80 12Z" />
        </g>
      ))}
      {around(18).map((turn) => (
        <g key={turn} transform={`rotate(${turn + 10} 70 70)`}>
          <path className="gold-ribbon__pleat" d="M70 70L61 27Q70 18 79 27Z" />
          <path className="gold-ribbon__fold" d="M70 70L70 22Q76 23 79 27Z" />
        </g>
      ))}

      <circle className="gold-ribbon__rim" cx="70" cy="70" r="34" />
      <circle className="gold-ribbon__beads" cx="70" cy="70" r="30" />
      <circle className="gold-ribbon__heart" cx="70" cy="70" r="26" />
      <path
        className="gold-ribbon__shoe"
        d="M57 84C52 76 50 62 58 55C65 49 75 49 82 55C90 62 88 76 83 84"
      />
      {nailHoles.map(([x, y]) => (
        <circle key={`${x}-${y}`} className="gold-ribbon__hole" cx={x} cy={y} r="1.4" />
      ))}

      <circle className="gold-ribbon__nail" cx="70" cy="9" r="6" />
    </svg>
  );
}
