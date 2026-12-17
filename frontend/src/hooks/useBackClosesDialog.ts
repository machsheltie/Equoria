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
let skipPops = 0;
let listening = false;

function onPopState() {
  if (skipPops > 0) {
    skipPops -= 1;
    return;
  }
  stack.pop()?.close();
}

function currentEntryId(): unknown {
  return (window.history.state as Record<string, unknown> | null)?.[marker];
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
      if (currentEntryId() === entry.id) {
        skipPops += 1;
        window.history.back();
      }
      if (stack.length === 0 && listening && skipPops === 0) {
        window.removeEventListener('popstate', onPopState);
        listening = false;
      }
    };
  }, [open]);
}
