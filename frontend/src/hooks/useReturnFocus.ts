import { useEffect, useReducer, useRef, type RefObject } from 'react';

/**
 * Puts keyboard focus back on a button that was disabled while its own work ran, which
 * drops focus. Call `pressed` with the button as it is pressed and `settled` when its work is
 * done; focus returns once nothing is `busy`. When the button is gone or still disabled by
 * then, focus goes to `fallback` (give it tabIndex -1). Call `refused` in place of `settled`
 * when the answer was a no that is to be read or put right at `fallback`, button or not.
 */
export function useReturnFocus(busy: boolean, fallback?: RefObject<HTMLElement | null>) {
  const button = useRef<HTMLButtonElement | null>(null);
  const isOwed = useRef(false);
  const isRefused = useRef(false);
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  // On every render: work that is done at once can end before `busy` was ever drawn as true.
  useEffect(() => {
    if (!isOwed.current || busy) return;
    isOwed.current = false;
    const active = document.activeElement;
    // Never take focus from something the player has moved to since.
    if (active && active !== document.body && active !== button.current) return;
    const canTakeIt = !isRefused.current && button.current?.isConnected && !button.current.disabled;
    const target = canTakeIt ? button.current : (fallback?.current ?? button.current);
    target?.focus({ preventScroll: true });
  });

  const owe = (refused: boolean) => {
    isRefused.current = refused;
    isOwed.current = true;
    redraw();
  };

  return {
    pressed: (pressedButton: HTMLButtonElement) => {
      button.current = pressedButton;
      isOwed.current = false;
    },
    settled: () => owe(false),
    refused: () => owe(true),
  };
}
