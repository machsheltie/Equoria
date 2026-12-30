/**
 * A press that spends must be meant for the terms on the button (Equoria-aqxv4.6). When a
 * refusal has just changed them, the key still held down, the second click of a double click
 * and a press begun before are all meant for the terms of before.
 *
 * Spread `watch` on the button, or on the form around it, and ask `isFresh` in its onClick.
 * Where a key chooses by itself, ask `isFresh` in its onKeyDown; `watch` is then not needed.
 */
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type UIEvent,
} from 'react';

/** Nobody has read new terms sooner than this. */
const newTermsPauseMs = 500;

/** What the click of a pointer's press says it came from. */
const pointers = new Set(['mouse', 'touch', 'pen']);

/** Stands for a mouse press that came without a pointerdown, which has no number. */
const unannounced = -1;

/**
 * The presses under way on one control, each with the terms it began with. It keeps them
 * until it ends, whatever other keys, pointers and fingers do meanwhile (Equoria-gt5pt).
 * A press that never ends in a click is left here and stands in nobody's way.
 */
function pressRecord(shownNow: () => string) {
  /** By pointer: the presses not yet lifted. */
  const down = new Map<number, string>();
  /** Of the pointer lifted last: the next pointer's click is its own. */
  let lifted: string | undefined;
  /** The space bar clicks when it comes up, for the terms shown when it went down. */
  let spaceDown: string | undefined;
  let spaceUp: string | undefined;
  /** A pointerdown came, so the mousedown after it tells nothing new. */
  let isAnnounced = false;

  return {
    watch: {
      onPointerDown: ({ pointerId }: PointerEvent) => {
        isAnnounced = true;
        down.set(pointerId, shownNow());
      },
      onPointerUp: ({ pointerId, button }: PointerEvent) => {
        const began = down.get(pointerId);
        down.delete(pointerId);
        // The right button's press ends in no click.
        if (began !== undefined && !(button > 0)) lifted = began;
      },
      onPointerCancel: ({ pointerId }: PointerEvent) => {
        down.delete(pointerId);
      },
      // Safari on a Mac can leave the pointerdown out after a list was used. After a touch
      // this comes late, with its pointer already lifted and waiting for the click.
      onMouseDown: ({ button }: MouseEvent) => {
        if (!isAnnounced && lifted === undefined && button === 0) {
          down.clear();
          down.set(unannounced, shownNow());
        }
        isAnnounced = false;
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.repeat) {
          if (event.key === 'Enter') event.preventDefault();
        } else if (event.key === ' ') spaceDown = shownNow();
      },
      onKeyUp: ({ key }: KeyboardEvent) => {
        if (key !== ' ') return;
        spaceUp = spaceDown;
        // Its click comes at once or never.
        setTimeout(() => {
          spaceUp = undefined;
        });
      },
    },
    /** The terms the press behind this click began with; none for a click without a press. */
    take({ detail, nativeEvent }: UIEvent): string[] {
      const from = (nativeEvent as { pointerType?: string }).pointerType ?? '';
      // A key's click, and one a screen reader makes, count no clicks and name no pointer.
      // Enter clicks as it goes down, so its press began with what is shown.
      if (detail === 0 && !pointers.has(from)) {
        const began = spaceUp;
        spaceUp = undefined;
        return began === undefined ? [] : [began];
      }
      // A click with no pointerup before it may be of any press still down.
      const began = lifted === undefined ? [...down.values()] : [lifted];
      if (lifted === undefined) down.clear();
      lifted = undefined;
      return began;
    },
  };
}

/**
 * `terms` is everything the press would agree to, in one string. `readFirst` is the part of it
 * that must also have stood for the pause, all of it unless said.
 */
export function useFreshPress(terms: string, readFirst = terms) {
  const shown = useRef(terms);
  const read = useRef(readFirst);
  const changedAt = useRef(-Infinity);

  useLayoutEffect(() => {
    shown.current = terms;
    if (read.current === readFirst) return;
    read.current = readFirst;
    changedAt.current = performance.now();
  }, [terms, readFirst]);

  return useMemo(() => {
    const presses = pressRecord(() => shown.current);
    return {
      watch: presses.watch,
      isFresh: (event: UIEvent) => {
        // Taken whatever the answer: this press has ended.
        const began = presses.take(event);
        return (
          event.detail <= 1 &&
          began.every((then) => then === shown.current) &&
          performance.now() >= changedAt.current + newTermsPauseMs
        );
      },
    };
  }, []);
}
