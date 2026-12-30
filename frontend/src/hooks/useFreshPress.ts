/**
 * A press that spends must be meant for the terms on the button (Equoria-aqxv4.6). When a
 * refusal has just changed them, the key still held down, the second click of a double click
 * and a press begun before are all meant for the terms of before.
 *
 * Spread `watch` on the button, or on the form around it, and ask `isFresh` in its onClick.
 * Where a key chooses by itself, ask `isFresh` in its onKeyDown; `watch` is then not needed.
 */
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type UIEvent } from 'react';

/** Nobody has read new terms sooner than this. */
const newTermsPauseMs = 500;

/**
 * `terms` is everything the press would agree to, in one string. `readFirst` is the part of it
 * that must also have stood for the pause, all of it unless said.
 */
export function useFreshPress(terms: string, readFirst = terms) {
  const shown = useRef(terms);
  const read = useRef(readFirst);
  const changedAt = useRef(-Infinity);
  const beganAt = useRef<string>(undefined);

  useLayoutEffect(() => {
    shown.current = terms;
    if (read.current === readFirst) return;
    read.current = readFirst;
    changedAt.current = performance.now();
  }, [terms, readFirst]);

  return useMemo(() => {
    const begin = () => {
      beganAt.current = shown.current;
    };
    return {
      watch: {
        onPointerDown: begin,
        // Safari on a Mac can leave the pointerdown out after a list was used. After a touch
        // this comes late, so it never moves a press that has begun.
        onMouseDown: () => {
          if (beganAt.current === undefined) begin();
        },
        onKeyDown: (event: KeyboardEvent) => {
          if (!event.repeat) begin();
          else if (event.key === 'Enter') event.preventDefault();
        },
      },
      isFresh: ({ detail }: UIEvent) => {
        // Undefined for a click without a press, as a screen reader makes it.
        const began = beganAt.current;
        beganAt.current = undefined;
        return (
          detail <= 1 &&
          (began === undefined || began === shown.current) &&
          performance.now() >= changedAt.current + newTermsPauseMs
        );
      },
    };
  }, []);
}
