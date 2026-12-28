/** A plain gold prize ribbon: a pleated rosette and two tails (Equoria-km1aw). */
const pleats = Array.from({ length: 16 }, (_, i) => i * 22.5);

export function GoldRibbon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 170" role="img" aria-label="Gold ribbon">
      <path className="gold-ribbon__tail" d="M44 78 L26 162 L44 150 L56 164 L64 84 Z" />
      <path className="gold-ribbon__tail" d="M76 78 L94 162 L76 150 L64 164 L56 84 Z" />
      {pleats.map((turn) => (
        <path
          key={turn}
          className="gold-ribbon__pleat"
          d="M60 60 L48 8 Q60 1 72 8 Z"
          transform={`rotate(${turn} 60 60)`}
        />
      ))}
      <circle className="gold-ribbon__rim" cx="60" cy="60" r="31" />
      <circle className="gold-ribbon__heart" cx="60" cy="60" r="25" />
      <path
        className="gold-ribbon__star"
        d="M60 42 L64.7 53.5 L77.1 54.4 L67.6 62.5 L70.6 74.6 L60 68 L49.4 74.6 L52.4 62.5 L42.9 54.4 L55.3 53.5 Z"
      />
    </svg>
  );
}
