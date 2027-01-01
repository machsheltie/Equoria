/**
 * The key that names one press of a button that costs EQ: Buy (Equoria-7apqc) and Craft
 * (Equoria-hmm14.4) at the Leathersmith. The server charges a key once, so pressing again
 * after a lost answer must send the same key, and the next press after that a new one. A key
 * is therefore kept from the press until the shop is known to have done it, however long that
 * takes; a refusal keeps it too, since nothing was done.
 *
 * Kept in session storage: it survives a reload, and each tab has its own, because the same
 * purchase in two tabs is two presses. Where storage is blocked it lasts as long as the page.
 *
 * A key belongs to one player (Equoria-lfmj1): another sign-in in the same tab never sends or
 * settles it. `player` is who was on the page at the press. A page can be pressed before it
 * knows its player; the first one known takes that press over.
 *
 * `press` says what the button does, for example `craft:basic-halter`.
 */

/**
 * The unsettled keys handed out since this page was loaded, by name. `isStored` is false where
 * the browser would not keep the key; `inItsPlace` is what the storage held then.
 */
const handedOut = new Map<string, { key: string; isStored: boolean; inItsPlace: string | null }>();

/** What the storage holds; undefined where it cannot be read. */
function storedKey(name: string): string | null | undefined {
  try {
    return window.sessionStorage.getItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: what this page remembers is all there is.
    return undefined;
  }
}

/**
 * A key the storage refused is remembered here, and goes before what the storage held then. A
 * key stored since is a newer press of this tab, made while this page was away: that one counts.
 */
function keptKey(name: string): string | null {
  const here = handedOut.get(name);
  const stored = storedKey(name);
  if (stored === undefined) return here?.key ?? null;
  if (here && !here.isStored && (stored === null || stored === here.inItsPlace)) return here.key;
  return stored;
}

function keep(name: string, key: string): void {
  let isStored = true;
  try {
    window.sessionStorage.setItem(name, key);
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the page remembers it instead.
    isStored = false;
  }
  handedOut.set(name, { key, isStored, inItsPlace: isStored ? null : (storedKey(name) ?? null) });
}

function forget(name: string): void {
  handedOut.delete(name);
  try {
    window.sessionStorage.removeItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no key to forget.
  }
}

function nameOf(press: string, player: string | null): string {
  const unnamed = `equoria-${press}`;
  if (player === null) return unnamed;
  const name = `${unnamed}:${player}`;
  const early = handedOut.has(unnamed) ? keptKey(unnamed) : null;
  if (early) {
    keep(name, early);
    forget(unnamed);
  }
  return name;
}

/**
 * Whether the key the next press would send was kept from before this page was loaded. Ask
 * before `pressKeyFor`, which hands it out: from then on it is a press of this page.
 */
export function isPressKeyFromBefore(press: string, player: string | null = null): boolean {
  const name = nameOf(press, player);
  const key = keptKey(name);
  return key !== null && handedOut.get(name)?.key !== key;
}

/** The key of the unsettled press of this button, or a new one. */
export function pressKeyFor(press: string, player: string | null = null): string {
  const name = nameOf(press, player);
  const key = keptKey(name) ?? crypto.randomUUID();
  keep(name, key);
  return key;
}

/**
 * The shop did the press that carried `sentKey`: the next press is one of its own. A key kept
 * since for the same button stays. A page the browser restores (Back) can settle an old answer
 * again, and the tab's storage may by then hold the key of a newer press (Equoria-vnu9z).
 */
export function settlePressKey(press: string, player: string | null, sentKey: string): void {
  const name = nameOf(press, player);
  // Each place is asked by itself: what a full storage refused is only remembered here.
  if (handedOut.get(name)?.key === sentKey) handedOut.delete(name);
  try {
    if (window.sessionStorage.getItem(name) === sentKey) window.sessionStorage.removeItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no key to forget.
  }
}
