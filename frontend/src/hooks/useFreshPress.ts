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

/** There is one mouse; each finger or pen has its number. */
type Pointer = number | 'mouse';

/**
 * Which terms each press began with (Equoria-gt5pt). A pointer clicks as its main button is
 * lifted, so a click ends the press whose lift was heard last. A new button for new terms would
 * not do: a tap clicks whatever is under the finger as it is lifted.
 */
function pressRecord(shownNow: () => string) {
  const began = new Map<Pointer, string>();
  let lifted: Pointer | undefined;
  let hasFingers = false;
  let spaceBegan: string | undefined;

  // With another button down already, the main one comes and goes as a move.
  const heard = ({ type, button, buttons, pointerType, pointerId }: PointerEvent) => {
    if (button !== 0) return;
    const pointer = pointerType === 'mouse' ? 'mouse' : pointerId;
    if (pointer !== 'mouse') hasFingers = true;
    if (type === 'pointerdown' || buttons & 1) began.set(pointer, shownNow());
    else lifted = pointer;
  };

  return {
    watch: {
      onPointerDown: heard,
      onPointerMove: heard,
      onPointerUp: heard,
      // Safari on a Mac can leave the pointerdown out after a list was used. Where there are
      // fingers, a mousedown can be the late echo of one.
      onMouseDown: ({ button }: MouseEvent) => {
        if (button === 0 && !hasFingers) began.set('mouse', shownNow());
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.repeat && event.key === 'Enter') event.preventDefault();
        if (!event.repeat && event.key === ' ') spaceBegan = shownNow();
      },
      // The space bar clicks as it comes up, unless it is stopped here.
      onKeyUp: (event: KeyboardEvent) => {
        if (event.key !== ' ') return;
        if (spaceBegan !== shownNow()) event.preventDefault();
        spaceBegan = undefined;
      },
    },
    /** Whether this click, which ends its press, is meant for the terms now shown. */
    isMeant({ detail, nativeEvent }: UIEvent): boolean {
      const { pointerType, pointerId } = nativeEvent as Partial<globalThis.PointerEvent>;
      // A key's, or one made by a screen reader: it is all of its press.
      if (detail === 0 && !pointerType) return true;
      // The number tells two fingers apart. WebKit names the mouse for a tap too.
      const isKnown = pointerType !== 'mouse' && pointerId !== undefined && began.has(pointerId);
      const pointer = isKnown ? pointerId : lifted;
      // With no lift heard it can be the end of any press, or of none.
      const terms = pointer === undefined ? [...began.values()] : [began.get(pointer)];
      if (pointer === undefined) began.clear();
      else began.delete(pointer);
      if (pointer === lifted) lifted = undefined;
      return terms.every((each) => each === shownNow());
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
    const { watch, isMeant } = pressRecord(() => shown.current);
    return {
      watch,
      isFresh: (event: UIEvent) =>
        // Asked first, whatever the rest says: this press has ended.
        isMeant(event) &&
        event.detail <= 1 &&
        performance.now() >= changedAt.current + newTermsPauseMs,
    };
  }, []);
}
