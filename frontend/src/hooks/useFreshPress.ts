/**
 * A press that spends must be meant for the terms on the button (Equoria-aqxv4.6). When a
 * refusal has just changed them, the key still held down, the second click of a double click
 * and a press begun before are all meant for the terms of before. So is one made while the page
 * was busy with the redraw, which hears of it only afterwards (Equoria-s942n).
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

/**
 * A browser puts the click of a tap in line sooner than this after the lift. Whatever was done
 * later than that is heard after the click, however slow the page is.
 */
const clickIsDueMs = 500;

/**
 * How long ago something was done. The page can hear of it much later, and the browser's stamp
 * says how long it waited; not every browser stamps by the clock of performance.now.
 * A stamp that makes no sense, such as 0 or one still to come, counts as long ago.
 */
const doneAgo = ({ timeStamp }: Event) => Math.abs(new Event('now').timeStamp - timeStamp);

/** Every browser has this clock of its frames. Where it is missing, as in jsdom, none is drawn. */
const drawsFrames = () => 'timeline' in document;

/**
 * Runs `then` once what the page holds now has been painted: the callback of a frame comes
 * before that frame is painted, the one of the next frame after. A hidden tab draws no frame
 * until it is back. Returns what calls it off.
 */
function afterPaint(then: () => void) {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(then);
  });
  return () => cancelAnimationFrame(frame);
}

/** There is one mouse, or a device that is not said; each finger or pen has its number. */
type Pointer = number | 'mouse';
/** A key's click, or one made by a screen reader: nothing can slide under it. */
const isByKey = ({ detail, nativeEvent }: UIEvent) =>
  detail === 0 && !(nativeEvent as Partial<globalThis.PointerEvent>).pointerType;
/** When something was done, and when the page heard of it. */
type Moment = { done: number; heard: number };
/** `terms` are those it was made for, when that is known. */
type Press = { pointer: Pointer; terms?: string; lifted?: Moment };

/** The mouse clicks as it is lifted, or never. */
const canStillClick = ({ pointer, lifted }: Press, now: Moment) =>
  !lifted ||
  (pointer !== 'mouse' &&
    Math.min(now.done - lifted.done, now.heard - lifted.heard) < clickIsDueMs);

/**
 * Which terms each press began with (Equoria-gt5pt). WebKit and Firefox do not say which finger
 * a click belongs to, so it must fit every press that was lifted and can still click. A new
 * button for new terms would not do: a tap clicks whatever is under the finger as it is lifted.
 */
function pressRecord(
  shownNow: () => string,
  isMadeSince: (_event: Event) => boolean,
  hasRested: (_event: Event, _isFinger: boolean) => boolean
) {
  let presses: Press[] = [];
  /** Or a device that is not said, which can be one. */
  let hasFingers = false;
  let spaceBegan: string | undefined;
  /** An Enter from before these terms: a browser may stamp its click as the page hears it. */
  let isEnterLate = false;

  // What is made before these terms were shown was meant for others, nobody knows which.
  const termsOf = ({ nativeEvent }: UIEvent) => (isMadeSince(nativeEvent) ? shownNow() : undefined);

  const heldBy = (pointer: Pointer) =>
    presses.find((press) => press.pointer === pointer && !press.lifted);
  const begin = (pointer: Pointer, event: UIEvent, mayBeFinger: boolean) => {
    const before = heldBy(pointer);
    const terms = hasRested(event.nativeEvent, mayBeFinger) ? termsOf(event) : undefined;
    presses = [...presses.filter((press) => press !== before), { pointer, terms }];
  };

  // With another button down already, the main one comes and goes as a move.
  const heard = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const isFinger = event.pointerType === 'touch' || event.pointerType === 'pen';
    const pointer = isFinger ? event.pointerId : 'mouse';
    // A device that does not say what it is can be a finger.
    const mayBeFinger = event.pointerType !== 'mouse';
    if (mayBeFinger) hasFingers = true;
    const now = { done: event.timeStamp, heard: performance.now() };
    presses = presses.filter((press) => canStillClick(press, now));
    if (event.type === 'pointerdown' || event.buttons & 1) begin(pointer, event, mayBeFinger);
    else {
      const press = heldBy(pointer);
      // In the order of the lifts.
      presses = [
        ...presses.filter((each) => each !== press),
        { pointer, terms: press?.terms, lifted: now },
      ];
    }
  };

  return {
    watch: {
      onPointerDown: heard,
      onPointerMove: heard,
      onPointerUp: heard,
      // Safari on a Mac can leave the pointerdown out after a list was used. Where there are
      // fingers, a mousedown can be the late echo of one.
      onMouseDown: (event: MouseEvent) => {
        if (event.button === 0 && !hasFingers) begin('mouse', event, false);
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.repeat && event.key === 'Enter') event.preventDefault();
        if (event.repeat) return;
        if (event.key === 'Enter') isEnterLate = !isMadeSince(event.nativeEvent);
        if (event.key === ' ') spaceBegan = termsOf(event);
      },
      // The space bar clicks as it comes up, unless it is stopped here.
      onKeyUp: (event: KeyboardEvent) => {
        if (event.key !== ' ') return;
        if (spaceBegan !== shownNow()) event.preventDefault();
        spaceBegan = undefined;
      },
    },
    /** Whether this click, which ends its press, is meant for the terms now shown. */
    isMeant(event: UIEvent): boolean {
      const { pointerType, pointerId } = event.nativeEvent as Partial<globalThis.PointerEvent>;
      // It is all of its press.
      if (isByKey(event)) {
        const isInTime = !isEnterLate;
        isEnterLate = false;
        return isInTime;
      }
      const isMeantBy = (some: Press[]) => some.every(({ terms }) => terms === shownNow());
      // The number tells two fingers apart. WebKit names the mouse for a tap too.
      const named = presses.filter(
        ({ pointer }) => pointerType !== 'mouse' && pointer === pointerId
      );
      const maybe = named.length > 0 ? named : presses.filter(({ lifted }) => lifted);
      const last = maybe.at(-1);
      if (!last) {
        // With no lift heard it can be the end of any press, or of none.
        const held = presses;
        presses = [];
        return isMeantBy(held);
      }
      // The mouse clicks at once. A finger's click can be that of any of them, so when their
      // terms differ nobody knows which are still to come.
      const ended = last.pointer === 'mouse' ? last : maybe[0];
      const isSure = ended === last || maybe.every(({ terms }) => terms === last.terms);
      presses = presses
        .filter((press) => press !== ended)
        .map((press) =>
          isSure || !maybe.includes(press) ? press : { ...press, terms: undefined }
        );
      return isMeantBy(maybe);
    },
  };
}

/**
 * `terms` is everything the press would agree to, in one string. `readFirst` is the part of it
 * that must also have stood for the pause, all of it unless said.
 *
 * `restsAtFirst` is for a button that can appear under the finger that brought it: the second of
 * two taps on a row would press it. A pointer's press counts only when it began after the pause.
 * That runs from when the button came, not from its paint, so a slow page does not prolong it.
 * A caller that stays while its button is not drawn passes false for that time, and the button
 * rests again when it comes back.
 *
 * With 'fingers' only a finger's or pen's press rests (Equoria-pp9ea). A mouse's quick second
 * click is counted by the browser as a double click, which is refused for every button.
 */
export function useFreshPress(
  terms: string,
  readFirst = terms,
  restsAtFirst: boolean | 'fingers' = false
) {
  const shown = useRef(terms);
  const read = useRef(readFirst);
  /** Infinity while the terms are on the page and not yet on the screen (Equoria-s942n). */
  const shownSince = useRef(Infinity);
  const changedAt = useRef(-Infinity);
  const cameAt = useRef(-Infinity);
  const restsForFingersOnly = useRef(false);

  useLayoutEffect(() => {
    if (!restsAtFirst) return;
    cameAt.current = performance.now();
    restsForFingersOnly.current = restsAtFirst === 'fingers';
  }, [restsAtFirst]);

  useLayoutEffect(() => {
    shown.current = terms;
    if (read.current !== readFirst) {
      read.current = readFirst;
      changedAt.current = performance.now();
    }
    if (!drawsFrames()) {
      shownSince.current = performance.now();
      return undefined;
    }
    shownSince.current = Infinity;
    return afterPaint(() => {
      shownSince.current = performance.now();
    });
  }, [terms, readFirst]);

  return useMemo(() => {
    const isMadeSince = (event: Event) => {
      const shownFor = performance.now() - shownSince.current;
      // Stamps are rounded, so one equal to that of the paint can be from before it.
      return drawsFrames() ? doneAgo(event) < shownFor : doneAgo(event) <= shownFor;
    };
    // By when it was done, which a busy page can hear of much later.
    const hasRested = (event: Event, isFinger: boolean) =>
      (restsForFingersOnly.current && !isFinger) ||
      performance.now() - doneAgo(event) >= cameAt.current + newTermsPauseMs;
    const { watch, isMeant } = pressRecord(() => shown.current, isMadeSince, hasRested);
    return {
      watch,
      isFresh: (event: UIEvent) =>
        // Asked first, whatever the rest says: this press has ended.
        isMeant(event) &&
        isMadeSince(event.nativeEvent) &&
        (isByKey(event) || hasRested(event.nativeEvent, false)) &&
        event.detail <= 1 &&
        performance.now() >= changedAt.current + newTermsPauseMs,
    };
  }, []);
}
