/**
 * Live-updates connections for real-HTTP suites (Equoria-hbgar): opens the event
 * stream on a listening server with Node's own client and keeps every one it
 * opened, so a suite can close them all whatever its assertions did.
 */

import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

/** Poll `predicate` until it holds; false once `timeoutMs` has passed. */
export async function holdsWithin(predicate, timeoutMs) {
  const deadline = performance.now() + timeoutMs;
  while (!(await predicate())) {
    if (performance.now() > deadline) {
      return false;
    }
    await sleep(20);
  }
  return true;
}

/** Listen on a free port of this machine. */
export function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
    server.once('error', reject);
  });
}

export function createLiveUpdatesClient() {
  const opened = new Set();

  /**
   * Send the request. `answered` resolves with the status once the server has
   * answered, or with null when the connection ended before that.
   */
  function open(server, accessToken, path = '/api/v1/events/stream') {
    const stream = { closed: false, wasCut: false, text: '', status: null };
    const request = http.get({
      host: '127.0.0.1',
      port: server.address().port,
      path,
      // One connection of its own, as each browser tab has.
      agent: false,
      headers: { Accept: 'text/event-stream', Authorization: `Bearer ${accessToken}` },
    });
    stream.leave = () => request.destroy();
    stream.answered = new Promise(resolve => {
      request.on('response', response => {
        stream.status = response.statusCode;
        response.setEncoding('utf8');
        response.on('data', chunk => {
          stream.text += chunk;
        });
        // A cut connection raises one; `closed` is what the tests read.
        response.on('error', () => {});
        response.on('close', () => {
          stream.wasCut = !response.complete;
          stream.closed = true;
        });
        resolve(stream.status);
      });
      request.on('error', () => {});
      request.on('close', () => {
        stream.closed = true;
        resolve(stream.status);
      });
    });
    opened.add(stream);
    return stream;
  }

  function closeAll() {
    for (const stream of opened) {
      stream.leave();
    }
    opened.clear();
  }

  return { open, closeAll };
}

export async function closeServer(server) {
  const closed = new Promise((resolve, reject) => {
    server.close(error => (error ? reject(error) : resolve()));
  });
  server.closeAllConnections();
  await closed;
}
