/**
 * Whether a finger or a mouse pressed a button that had stood there long enough to be read
 * (Equoria-dcpyc.12). One press pays, and a button can come under a finger that was tapping
 * something else: the second tap of a double tap on a horse's row, on Try Again, or on the
 * tour's card, whose going moves the page. WebKit and Firefox call that tap a first one, so the
 * click does not tell; what tells is when the press began.
 *
 * A key, or a screen reader's press, chose its button by name and need not wait.
 */
import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { doneAgo } from '@/hooks/useFreshPress';

/** Nobody chooses a button sooner than this after it came. */
const settleMs = 500;

const beganAt = (event: Event) => performance.now() - doneAgo(event);
const controlOf = (event: Event) =>
  event.target instanceof Element ? event.target.closest('button, a') : null;

/** `isLive` says that the buttons are there and can be pressed. The answer is for one click. */
export function useSettledPress(isLive: boolean) {
  const liveSince = useRef(Infinity);
  useLayoutEffect(() => {
    liveSince.current = isLive ? performance.now() : Infinity;
  }, [isLive]);

  /** The last press anywhere, and when the last one on another control began. */
  const last = useRef({ on: null as Element | null, began: -Infinity, otherBegan: -Infinity });
  /** Safari on a Mac can leave a pointerdown out: the click itself is then all there is. */
  const isHeard = useRef(false);
  useEffect(() => {
    const heard = (event: PointerEvent) => {
      const on = controlOf(event);
      const { on: before, began, otherBegan } = last.current;
      last.current = {
        on,
        began: beganAt(event),
        otherBegan: before && before !== on ? began : otherBegan,
      };
      isHeard.current = true;
    };
    window.addEventListener('pointerdown', heard, true);
    return () => window.removeEventListener('pointerdown', heard, true);
  }, []);

  return ({ detail, nativeEvent }: MouseEvent): boolean => {
    const press = last.current;
    const began = isHeard.current ? press.began : beganAt(nativeEvent);
    isHeard.current = false;
    if (detail === 0 && !(nativeEvent as Partial<globalThis.PointerEvent>).pointerType) return true;
    return began - Math.max(liveSince.current, press.otherBegan) >= settleMs;
  };
}
