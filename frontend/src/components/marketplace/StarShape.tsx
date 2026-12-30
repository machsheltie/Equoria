/** The shortlist's star, drawn: the body letters hold neither star (Equoria-aqxv4.6). */
interface StarShapeProps {
  className?: string;
  /** Left out where the style sheet fills it. */
  isFilled?: boolean;
}

export function StarShape({ className, isFilled }: StarShapeProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-filled={isFilled || undefined}
    >
      <path d="M12 2.8l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7-5.9-3.6-5.9 3.6 1.6-6.7-5.2-4.5 6.8-.6z" />
    </svg>
  );
}
