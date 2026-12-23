/**
 * Keeps one live connection (EventSource) open for as long as a page needs it
 * (Equoria-i949y).
 *
 * The browser retries a DROPPED connection by itself, but gives up for good when
 * the server answers anything other than 200, and does not say what the answer
 * was. By the time a connection is cut its access token has nearly always run
 * out, so that retry is refused. This then makes one ordinary authenticated read
 * (`check`): the normal client renews the sign-in if it has to, and the read's
 * answer says whether a new connection is worth opening. Nothing here renews a
 * sign-in itself.
 */

const second = 1000;
const minute = 60 * second;

/** EventSource.CLOSED. A plain number: a stand-in need not carry the constant. */
const closedState = 2;

/** After the first wait (1 to 5 s); the last one repeats. Each plus up to half as much again. */
const laterWaits = [5 * second, 15 * second, minute, 5 * minute];
/** A longer timer than a browser can hold would fire at once. */
const longestAskedWait = 60 * minute;
/** A connection that was open this long worked: the waits start over. */
const steadyAfter = minute;
const catchUpEvery = minute;

export interface EventStreamOptions {
  url: string;
  /** Whose page this is; absent = no comparison. */
  playerId?: string;
  /** Adds the page's listeners to each new source. */
  attach: (source: EventSource) => void;
  /** One ordinary authenticated read. Never aborted: it may wait on the shared renewal. */
  check: () => Promise<{ playerId?: string }>;
  /** True when the error says the sign-in has ended. */
  isOver: (error: unknown) => boolean;
  /** Refetch what may have been missed. */
  catchUp: () => void;
  /** The browser is signed in as somebody else now. */
  onOtherPlayer: () => void;
  /** Fixed in tests. */
  random?: () => number;
}

/** The player a streamReady frame names, or undefined when it cannot be read. */
function playerOf(event: Event): string | undefined {
  try {
    const data = JSON.parse((event as MessageEvent<string>).data) as { playerId?: unknown } | null;
    return typeof data?.playerId === 'string' ? data.playerId : undefined;
  } catch {
    // swallowed-catch: api-client-internals - an unreadable frame only means there is nothing to compare
    return undefined;
  }
}

/** How long a 429 asked us to wait, in ms; 0 when the error names no number. */
function askedWait(error: unknown): number {
  const seconds = (error as { retryAfter?: unknown } | null | undefined)?.retryAfter;
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return 0;
  return Math.min(seconds * second, longestAskedWait);
}

/** Opens the connection and keeps it. Returns the function that stops it for good. */
export function connectEventStream({
  url,
  playerId,
  attach,
  check,
  isOver,
  catchUp,
  onOtherPlayer,
  random = Math.random,
}: EventStreamOptions): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let openedAt: number | null = null;
  /** Events may have been missed since the page last caught up. */
  let gap = false;
  let tries = 0;
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  /** A recovery came due while the tab was hidden. */
  let dueWhenShown = false;
  let catchUpTimer: ReturnType<typeof setTimeout> | undefined;
  let caughtUpAt = Number.NEGATIVE_INFINITY;

  const isOtherPlayer = (id: string | undefined) =>
    playerId !== undefined && id !== undefined && id !== playerId;

  function stop() {
    stopped = true;
    source?.close();
    source = null;
    clearTimeout(recoveryTimer);
    clearTimeout(catchUpTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  function leaveToOtherPlayer() {
    stop();
    onOtherPlayer();
  }

  /** At most once a minute; one that comes too soon runs when the minute ends. */
  function catchUpSoon() {
    if (catchUpTimer !== undefined) return;
    const wait = caughtUpAt + catchUpEvery - Date.now();
    if (wait > 0) {
      catchUpTimer = setTimeout(catchUpNow, Math.min(wait, catchUpEvery));
    } else {
      catchUpNow();
    }
  }

  function catchUpNow() {
    catchUpTimer = undefined;
    caughtUpAt = Date.now();
    catchUp();
  }

  function open() {
    const opened = new EventSource(url, { withCredentials: true });
    source = opened;
    openedAt = null;

    opened.onopen = () => {
      openedAt = Date.now();
    };
    // The server's first frame, before any event: whose stream this is. The
    // browser's own retry uses whatever sign-in the cookies hold by then.
    opened.addEventListener('streamReady', (event) => {
      if (source !== opened) return;
      if (isOtherPlayer(playerOf(event))) {
        leaveToOtherPlayer();
      } else if (gap) {
        gap = false;
        catchUpSoon();
      }
    });
    opened.onerror = () => {
      if (source !== opened) return;
      gap = true;
      if (openedAt !== null && Date.now() - openedAt >= steadyAfter) tries = 0;
      openedAt = null;
      // Any other state: the browser is retrying by itself, so leave it alone.
      if (opened.readyState !== closedState) return;
      opened.close();
      source = null;
      scheduleRecovery();
    };
    attach(opened);
  }

  function nextWait(): number {
    const wait =
      tries === 0
        ? second + random() * 4 * second
        : laterWaits[Math.min(tries, laterWaits.length) - 1] * (1 + random() / 2);
    tries += 1;
    return wait;
  }

  function scheduleRecovery(leastWait = 0) {
    recoveryTimer = setTimeout(
      () => {
        if (document.visibilityState === 'hidden') {
          // Nobody is looking: a hidden tab does not keep a sign-in going.
          dueWhenShown = true;
        } else {
          void recover();
        }
      },
      Math.max(nextWait(), leastWait)
    );
  }

  function onVisibilityChange() {
    if (!dueWhenShown || document.visibilityState === 'hidden') return;
    dueWhenShown = false;
    void recover();
  }

  async function recover() {
    try {
      const { playerId: signedIn } = await check();
      if (stopped) return;
      if (isOtherPlayer(signedIn)) {
        leaveToOtherPlayer();
      } else {
        open();
      }
    } catch (error) {
      if (stopped) return;
      if (isOver(error)) {
        stop();
      } else {
        // Anything else says nothing about the sign-in, a check cancelled by a
        // cache clear included.
        scheduleRecovery(askedWait(error));
      }
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  open();
  return stop;
}
