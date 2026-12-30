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
 * Whether a click from the kind of pointer `from` can be the end of a press by `kind`.
 * Where either names none, it can.
 */
const couldEnd = (from: string, kind: string) => !from || !kind || from === kind;

/**
 * A click spends only when every press it could be the end of began with the terms now
 * shown: for a pointer's click, each press that kind of pointer (mouse, finger or pen; any
 * kind when the click names none) still holds and the one it lifted last; for the space
 * bar's, its own (Equoria-gt5pt). A doubt costs one press and not the button: a lifted press
 * answers for one click, and a held one, once it has, stands aside for a press that has not.
 */
function pressRecord(shownNow: () => string) {
  /** By pointer: the presses not yet lifted, and whether a click has weighed each. */
  const down = new Map<number, { kind: string; terms: string; isAnswered?: boolean }>();
  /** By kind of pointer: the press lifted last, whose click is still to come or never will. */
  const lifted = new Map<string, string>();
  /** The space bar clicks when it comes up. `null`: it went down somewhere else. */
  let spaceDown: string | null | undefined;
  let spaceUp: string | null | undefined;
  /** A pointerdown came, so the mousedown after it tells nothing new. */
  let isAnnounced = false;

  /** Gives the terms of each press a click from `from` could end. */
  const weigh = (from: string) => {
    const terms: string[] = [];
    for (const [kind, then] of lifted) {
      if (!couldEnd(from, kind)) continue;
      terms.push(then);
      lifted.delete(kind);
    }
    // A held press is kept until it is heard to end: it may be the one that clicks next.
    const held = [...down.values()].filter(({ kind }) => couldEnd(from, kind));
    const unanswered = held.filter(({ isAnswered }) => !isAnswered);
    for (const press of terms.length || unanswered.length ? unanswered : held) {
      terms.push(press.terms);
      press.isAnswered = true;
    }
    return terms;
  };

  return {
    watch: {
      onPointerDown: ({ pointerId, pointerType, isPrimary }: PointerEvent) => {
        isAnnounced = true;
        // A first pointer of its kind: whatever that kind still seemed to hold has ended.
        if (isPrimary) {
          for (const [id, { kind }] of down) if (couldEnd(pointerType, kind)) down.delete(id);
        }
        down.set(pointerId, { kind: pointerType, terms: shownNow() });
      },
      onPointerUp: ({ pointerId, button }: PointerEvent) => {
        const press = down.get(pointerId);
        down.delete(pointerId);
        // The right button's press ends in no click.
        if (press && !(button > 0)) lifted.set(press.kind, press.terms);
      },
      onPointerCancel: ({ pointerId }: PointerEvent) => {
        down.delete(pointerId);
      },
      // Safari on a Mac can leave the pointerdown out after a list was used. After a touch
      // this comes late, with its pointer already lifted and waiting for the click.
      onMouseDown: ({ button }: MouseEvent) => {
        if (!isAnnounced && lifted.size === 0 && button === 0) {
          for (const [id, { kind }] of down) if (couldEnd('mouse', kind)) down.delete(id);
          down.set(unannounced, { kind: 'mouse', terms: shownNow() });
        }
        isAnnounced = false;
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (!event.repeat) {
          if (event.key === ' ') spaceDown = shownNow();
        } else if (event.key === 'Enter') event.preventDefault();
        // Held since before it reached here: nobody knows for which terms.
        else if (event.key === ' ' && spaceDown === undefined) spaceDown = null;
      },
      onKeyUp: ({ key }: KeyboardEvent) => {
        if (key !== ' ') return;
        spaceUp = spaceDown;
        spaceDown = undefined;
        // Its click comes at once or never.
        setTimeout(() => {
          spaceUp = undefined;
        });
      },
    },
    /** The terms of the presses behind this click; none for a click without a press. */
    take({ detail, nativeEvent }: UIEvent): (string | null)[] {
      const named = (nativeEvent as { pointerType?: string }).pointerType ?? '';
      const from = pointers.has(named) ? named : '';
      // A key's click, and one a screen reader makes, count no clicks and name no pointer.
      // Enter clicks as it goes down, so its press began with what is shown.
      if (detail === 0 && !from) {
        const then = spaceUp;
        spaceUp = undefined;
        return then === undefined ? [] : [then];
      }
      return weigh(from);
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
