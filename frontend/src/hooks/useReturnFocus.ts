import { useEffect, useReducer, useRef, type RefObject } from 'react';
import { longestWaitMs } from '@/lib/http/answerInTime';

/**
 * Puts keyboard focus back on a button that was disabled while its own work ran, which
 * drops focus. Call `pressed` with the button as it is pressed and `settled` when its work is
 * done; focus returns once nothing is `busy`. When the button is gone or still disabled by
 * then, focus goes to `fallback` (give it tabIndex -1). Call `refused` in place of `settled`
 * when the answer was a no that is to be read or put right at `fallback`, button or not.
 *
 * `reading`: what the answer changed is being read again, which may still take the button away.
 * That is waited for too, but no longer than any other answer.
 *
 * Only the newest press gets the focus back: while two buttons are busy the focus is on nothing,
 * which looks the same as a player who never left the first (Equoria-r4j5y).
 */
export function useReturnFocus(
  busy: boolean,
  fallback?: RefObject<HTMLElement | null>,
  reading = false
) {
  const button = useRef<HTMLButtonElement | null>(null);
  const isOwed = useRef(false);
  const isRefused = useRef(false);
  const isWaitOver = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopListening = useRef(() => {});
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  const forget = () => {
    isOwed.current = false;
    isWaitOver.current = false;
    clearTimeout(waiting.current);
    waiting.current = undefined;
    stopListening.current();
  };

  // On every render: work that is done at once can end before `busy` was ever drawn as true.
  useEffect(() => {
    if (!isOwed.current || busy) return;
    if (reading && !isWaitOver.current) {
      waiting.current ??= setTimeout(() => {
        isWaitOver.current = true;
        redraw();
      }, longestWaitMs);
      return;
    }
    forget();
    const active = document.activeElement;
    // Never take focus from something the player has moved to since.
    if (active && active !== document.body && active !== button.current) return;
    const canTakeIt = !isRefused.current && button.current?.isConnected && !button.current.disabled;
    const target = canTakeIt ? button.current : (fallback?.current ?? button.current);
    target?.focus({ preventScroll: true });
  });

  useEffect(
    () => () => {
      clearTimeout(waiting.current);
      stopListening.current();
    },
    []
  );

  const owe = (refused: boolean) => {
    // Another button was pressed since: the player's place is there.
    if (!button.current) return;
    isRefused.current = refused;
    isOwed.current = true;
    redraw();
  };

  return {
    pressed: (pressedButton: HTMLButtonElement) => {
      forget();
      button.current = pressedButton;
      // Added while this press is handled, past the capture phase, so it hears later ones only.
      const onLaterPress = ({ target }: MouseEvent) => {
        const other = target instanceof Element ? target.closest('button') : null;
        if (!other || other === pressedButton) return;
        forget();
        button.current = null;
      };
      document.addEventListener('click', onLaterPress, true);
      stopListening.current = () => document.removeEventListener('click', onLaterPress, true);
    },
    settled: () => owe(false),
    refused: () => owe(true),
  };
}
