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
export const slowPageMs = 15_000;

/**
 * One wait to the player, however many follow straight on each other: the game's start,
 * the sign-in check, the page's code. Each on its own would make her wait three times as
 * long for a word. Times are performance.now()'s, which counts from the page's opening.
 *
 * index.html's card is there as this loads: then she has been waiting since she opened the
 * page, also before main.tsx starts the game.
 */
const wait = { began: 0, waiting: 0, isOver: !document.querySelector('.wait-screen--boot') };
/** The game has this long from its start to come to its first wait. */
const startMs = 1_000;
let cancelEnd = () => {};

/**
 * React puts the next wait in place of the last in one update, before the browser draws.
 * So when two frames pass with nothing waiting, a page has been shown and the wait is over.
 */
function endOnceDrawn(): void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      wait.isOver = true;
    });
  });
  cancelEnd = () => cancelAnimationFrame(frame);
}

/** main.tsx, as it starts the game: she has been waiting since she opened the page. */
export function goOnWaitingFromPageOpening(): void {
  wait.began = 0;
  wait.isOver = false;
  const timer = window.setTimeout(() => {
    wait.isOver = true;
  }, startMs);
  cancelEnd = () => window.clearTimeout(timer);
}

/**
 * Waits, and says when it has gone on too long; the answer ends this part of the wait.
 * `isNew` is for a move inside the game: that wait counts from the press, also when it
 * follows on another link's. Only when a page is still waiting on screen does it join that
 * wait. The game's own move from the sign-in check to the sign-in page does not: the check's
 * waiting screen has gone before the move begins, so a new 15 seconds start.
 */
export function startWait(onSlow: () => void, { isNew = false } = {}): () => void {
  cancelEnd();
  const now = performance.now();
  if (isNew ? wait.waiting === 0 : wait.isOver) wait.began = now;
  wait.isOver = false;
  wait.waiting += 1;
  const timer = window.setTimeout(onSlow, wait.began + slowPageMs - now);
  return () => {
    window.clearTimeout(timer);
    wait.waiting -= 1;
    if (wait.waiting === 0) endOnceDrawn();
  };
}

/** True once the wait going on has lasted so long that the card is due. */
export function isSlowCardDue(): boolean {
  return !wait.isOver && performance.now() - wait.began >= slowPageMs;
}

/** True once the wait that the component asking is part of has gone on too long. */
export function useIsSlow(): boolean {
  const [isSlow, setIsSlow] = useState(isSlowCardDue);
  useEffect(() => startWait(() => setIsSlow(true)), []);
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
