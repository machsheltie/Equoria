/**
 * "We couldn’t read this horse again. Try Again", beside what was read before
 * (Equoria-dcpyc.12). Try Again waits while that read runs, and keeps keyboard focus; when it
 * fails again the words are written anew, so a screen reader says them again.
 */

interface ReadAgainProps {
  className: string;
  words: string;
  /** How many reads have failed. */
  failures?: number;
  reading: boolean;
  onTryAgain: () => void;
}

export function ReadAgain({ className, words, failures, reading, onTryAgain }: ReadAgainProps) {
  return (
    <p className={className} role="alert">
      <span key={failures}>{words}</span>{' '}
      <button
        type="button"
        className="tg-link"
        aria-disabled={reading || undefined}
        onClick={() => {
          if (!reading) onTryAgain();
        }}
      >
        Try Again
      </button>
    </p>
  );
}
