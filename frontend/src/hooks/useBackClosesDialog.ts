/**
 * Back closes an open pop-up before leaving the page (Equoria-j37s6, owner
 * ruling Q-DESK-843 A).
 *
 * While a dialog is open it owns one extra history entry (same URL, router
 * state kept). Pressing Back pops that entry and closes the topmost dialog; the
 * page stays put. When the dialog closes any other way (its button, Escape) the
 * entry is removed again with one history.back(), but only while it is still
 * the current entry, so a link that navigated away is never undone.
 */
import { useEffect, useRef } from 'react';

interface BackEntry {
  id: number;
  close: () => void;
}

const marker = 'equoriaDialogEntry';
const stack: BackEntry[] = [];
let nextId = 1;
let listening = false;

function currentEntryId(): number | undefined {
  const id = (window.history.state as Record<string, unknown> | null)?.[marker];
  return typeof id === 'number' ? id : undefined;
}

// Back/Forward landed on an entry: close every dialog opened after it, and step
// past a marked entry that no open dialog owns (left behind by a navigation).
function onPopState() {
  const landed = currentEntryId();
  const above = stack.filter((e) => e.id > (landed ?? 0));
  for (const e of above.reverse()) {
    stack.splice(stack.indexOf(e), 1);
    e.close();
  }
  if (landed !== undefined && !stack.some((e) => e.id === landed)) window.history.back();
}

export function useBackClosesDialog(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const entry: BackEntry = { id: nextId++, close: () => closeRef.current() };
    // Deferred one tick so React StrictMode's setup/cleanup/setup pass never
    // leaves a history.back() racing the second push.
    const timer = window.setTimeout(() => {
      window.history.pushState(
        { ...(window.history.state as Record<string, unknown> | null), [marker]: entry.id },
        ''
      );
      stack.push(entry);
      if (!listening) {
        window.addEventListener('popstate', onPopState);
        listening = true;
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      const at = stack.indexOf(entry);
      if (at === -1) return; // never pushed, or Back already popped it
      stack.splice(at, 1);
      if (currentEntryId() === entry.id) window.history.back();
    };
  }, [open]);
}
