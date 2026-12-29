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

/**
 * One wait to the player, however many follow straight on each other: the game's start,
 * the sign-in check, the page's code. Each on its own would make her wait three times as
 * long for a word. Times are performance.now()'s, which counts from the page's opening.
 */
const wait = { began: 0, ended: -Infinity, waiting: 0 };
/** A shorter break than this is one wait handing over to the next, not a page shown. */
const handOverMs = 1_000;
const goesOn = (now: number) => wait.waiting > 0 || now - wait.ended < handOverMs;

/** main.tsx, as it starts the game: she has been waiting since she opened the page. */
export function goOnWaitingFromPageOpening(): void {
  wait.began = 0;
  wait.ended = performance.now();
}

/** True once the wait that the component asking is part of has gone on too long. */
export function useIsSlow(): boolean {
  const [isSlow, setIsSlow] = useState(() => {
    const now = performance.now();
    return goesOn(now) && now - wait.began >= slowPageMs;
  });
  useEffect(() => {
    const now = performance.now();
    if (!goesOn(now)) wait.began = now;
    wait.waiting += 1;
    const timer = window.setTimeout(() => setIsSlow(true), wait.began + slowPageMs - now);
    return () => {
      window.clearTimeout(timer);
      wait.waiting -= 1;
      wait.ended = performance.now();
    };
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
