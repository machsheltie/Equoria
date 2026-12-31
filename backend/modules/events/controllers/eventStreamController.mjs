// backend/modules/events/controllers/eventStreamController.mjs
//
// Server-Sent Events (SSE) endpoint controller — ADR-011 / Equoria-rgyv.
//
// Holds an open text/event-stream response per authenticated client and
// streams that user's real-time events (notifications / activity / foal
// lifecycle — FR-CN6/8/9) as they are produced.
//
// Auth: this controller runs AFTER the real `authenticateToken` middleware
// (it is mounted on authRouter in app.mjs). It never reads a token itself
// and never trusts a client-supplied user id — the recipient channel is
// derived from req.user.id (the verified JWT subject), so a user can only
// ever receive their own events. No token-in-query, no bypass header.
//
// The stream lasts as long as its sign-in (Equoria-hbgar): it is told when the
// session ends (watchSession) and closes then, or when the server stops
// (Equoria-71iqo). Nothing in here may reject: an unhandled rejection stops the
// whole server (server.mjs).

import logger from '../../../utils/logger.mjs';
import { subscribeUserEvents, userListenerCount } from '../../../services/eventBus.mjs';
import {
  areConnectionsClosing,
  isSessionOpen,
  watchSession,
} from '../../../utils/sessionFamilies.mjs';

// Heartbeat cadence. A comment-line keepalive every 25s keeps the
// connection alive through reverse proxies (Railway) that reap idle
// sockets, and lets a dead peer be detected. 25s is comfortably under the
// common 30–60s proxy idle timeout.
//
// Equoria-mza0x: the cadence is read per-stream from SSE_HEARTBEAT_MS when
// that env var is a positive integer, defaulting to 25_000. This exists so
// the integration test can set a low cadence (e.g. 80ms) and observe a real
// ': ping' frame, rather than asserting only the initial ': connected'
// frame and skipping the 25s wait. Resolved per-call (not module-load) so a
// test can set it before opening a stream without re-importing the module.
const defaultHeartbeatMs = 25_000;

// Every 12th heartbeat, five minutes, the sign-in is read again, for an end
// nobody announced: it ran out by age, or its rows went outside this process.
// Not oftener: production has three database connections.
const heartbeatsPerSessionCheck = 12;

function resolveHeartbeatMs() {
  const raw = process.env.SSE_HEARTBEAT_MS;
  if (raw === undefined) {
    return defaultHeartbeatMs;
  }
  const parsed = Number.parseInt(raw, 10);
  // Fail safe to the default on a non-positive / non-numeric override so a
  // bad env value can never produce a 0ms busy-loop or a negative interval.
  return Number.isInteger(parsed) && parsed > 0 ? parsed : defaultHeartbeatMs;
}

/**
 * GET /api/v1/events/stream
 *
 * Opens an SSE stream scoped to the authenticated user.
 */
export function streamUserEvents(req, res, next) {
  return openStream(req, res).catch(next);
}

async function openStream(req, res) {
  // authenticateToken has already run (authRouter). Defensive guard: if
  // req.user is somehow absent, fail closed rather than open an
  // unauthenticated / unscoped stream.
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return;
  }
  const { familyId } = req.user;
  const namesSession = typeof familyId === 'string' && familyId.length > 0;

  // Everything this stream holds is given back here, once, whichever of these
  // comes first: the browser leaves, the sign-in ends or the opening is refused.
  const held = [];
  let isOver = false;
  const cleanup = () => {
    if (isOver) {
      return;
    }
    isOver = true;
    for (const giveBack of held) {
      giveBack();
    }
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);

  // Watched before the check below, so an end between the two is not missed.
  let hasEnded = false;
  const endStream = () => {
    hasEnded = true;
    cleanup();
    // Not end(): the server's speed panel times that, and would show the whole
    // life of the stream as one slow request.
    if (res.headersSent) {
      res.destroy();
    }
  };
  held.push(watchSession({ userId, familyId: namesSession ? familyId : undefined }, endStream));

  let refusal = null;
  if (namesSession) {
    try {
      const isOpen = await isSessionOpen(familyId, userId);
      if (!isOpen || hasEnded) {
        refusal = { status: 401, message: 'Session ended. Please login again.' };
      }
    } catch (error) {
      logger.error(`[eventStream] session lookup failed for user ${userId}: ${error.message}`);
      refusal = {
        status: 503,
        message: 'The server could not check your sign-in just now, please retry in a moment.',
      };
    }
  }
  // Asked last, so that a stream the stop closed while it was opening is not told
  // its sign-in ended. The browser tries again.
  if (areConnectionsClosing()) {
    refusal = { status: 503, message: 'The server is restarting, please retry in a moment.' };
  }
  // The browser left, or the request was timed out, before the stream opened.
  // It may have left before anything here listened for it.
  if ((isOver && !hasEnded) || req.socket.destroyed || res.headersSent) {
    cleanup();
    return;
  }
  if (refusal) {
    cleanup();
    res.status(refusal.status).json({ success: false, message: refusal.message, status: 'error' });
    return;
  }

  // SSE response headers.
  // - text/event-stream: the SSE content type.
  // - no-cache, no-transform: 'no-transform' deterministically opts this
  //   response OUT of the compression middleware (compression honors
  //   Cache-Control: no-transform), so events are flushed unbuffered.
  // - keep-alive + X-Accel-Buffering: no: defeat reverse-proxy response
  //   buffering so events arrive immediately, not in a flushed block.
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  // Flush headers immediately so the client's EventSource `onopen` fires
  // before any event. Also makes res.headersSent true, which renders the
  // 30s requestTimeoutMiddleware 408 path inert for this long-lived
  // response (it only fires when !headersSent).
  res.flushHeaders();

  // Initial comment so intermediaries see bytes immediately and the client
  // transitions to OPEN promptly.
  res.write(': connected\n\n');

  // Whose stream this is, before the subscription so no event can come first
  // (Equoria-i949y). The browser reconnects by itself with whatever sign-in its
  // cookies hold by then; this lets the page notice when that is another player.
  res.write(`event: streamReady\ndata: ${JSON.stringify({ playerId: userId })}\n\n`);

  /**
   * Serialize one event into SSE wire framing. Each event has a stable
   * `event:` name and JSON `data:`. A trailing blank line terminates the
   * SSE message.
   */
  const sendEvent = event => {
    try {
      res.write(`event: ${event.type}\n`);
      res.write(`data: ${JSON.stringify(event.payload ?? {})}\n\n`);
    } catch (err) {
      // Write after socket close — cleanup will run via the 'close' handler.
      logger.warn(`[eventStream] write failed for user ${userId}: ${err.message}`);
    }
  };

  // Per-user subscription. The unsubscribe closure is the ONLY thing that
  // removes this listener; it must run on disconnect or the listener leaks.
  held.push(subscribeUserEvents(userId, sendEvent));

  // A failed read says nothing about the sign-in: the stream stays, and the next
  // check asks again. One at a time, so a slow database is never asked twice.
  let isChecking = false;
  const checkSession = async () => {
    if (isChecking) {
      return;
    }
    isChecking = true;
    try {
      const isOpen = await isSessionOpen(familyId, userId, { fresh: true });
      if (!isOpen && !isOver) {
        endStream();
      }
    } catch (error) {
      logger.warn(`[eventStream] session check failed for user ${userId}: ${error.message}`);
    } finally {
      isChecking = false;
    }
  };

  // Heartbeat: SSE comment line. Comments (`:` prefix) are ignored by
  // EventSource but keep the TCP connection and any proxy path warm.
  let heartbeats = 0;
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (err) {
      logger.warn(`[eventStream] heartbeat write failed for user ${userId}: ${err.message}`);
    }
    heartbeats += 1;
    if (namesSession && heartbeats % heartbeatsPerSessionCheck === 0) {
      checkSession();
    }
  }, resolveHeartbeatMs());
  // Don't keep the event loop alive solely for this timer (clean shutdown).
  if (typeof heartbeat.unref === 'function') {
    heartbeat.unref();
  }
  held.push(() => {
    clearInterval(heartbeat);
    logger.info(
      `[eventStream] closed for user ${userId} (remaining listeners: ${userListenerCount(userId)})`,
    );
  });

  logger.info(`[eventStream] opened for user ${userId}`);
  // No return — the response stays open until the client disconnects or
  // its sign-in ends.
}

export default { streamUserEvents };
