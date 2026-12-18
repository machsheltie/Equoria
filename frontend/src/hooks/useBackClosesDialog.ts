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

interface EntryMarker {
  load: string;
  id: number;
}

const marker = 'equoriaDialogEntry';
const stack: BackEntry[] = [];
let nextId = 1;
let listening = false;
// Entries whose pop-up closed but whose history.back() is still waiting one
// tick: a navigation in that tick still counts them as the entries to drop.
const pendingRemovals = new Map<number, number>();
// Marked entries still in history whose pop-up already closed (the lower of two
// pop-ups closed first). A later navigation must still step past them.
const deadEntries = new Set<number>();
// history.state survives a refresh, so a marker must say which page load wrote
// it. Anything not written by this load is a plain entry to us.
const loadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function currentMarker(): EntryMarker | undefined {
  const m = (window.history.state as Record<string, unknown> | null)?.[marker];
  if (m && typeof m === 'object') {
    const { load, id } = m as Record<string, unknown>;
    if (typeof load === 'string' && typeof id === 'number') return { load, id };
  }
  return undefined; // none, or an old numeric marker: a plain entry
}

function currentOwnId(): number | undefined {
  const m = currentMarker();
  return m && m.load === loadId ? m.id : undefined;
}

// Back/Forward landed on an entry: close every dialog opened after it, and step
// past a marked entry of this load that no open dialog owns (left behind by a
// navigation). Entries from an earlier load count as plain entries.
function onPopState() {
  const landed = currentOwnId();
  for (const n of deadEntries) if (n > (landed ?? 0)) deadEntries.delete(n);
  const above = stack.filter((e) => e.id > (landed ?? 0));
  for (const e of above.reverse()) {
    stack.splice(stack.indexOf(e), 1);
    e.close();
  }
  if (landed !== undefined && !stack.some((e) => e.id === landed)) window.history.back();
}

// Run `run` once a popstate has landed. The event is swallowed (capture phase,
// before the router's listener), so the router never shows the intermediate
// entry; the caller tells the router afterwards.
function afterPop(run: () => void) {
  const finish = () => {
    window.removeEventListener('popstate', gate, true);
    window.clearTimeout(timer);
    run();
  };
  function gate(event: Event) {
    event.stopImmediatePropagation();
    finish();
  }
  window.addEventListener('popstate', gate, true);
  const timer = window.setTimeout(finish, 1000); // a pop that never arrives must not eat the navigation
}

// A router push while pop-ups own history entries is a navigation away (menu
// link, confirm button). History must end as [prev, page, new] with no marked
// entry left to bounce Forward:
//  - one entry: replace it;
//  - several (stacked pop-ups, or a pop-up closed in an earlier tick whose
//    removal is still queued): step back past all of them to the page, then push
//    (the push drops the entries above it).
let patched = false;
function replaceOwnEntryOnPush() {
  if (patched) return;
  patched = true;
  const original = window.history.pushState.bind(window.history);
  window.history.pushState = (state: unknown, unused: string, url?: string | URL | null) => {
    const own = (state as Record<string, unknown> | null)?.[marker] as EntryMarker | undefined;
    const id = currentOwnId();
    if (own?.load === loadId) return original(state, unused, url);
    if (id === undefined) {
      deadEntries.clear(); // this push drops everything above the current entry
      return original(state, unused, url);
    }
    const owned = new Set([
      ...stack.map((e) => e.id).filter((n) => n <= id),
      ...[...pendingRemovals.keys()].filter((n) => n <= id),
      ...[...deadEntries].filter((n) => n <= id),
    ]);
    if (!owned.has(id)) return original(state, unused, url);
    for (const [n, timer] of pendingRemovals) {
      window.clearTimeout(timer);
      pendingRemovals.delete(n);
    }
    // Every owned entry is gone from history after this push or replace, so no
    // pop-up may keep counting it (a pop-up that navigates itself and stays open
    // would otherwise be counted again by a later menu link).
    for (let i = stack.length - 1; i >= 0; i--) if (owned.has(stack[i].id)) stack.splice(i, 1);
    for (const n of owned) deadEntries.delete(n);
    if (owned.size === 1) {
      window.history.replaceState(state, unused, url);
      return undefined;
    }
    afterPop(() => {
      original(state, unused, url);
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    });
    window.history.go(-owned.size);
    return undefined;
  };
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
      const state = {
        ...(window.history.state as Record<string, unknown> | null),
        [marker]: { load: loadId, id: entry.id } satisfies EntryMarker,
      };
      // A dialog entry left by an earlier load (refresh while a pop-up was
      // open) already sits on top of this page: reuse it, so refreshing does
      // not add one entry per refresh.
      const leftover = currentMarker();
      if (leftover && leftover.load !== loadId) window.history.replaceState(state, '');
      else window.history.pushState(state, '');
      stack.push(entry);
      replaceOwnEntryOnPush();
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
      if (currentOwnId() !== entry.id) {
        deadEntries.add(entry.id); // its marked entry is still in history, below another
        return;
      }
      // One tick later, so a navigation in the same tick can drop the entry
      // with the push instead of racing this history.back().
      pendingRemovals.set(
        entry.id,
        window.setTimeout(() => {
          pendingRemovals.delete(entry.id);
          if (currentOwnId() === entry.id) window.history.back();
        }, 0)
      );
    };
  }, [open]);
}

/**
 * onClick for a link inside a menu that closes the menu. A link to the page the
 * player is already on is not followed: the router would turn it into a replace
 * of the menu's marked entry, leaving a dead Back press. Closing alone lets the
 * hook remove its own entry, so history ends as it was before the menu opened.
 */
export function closeMenuOnLinkClick(close: () => void) {
  return (event: { currentTarget: HTMLAnchorElement; preventDefault: () => void }) => {
    // Let open-in-new-tab and friends through untouched.
    const e = event as {
      ctrlKey?: boolean;
      metaKey?: boolean;
      shiftKey?: boolean;
      altKey?: boolean;
      button?: number;
    };
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.button ?? 0) !== 0) {
      close();
      return;
    }
    const target = new URL(event.currentTarget.href, window.location.href);
    if (
      target.pathname + target.search + target.hash ===
      window.location.pathname + window.location.search + window.location.hash
    ) {
      event.preventDefault();
    }
    close();
  };
}
