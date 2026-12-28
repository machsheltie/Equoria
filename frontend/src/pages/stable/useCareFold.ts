/**
 * Whether Tonight's Care is folded away beside the horses (Equoria-7ho8q.6.14): each
 * player's own choice, kept in this browser. It stands open until they fold it.
 */
import { useMemo, useState } from 'react';

const foldKey = (playerId: string | number) => `equoria-care-folded:${playerId}`;

function readFold(playerId: string | number | undefined): boolean {
  if (playerId === undefined) return false;
  try {
    return window.localStorage.getItem(foldKey(playerId)) === 'yes';
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no choice; it stands open.
    return false;
  }
}

function saveFold(playerId: string | number, isFolded: boolean): void {
  try {
    if (isFolded) window.localStorage.setItem(foldKey(playerId), 'yes');
    else window.localStorage.removeItem(foldKey(playerId));
  } catch {
    // swallowed-catch: storage-guard - blocked or full; it folds, it is only not kept.
  }
}

export function useCareFold(playerId: string | number | undefined) {
  const kept = useMemo(() => readFold(playerId), [playerId]);
  // Whose choice it is: another player signing in finds their own.
  const [chosen, setChosen] = useState<{ by: typeof playerId; isFolded: boolean }>();
  const isFolded = chosen && chosen.by === playerId ? chosen.isFolded : kept;
  const toggle = () => {
    setChosen({ by: playerId, isFolded: !isFolded });
    if (playerId !== undefined) saveFold(playerId, !isFolded);
  };
  return [isFolded, toggle] as const;
}
