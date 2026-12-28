/**
 * What a wait for a page turns into when it goes on too long (Equoria-f0wo0). The
 * waiting screen is the night sky and a small word, which is no place to leave a
 * player when a server has gone quiet: it says so and offers Try Again. The wait goes
 * on underneath, so a page that comes after all still takes this card's place.
 *
 * index.html says the same in the same words for a game that never starts at all, and
 * holds the card's styles.
 */
import { useEffect, useRef, useState } from 'react';

/** As long as index.html waits before it says the same. */
const slowPageMs = 15_000;

/** True once the component that asks has been waiting too long. */
export function useIsSlow(): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), slowPageMs);
    return () => window.clearTimeout(timer);
  }, []);
  return isSlow;
}

export function SlowPage() {
  const heading = useRef<HTMLHeadingElement>(null);
  // As ErrorCard does: a keyboard or screen-reader player lands on what happened,
  // unless another control already holds focus.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="wait-screen">
      <div className="wait-card" role="alert">
        <h1 ref={heading} tabIndex={-1} className="wait-card__title">
          This page is taking too long
        </h1>
        <p className="wait-card__words">
          The stable has not answered. You can try again, or wait a little longer.
        </p>
        <button
          type="button"
          className="wait-card__action"
          onClick={() => window.location.reload()}
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
