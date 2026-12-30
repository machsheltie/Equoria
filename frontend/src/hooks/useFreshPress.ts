/**
 * A press that spends must be meant for the terms on the button (Equoria-aqxv4.6). When a
 * refusal has just changed them, the key still held down, the second click of a double click
 * and a press begun before are all meant for the terms of before.
 *
 * Spread `watch` on the button, or on the form around it, and ask `isFresh` in its onClick.
 * Where a key chooses by itself, ask `isFresh` in its onKeyDown; `watch` is then not needed.
 */
import {
  useEffect,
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

/** A lifted press clicks within this time (a touch waits for a double tap), or not at all. */
const clickDelayMs = 500;

interface Press {
  /** Which pointer; there is one mouse. */
  by: number | 'mouse';
  kind: string;
  terms: string;
  liftedAt?: number;
}

const whoOf = ({ pointerId, pointerType }: { pointerId: number; pointerType: string }) =>
  pointerType === 'mouse' ? 'mouse' : pointerId;

/** Whether a press may still click: it is held, or was lifted just now. */
const mayClick = ({ liftedAt }: Press) =>
  liftedAt === undefined || performance.now() < liftedAt + clickDelayMs;

/**
 * Every press that began on the button, with the terms it began with. No click counts while
 * a press for other terms may still click (Equoria-gt5pt), unless the click names another
 * kind of pointer, or is a key's. A refused click settles nothing about a held press: that one
 * ends when it is lifted or cancelled, or when its pointer begins another. The lift is heard
 * wherever it happens; one that is not, because the window was left, shows as soon as the
 * mouse moves again with no button down.
 */
function pressRecord(shownNow: () => string) {
  let presses: Press[] = [];
  let spaceDown: string | undefined;
  /** The space bar clicks when it comes up; `null` when it went down somewhere else. */
  let spaceUp: string | null | undefined;
  /** A pointerdown came, so the mousedown after it tells nothing new. */
  let isAnnounced = false;

  const drop = (gone: Press | undefined) => {
    presses = presses.filter((press) => press !== gone);
  };
  const begin = (by: Press['by'], kind: string, isFirst: boolean) => {
    // The first finger on the glass says that every finger before it has been lifted. The
    // mouse clicks the moment it is lifted, so its press before this one is over in any case.
    const isOver = (press: Press) =>
      !mayClick(press) ||
      (by === 'mouse' && press.by === 'mouse') ||
      (press.liftedAt === undefined && (press.by === by || (isFirst && press.kind === kind)));
    presses = [...presses.filter((press) => !isOver(press)), { by, kind, terms: shownNow() }];
  };
  const end = (event: globalThis.PointerEvent) => {
    const { type, button, buttons } = event;
    const press = presses.find(({ by, liftedAt }) => by === whoOf(event) && liftedAt === undefined);
    if (!press) return;
    if (type === 'pointercancel') drop(press);
    // A second button of the mouse comes and goes as a move, with the first still down.
    else if (buttons) return;
    // The right button's press ends in no click either.
    else if (button > 0) drop(press);
    else press.liftedAt = performance.now();
  };

  /** Whether a pointer's click is meant for the terms now shown. */
  const isPointerMeant = (from: string) => {
    // Where either names no kind, the click can be the end of that press.
    const could = presses.filter(({ kind }) => !from || !kind || from === kind);
    const others = could.filter(({ terms }) => terms !== shownNow());
    const isMixed = others.length > 0 && others.length < could.length;
    // One lifted press has clicked now, when none of these is held. Which one does not
    // matter while they are all alike.
    if (!isMixed && could.every(({ liftedAt }) => liftedAt !== undefined)) drop(could[0]);
    return isMixed ? !others.some(mayClick) : others.length === 0;
  };

  return {
    listen() {
      const ends = ['pointerup', 'pointercancel', 'pointermove'] as const;
      ends.forEach((type) => window.addEventListener(type, end, true));
      return () => ends.forEach((type) => window.removeEventListener(type, end, true));
    },
    watch: {
      onPointerDown: (event: PointerEvent) => {
        isAnnounced = true;
        begin(whoOf(event), event.pointerType, event.isPrimary);
      },
      // Safari on a Mac can leave the pointerdown out after a list was used. Where there are
      // fingers or pens, a mousedown can be the late echo of one of those.
      onMouseDown: ({ button }: MouseEvent) => {
        if (!isAnnounced && button === 0 && presses.every(({ by }) => by === 'mouse')) {
          begin('mouse', 'mouse', true);
        }
        isAnnounced = false;
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.repeat && event.key === 'Enter') event.preventDefault();
        if (!event.repeat && event.key === ' ') spaceDown = shownNow();
      },
      onKeyUp: ({ key }: KeyboardEvent) => {
        if (key !== ' ') return;
        spaceUp = spaceDown ?? null;
        spaceDown = undefined;
        // Its click comes at once or never.
        setTimeout(() => {
          spaceUp = undefined;
        });
      },
    },
    /** Whether this click, which ends its press, is meant for the terms now shown. */
    isMeant({ detail, nativeEvent }: UIEvent): boolean {
      const named = (nativeEvent as { pointerType?: string }).pointerType ?? '';
      const from = pointers.has(named) ? named : '';
      if (detail > 0 || from) return isPointerMeant(from);
      // A key's click, and one a screen reader makes, count no clicks and name no pointer.
      // Enter clicks as it goes down, so its press began with what is shown.
      const then = spaceUp;
      spaceUp = undefined;
      return then === undefined || then === shownNow();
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

  const press = useMemo(() => {
    const presses = pressRecord(() => shown.current);
    return {
      listen: presses.listen,
      watch: presses.watch,
      isFresh: (event: UIEvent) =>
        // Asked first, whatever the rest says: this press has ended.
        presses.isMeant(event) &&
        event.detail <= 1 &&
        performance.now() >= changedAt.current + newTermsPauseMs,
    };
  }, []);
  useEffect(() => press.listen(), [press]);
  return press;
}
