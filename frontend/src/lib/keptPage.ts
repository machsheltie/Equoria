/**
 * Whose page this document is, and who is signed in on this browser now
 * (Equoria-qzsgh).
 *
 * A browser may keep a page it leaves and put it back on Back, memory and all.
 * Nothing that happened in between reached that page, so it cannot tell from its
 * own cache that its player is gone. The name of the signed-in player is
 * therefore kept where every page and tab can read it at once, without asking
 * the server: a page that comes back to its own player is not disturbed.
 *
 * The one rule: a page, and every answer it waits for, belongs to the sign-in it
 * was asked under. When that is no longer the one the browser names, the page is
 * loaded again and the answer is thrown away.
 *
 * Only a player id is kept, and only while she is signed in. Blocked storage
 * reads as "nobody", which costs a reload and never shows a page.
 */
import { rosterOwner } from '@/lib/rosterPlace';

/** Other tabs hear of a change of player by the `storage` event of this key. */
export const signedInKey = 'equoria:signedInPlayer';

interface PageOwner {
  playerId: string;
  /** Her sign-in ended on this page. */
  signedOut: boolean;
  /** Another player was named while the first was still on it: it may show both. */
  changedHands: boolean;
}

/** The player this document was drawn for. */
let drawnFor: PageOwner | null = null;

/** The player this browser names as signed in, or null. */
export function signedInPlayer(): string | null {
  try {
    return window.localStorage.getItem(signedInKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: nobody is known to be signed in.
    return null;
  }
}

/** Who was signed in when this document was loaded: all there is until its player is known. */
let openedFor = signedInPlayer();
const openedInTabOf = rosterOwner();

/** Call whenever the server says who is signed in. */
export function noteSignedIn(playerId: string): void {
  const changedHands =
    drawnFor !== null &&
    !drawnFor.signedOut &&
    (drawnFor.changedHands || drawnFor.playerId !== playerId);
  drawnFor = { playerId, signedOut: false, changedHands };
  try {
    window.localStorage.setItem(signedInKey, playerId);
  } catch {
    // swallowed-catch: storage-guard - without the name a kept page is loaded again.
  }
}

/**
 * Call when a player who came by another way than the profile read (log in,
 * register) is on the page. One already on it is not named again: somebody else
 * may have signed in in another tab since.
 */
export function noteOnPage(playerId: string): void {
  if (drawnFor?.playerId !== playerId || drawnFor.signedOut) noteSignedIn(playerId);
}

/**
 * Call when a sign-in ends: this document's, or that of the player the server has
 * just refused. Anybody else's name stays.
 */
export function noteSignedOut(playerId = drawnFor ? drawnFor.playerId : openedFor): void {
  if (drawnFor) drawnFor = { ...drawnFor, signedOut: true };
  else openedFor = null;
  if (playerId === null || signedInPlayer() !== playerId) return;
  try {
    window.localStorage.removeItem(signedInKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no name to remove.
  }
}

/** The player whose page this is, or null for a page that never had one. */
export const pagePlayer = (): string | null => drawnFor?.playerId ?? null;

/** The player signed in on this page, or null: nobody yet, or her sign-in ended here. */
export const playerOnPage = (): string | null =>
  drawnFor && !drawnFor.signedOut ? drawnFor.playerId : null;

/**
 * True when a player is still on this open page although the browser names another
 * one (Equoria-111ea). Nobody named is not another player.
 */
export function isPageOfAnother(): boolean {
  if (!drawnFor || drawnFor.signedOut) return false;
  const named = signedInPlayer();
  return named !== null && named !== drawnFor.playerId;
}

/** The card of a hidden page that was not replaced; index.html holds its styles. */
function stoppedPageCard(loadAgain: () => void): HTMLElement {
  const part = <Tag extends keyof HTMLElementTagNameMap>(
    tag: Tag,
    className: string,
    ...children: (Node | string)[]
  ) => {
    const element = document.createElement(tag);
    element.className = className;
    element.append(...children);
    return element;
  };
  const retry = part('button', 'wait-card__action', 'Try Again');
  retry.type = 'button';
  retry.addEventListener('click', loadAgain);
  const card = part(
    'div',
    'wait-card',
    part('h1', 'wait-card__title', 'This page stopped loading'),
    part('p', 'wait-card__words', 'Try again to go on.'),
    retry
  );
  card.setAttribute('role', 'alert');
  return part('div', 'wait-screen wait-screen--stopped', card);
}

/**
 * A hidden page hears no key: a menu or dialog left open on it would hold Tab, and
 * the card's Try Again would be out of reach. Nor does it hear a press on the card, which
 * is outside such a dialog and would close it. The browser itself still moves by Tab and
 * presses the button. Listening on the window from the start, before anything is drawn,
 * comes before every listener of the page, whatever is opened on it later.
 */
function keepFromHiddenPage(event: Event): void {
  if (document.documentElement.dataset.hidePage) event.stopImmediatePropagation();
}
for (const type of ['keydown', 'keypress', 'keyup', 'pointerdown', 'mousedown'] as const) {
  window.addEventListener(type, keepFromHiddenPage, true);
}

/**
 * Hide everything on this page at once, for good: it is only ever left by loading
 * a page anew. If that has not happened after a while, a card says so and its Try
 * Again asks once more. The card stands outside <body>, where everything is
 * hidden (index.css), and holds nothing of anybody's.
 */
export function hidePage(loadAgain: () => void): void {
  const root = document.documentElement;
  root.dataset.hidePage = 'true'; // index.css
  // A page brought back again waits anew before it speaks.
  root.querySelector(':scope > .wait-screen--stopped')?.remove();
  root.append(stoppedPageCard(loadAgain));
}

/** For a tree that is being taken down: no page it was drawn on stays hidden. */
export function showPageAgain(): void {
  const root = document.documentElement;
  delete root.dataset.hidePage;
  root.querySelector(':scope > .wait-screen--stopped')?.remove();
}

/**
 * Hide this page at once and open the start page for the player who is signed in
 * now. Once only, however many answers and events say so.
 */
export function leaveToOtherPlayer(): void {
  if (document.documentElement.dataset.hidePage) return;
  const openStartPage = () => window.location.assign('/');
  hidePage(openStartPage);
  // Hidden for good: Back must load it again, also for the player it was drawn for.
  if (drawnFor) drawnFor = { ...drawnFor, changedHands: true };
  openStartPage();
}

/**
 * True when the answer to a question asked while `asker` was signed in, naming
 * `answered` if anybody, is about a sign-in that has ended since.
 */
export function isOldAnswer(asker: string | null, answered?: string): boolean {
  const now = signedInPlayer();
  return now !== asker && now !== answered;
}

/**
 * True when this page was drawn for a player who is not the one signed in now.
 * Both stores must name her: the tab's own is written by every sign-in in this
 * tab, the browser's also by those in other tabs.
 *
 * A page without a player shows nothing of anybody. If it is still `waiting` for
 * the server, what comes may be for the player who opened it, so she must still
 * be the one signed in; not knowing who she was is not enough.
 */
export function isAnotherPlayersPage(waiting: boolean): boolean {
  if (!drawnFor) {
    if (!waiting) return false;
    const tab = rosterOwner();
    return (
      openedFor === null ||
      signedInPlayer() !== openedFor ||
      (tab !== openedInTabOf && tab !== openedFor)
    );
  }
  const { playerId, signedOut, changedHands } = drawnFor;
  return signedOut || changedHands || signedInPlayer() !== playerId || rosterOwner() !== playerId;
}
