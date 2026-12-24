/**
 * A log-out the server has not answered yet (Equoria-vsjlv).
 *
 * Only the server can remove the sign-in cookies, so a log-out that did not reach it
 * leaves the browser signed in. The mark kept here says so to every tab, and to every
 * page loaded later: until it is gone components/auth/SignOutGate.tsx shows its card in
 * place of the game. lib/signOut.ts asks the server and writes the mark.
 *
 * `asked`: Log Out was just pressed and the answer is on its way. Only the tab where it
 * was pressed acts on it. `waiting`: the server did not end the sign-in.
 *
 * It holds a player id and no secret, and it can end nothing by itself: the server
 * compares the id with the sign-in cookie (lib/signOut.ts).
 */
const markKey = 'equoria:signOutPending';

export interface SignOutMark {
  /** One press of Log Out. Every try, in every tab, shares it. */
  attemptId: string;
  playerId: string;
  state: 'asked' | 'waiting';
}

const listeners = new Set<() => void>();
/** What this tab could not write, and what storage said then: it counts until that changes. */
let unwritten: { text: string | null; instead: string | null } | null = null;
/** The mark last read. The same object as long as the text is the same (React compares it). */
let last: { text: string | null; mark: SignOutMark | null } = { text: null, mark: null };

function readStored(): string | null {
  try {
    return window.localStorage.getItem(markKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no mark; this tab's own copy counts.
    return null;
  }
}

function write(text: string | null): void {
  unwritten = null;
  try {
    if (text === null) window.localStorage.removeItem(markKey);
    else window.localStorage.setItem(markKey, text);
  } catch {
    // swallowed-catch: storage-guard - blocked or full: the card works until this tab is reloaded.
    unwritten = { text, instead: readStored() };
  }
  listeners.forEach((listener) => listener());
}

/** Both ids go into a request header: anything a header cannot hold is no mark. */
const isId = (value: unknown) => typeof value === 'string' && /^[\w-]{1,64}$/.test(value);

function parse(text: string): SignOutMark | null {
  try {
    const { attemptId, playerId, state } = JSON.parse(text) as Record<string, unknown>;
    if (!isId(attemptId) || !isId(playerId)) return null;
    if (state !== 'asked' && state !== 'waiting') return null;
    return { attemptId, playerId, state } as SignOutMark;
  } catch {
    // swallowed-catch: storage-guard - unreadable text is no mark; `look` removes it.
    return null;
  }
}

/** The log-out that has not ended, read afresh: another tab may have ended it. */
export function pendingSignOut(): SignOutMark | null {
  const stored = readStored();
  const text = unwritten !== null && unwritten.instead === stored ? unwritten.text : stored;
  if (text !== last.text) last = { text, mark: text === null ? null : parse(text) };
  return last.mark;
}

/** Told of every change: by this tab, by another, and by any missed while this one slept. */
export function subscribeToSignOut(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Log Out was pressed. A press while hers already waits joins it. */
export function markSignOut(playerId: string): SignOutMark {
  const mark = pendingSignOut();
  if (mark?.playerId === playerId) return mark;
  const attemptId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const asked: SignOutMark = { attemptId, playerId, state: 'asked' };
  write(JSON.stringify(asked));
  return asked;
}

/** The server did not end it: every tab shows the card. Only while it is still this press. */
export function keepSignOutWaiting(attemptId: string): void {
  const mark = pendingSignOut();
  if (mark?.attemptId !== attemptId || mark.state === 'waiting') return;
  write(JSON.stringify({ ...mark, state: 'waiting' }));
}

/** The log-out has ended, or somebody signed in after it. A try still running is stopped. */
export function dropSignOut(): void {
  if (pendingSignOut() !== null) write(null);
}

function look(): void {
  if (pendingSignOut() === null && last.text !== null) write(null);
  else listeners.forEach((listener) => listener());
}
look();
window.addEventListener('storage', look);
window.addEventListener('pageshow', look);
document.addEventListener('visibilitychange', look);
