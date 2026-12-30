/**
 * Gives the keyboard to the horse a player looked for, once for each press (Equoria-yaagy.5).
 * A row or plinth drawn again later, still marked, takes no keyboard for an old press.
 */
import { useEffect, useRef } from 'react';
import type { BoardMark } from '@/types/leaderboard';

const usedMarks = new WeakSet<BoardMark>();

export function useMarkedFocus(marked: boolean, mark: BoardMark | null | undefined) {
  const press = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!marked || !mark || !press.current || usedMarks.has(mark)) return;
    usedMarks.add(mark);
    press.current.focus();
  }, [marked, mark]);
  return press;
}
