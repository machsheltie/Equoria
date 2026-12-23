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
 * Only a player id is kept, and only while she is signed in. Blocked storage
 * reads as "nobody", which costs a reload and never shows a page.
 */
import { rosterOwner } from '@/lib/rosterPlace';

const signedInKey = 'equoria:signedInPlayer';

interface PageOwner {
  playerId: string;
  /** Her sign-in ended on this page. */
  signedOut: boolean;
  /** Another player was named while the first was still on it: it may show both. */
  changedHands: boolean;
}

/** The player this document was drawn for. */
let drawnFor: PageOwner | null = null;

function signedInPlayer(): string | null {
  try {
    return window.localStorage.getItem(signedInKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: nobody is known to be signed in.
    return null;
  }
}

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

/** Call when this document's sign-in ends. Another player's name stays. */
export function noteSignedOut(): void {
  if (!drawnFor) return;
  const { playerId } = drawnFor;
  drawnFor = { ...drawnFor, signedOut: true };
  if (signedInPlayer() !== playerId) return;
  try {
    window.localStorage.removeItem(signedInKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no name to remove.
  }
}

/** The player whose page this is, or null for a page that never had one. */
export const pagePlayer = (): string | null => drawnFor?.playerId ?? null;

/**
 * True when this page was drawn for a player who is not the one signed in now.
 * Both stores must name her: the tab's own is written by every sign-in in this
 * tab, the browser's also by those in other tabs.
 */
export function isAnotherPlayersPage(): boolean {
  if (!drawnFor) return false;
  const { playerId, signedOut, changedHands } = drawnFor;
  return signedOut || changedHands || signedInPlayer() !== playerId || rosterOwner() !== playerId;
}
