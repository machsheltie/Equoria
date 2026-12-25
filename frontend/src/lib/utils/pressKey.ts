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
 * `press` says what the button does, for example `craft:basic-halter`.
 */

const nameOf = (press: string) => `equoria-${press}`;

const withoutStorage = new Map<string, string>();

/** The key of the unsettled press of this button, or a new one. */
export function pressKeyFor(press: string): string {
  const name = nameOf(press);
  let kept = withoutStorage.get(name) ?? null;
  try {
    kept ??= window.sessionStorage.getItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: the map below is all there is.
  }
  if (kept) return kept;
  const key = crypto.randomUUID();
  try {
    window.sessionStorage.setItem(name, key);
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the page remembers it instead.
    withoutStorage.set(name, key);
  }
  return key;
}

/** The shop did it: the next press is one of its own. */
export function settlePressKey(press: string): void {
  const name = nameOf(press);
  withoutStorage.delete(name);
  try {
    window.sessionStorage.removeItem(name);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no key to forget.
  }
}
