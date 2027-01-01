import { useEffect, type MutableRefObject } from 'react';

/**
 * Forgets that a button was pressed by keyboard once a mouse or a finger touches the
 * page: that player has gone elsewhere, also when it was to blank page, which leaves
 * the focus where a button that was disabled or taken away left it (Equoria-r4j5y).
 */
export function useForgetOnPointerDown(pressedByKeyboard: MutableRefObject<boolean>) {
  useEffect(() => {
    const forget = () => {
      pressedByKeyboard.current = false;
    };
    document.addEventListener('pointerdown', forget, true);
    return () => document.removeEventListener('pointerdown', forget, true);
  }, [pressedByKeyboard]);
}
