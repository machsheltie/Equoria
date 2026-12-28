/**
 * Back closes an open pop-up before leaving the page (Equoria-j37s6, owner
 * ruling Q-DESK-843 A).
 *
 * While a dialog is open it owns one extra history entry (same URL, router
 * state kept). Pressing Back pops that entry and closes the topmost dialog; the
 * page stays put. When the dialog closes any other way (its button, Escape) the
 * entry is removed again with one history.back(), but only while it is still
 * the current entry, so a link that navigated away is never undone.
 *
 * A pop-up that stays open after a Back (the next item, a refused save) takes a
 * new `rearm` value, and gets its entry again.
 *
 * A router push or replace made while standing on pop-up entries is a
 * navigation away: it ends as [prev, page, new] with no pop-up entry left, also
 * when two pop-ups are stacked (Equoria-h66pl).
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
// history.state survives a refresh, so a marker must say which page load wrote
// it. Anything not written by this load is a plain entry to us.
const loadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

// Which history entries are pop-up entries. Key: a marker this load wrote that
// its entry still carries. Value: the marked entry directly beneath it, or 0
// when the entry beneath is a plain page entry. Entries never move in history,
// so this changes only when a marker is written (a pop-up opens) or lost (a
// navigation replaces it, or steps back past it and pushes). Closing a pop-up
// or travelling Back/Forward changes no entry, so it changes nothing here.
const below = new Map<number, number>();
// A closed pop-up's history.back(), held one tick so a navigation in that tick
// can drop the entry with its own push instead of racing the back().
const pendingBack = new Map<number, number>();
// While one of our own Back/go() trips is travelling, history is not where it
// will land, so every push, replace and pop-up opening waits for it.
let travelling = 0;
const waiting: Array<() => void> = [];
// A router write was held or redone: the router must re-read the location.
let tellRouter = false;
// The popstate sent so the router re-reads the location is not a Back press.
let resyncing = false;
// A pop-up entry we left behind by stepping back sits ahead of a pop-up entry
// that is still open. A navigation from the open one must then drop it with a
// push; a replace would leave it in Forward (Equoria-5ran1). Cleared by any push.
let deadAhead = false;
// Back/Forward/go() calls made by the page (a player's Back press) that have
// not landed yet. A close in that window must not step back a second time.
let outside = 0;
const afterOutside: Array<() => void> = [];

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

// The pop-up entries under foot: the current entry and each pop-up entry
// directly beneath it, top first. Empty on a plain entry.
function markedRun(): number[] {
  const run: number[] = [];
  for (
    let id = currentOwnId();
    id !== undefined && below.has(id);
    id = below.get(id) || undefined
  ) {
    run.push(id);
  }
  return run;
}

let goNative: (delta: number) => void = (delta) => window.history.go(delta);

// A Back/Forward/go() from the page, not ours: note it until it lands.
function trackOutside() {
  outside += 1;
  let over = false;
  const landed = () => {
    if (over) return;
    over = true;
    window.removeEventListener('popstate', landed);
    window.clearTimeout(timer);
    outside -= 1;
    // The router's listener (added earlier) has run; run held closes after it.
    window.setTimeout(() => {
      while (outside === 0 && afterOutside.length > 0) afterOutside.shift()?.();
    }, 0);
  };
  window.addEventListener('popstate', landed);
  const timer = window.setTimeout(landed, 1000);
}

function whenSettled(run: () => void) {
  if (travelling > 0) waiting.push(run);
  else run();
}

function settle() {
  while (travelling === 0 && waiting.length > 0) waiting.shift()?.();
  if (travelling > 0 || !tellRouter) return;
  tellRouter = false;
  resyncing = true;
  try {
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  } finally {
    resyncing = false;
  }
}

// One trip of ours through history. With `arrive` (a navigation stepping back
// to its page) the landing popstate is swallowed before the router sees it, and
// `arrive` makes the new entry. Without it (a pop-up entry being removed) the
// landing reaches the router and onPopState as usual. Held writes run after.
function travel(delta: number, arrive?: () => void) {
  const swallow = arrive !== undefined;
  travelling += 1;
  function landed(event: Event) {
    if (swallow) event.stopImmediatePropagation();
    done();
  }
  function done() {
    window.removeEventListener('popstate', landed, swallow);
    window.clearTimeout(timer);
    travelling -= 1;
    if (!swallow && currentOwnId() !== undefined) deadAhead = true;
    arrive?.();
    settle();
  }
  // Capture runs before the router's listener; a bubble listener added now
  // runs after the router's and onPopState.
  window.addEventListener('popstate', landed, swallow);
  const timer = window.setTimeout(done, 1000); // a pop that never arrives must not hold writes forever
  goNative(delta);
}

// Back/Forward landed on an entry: close every dialog opened after it, and step
// past a marked entry of this load that no open dialog owns (left behind by a
// navigation). Entries from an earlier load count as plain entries.
function onPopState() {
  if (resyncing) return;
  const landed = currentOwnId();
  const above = stack.filter((e) => e.id > (landed ?? 0));
  if (landed !== undefined && above.length > 0) deadAhead = true;
  for (const e of above.reverse()) {
    stack.splice(stack.indexOf(e), 1);
    e.close();
  }
  if (landed !== undefined && !stack.some((e) => e.id === landed)) travel(-1);
}

// Every push and replace passes through here, so `below` stays true:
//  - a pop-up's own marker: recorded above the pop-up entry under foot (if any);
//  - anything else on a plain entry: untouched;
//  - anything else on one pop-up entry: replaces it (history [prev, page, new]);
//  - anything else on N stacked pop-up entries: steps back N to the page, then
//    pushes, which drops them all (history [prev, page, new] again).
// The router numbers its entries from the entry it stood on when it wrote. A
// write held behind a trip of ours was numbered from the wrong entry, so it is
// renumbered from the entry it will really land after (Equoria-5ran1).
function withRouterIdx(state: unknown, isPush: boolean): unknown {
  const mine = (state as { idx?: unknown } | null)?.idx;
  const here = (window.history.state as { idx?: unknown } | null)?.idx;
  if (typeof mine !== 'number' || typeof here !== 'number') return state;
  return { ...(state as object), idx: isPush ? here + 1 : here };
}

let patched = false;
function patchHistory() {
  if (patched) return;
  patched = true;
  const h = window.history;
  const nativeGo = h.go.bind(h);
  const nativeBack = h.back.bind(h);
  const nativeForward = h.forward.bind(h);
  goNative = nativeGo;
  h.go = (delta?: number) => {
    if (delta) trackOutside();
    nativeGo(delta);
  };
  h.back = () => {
    trackOutside();
    nativeBack();
  };
  h.forward = () => {
    trackOutside();
    nativeForward();
  };
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  const through = (op: 'pushState' | 'replaceState') => {
    const plain = op === 'pushState' ? push : replace;
    return (state: unknown, unused: string, url?: string | URL | null): void => {
      if (travelling > 0) {
        waiting.push(() => {
          tellRouter = true;
          h[op](withRouterIdx(state, op === 'pushState'), unused, url);
        });
        return;
      }
      const own = (state as Record<string, unknown> | null)?.[marker] as EntryMarker | undefined;
      if (own?.load === loadId) {
        // A pop-up opening, or the router re-saving the entry it stands on.
        if (!below.has(own.id)) below.set(own.id, op === 'pushState' ? (markedRun()[0] ?? 0) : 0);
        if (op === 'pushState') deadAhead = false;
        plain(state, unused, url);
        return;
      }
      const run = markedRun();
      for (const id of run) {
        below.delete(id);
        window.clearTimeout(pendingBack.get(id));
        pendingBack.delete(id);
      }
      if (run.length === 0) {
        if (op === 'pushState') deadAhead = false;
        plain(state, unused, url);
      } else if (run.length === 1 && !deadAhead) replace(state, unused, url);
      else
        travel(-run.length, () => {
          push(state, unused, url);
          deadAhead = false;
          tellRouter = true;
        });
    };
  };
  h.pushState = through('pushState');
  h.replaceState = through('replaceState');
}

export function useBackClosesDialog(
  open: boolean,
  close: () => void,
  rearm?: string | number
): void {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const entry: BackEntry = { id: nextId++, close: () => closeRef.current() };
    let closed = false;
    // Deferred one tick so React StrictMode's setup/cleanup/setup pass never
    // leaves a history.back() racing the second push.
    const timer = window.setTimeout(() => {
      patchHistory();
      whenSettled(() => {
        if (closed) return;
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
        if (!listening) {
          window.addEventListener('popstate', onPopState);
          listening = true;
        }
      });
    }, 0);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      const at = stack.indexOf(entry);
      if (at === -1) return; // never pushed, or Back already popped it
      stack.splice(at, 1);
      // Not under foot: a navigation took its entry, or the entry sits beneath
      // another pop-up's and stays marked until a navigation or Back passes it.
      if (currentOwnId() !== entry.id) return;
      pendingBack.set(
        entry.id,
        window.setTimeout(() => {
          pendingBack.delete(entry.id);
          const stepBack = () =>
            whenSettled(() => {
              if (currentOwnId() === entry.id && below.has(entry.id)) travel(-1);
            });
          // A player's Back is still on its way: let it land first, then see
          // whether the entry is still ours to remove.
          if (outside > 0) afterOutside.push(stepBack);
          else stepBack();
        }, 0)
      );
    };
  }, [open, rearm]);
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
