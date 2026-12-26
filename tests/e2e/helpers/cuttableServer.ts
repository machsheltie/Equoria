/**
 * The game's own server, behind a connection a spec can cut (Equoria-i949y).
 *
 * The host cuts a long live-updates request, and answers 502 itself while a new
 * version starts. Neither can be asked of the running server, so this stands in
 * front of the Vite dev server as the host does. It passes every request and
 * answer through unchanged, and writes down what the API was asked.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const target = { host: 'localhost', port: 3000 };
const targetOrigin = `http://${target.host}:${target.port}`;

export interface ApiRequest {
  method: string;
  path: string;
  /** 0 until it is answered. */
  status: number;
  /** The host's own answer; the server never saw it. */
  byHost: boolean;
  at: number;
}

export interface CuttableServer {
  /** Open the game here; the cookies of `localhost` count on every port. */
  origin: string;
  /** Every API request so far, oldest first. */
  requests: ApiRequest[];
  /** The API requests to one path, oldest first. */
  to: (_path: string) => ApiRequest[];
  /** Cut every live-updates connection. */
  cut: () => void;
  /** While away, the host answers every API request with 502 itself. */
  setAway: (_away: boolean) => void;
  close: () => Promise<void>;
}

export const streamPath = '/api/v1/events/stream';

/**
 * `streamPort`: where live-updates requests go. Vite's proxy never tells the
 * browser that the server cut one, as the host does, so a spec about the server
 * closing a stream names the backend's own port here (Equoria-hbgar).
 */
export async function startCuttableServer({
  streamPort = target.port,
}: { streamPort?: number } = {}): Promise<CuttableServer> {
  const requests: ApiRequest[] = [];
  const streams = new Set<http.ServerResponse>();
  let isAway = false;

  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const isApi = path.startsWith('/api/');
    const entry = { method: req.method ?? 'GET', path, status: 0, byHost: false, at: Date.now() };
    if (isApi) requests.push(entry);
    if (isApi && isAway) {
      Object.assign(entry, { status: 502, byHost: true });
      res.writeHead(502).end();
      return;
    }

    const headers: http.IncomingHttpHeaders = {
      ...req.headers,
      host: `${target.host}:${target.port}`,
    };
    // The server only accepts the origin the game is served from.
    if (headers.origin) headers.origin = targetOrigin;
    const forwarded = http.request(
      {
        ...target,
        port: path === streamPath ? streamPort : target.port,
        method: req.method,
        path: req.url,
        headers,
      },
      (answer) => {
        entry.status = answer.statusCode ?? 0;
        res.writeHead(entry.status, answer.headers);
        res.flushHeaders();
        answer.on('error', () => res.destroy());
        answer.pipe(res);
      }
    );
    forwarded.on('error', () => res.destroy());
    if (path === streamPath) streams.add(res);
    res.on('close', () => {
      streams.delete(res);
      forwarded.destroy();
    });
    req.pipe(forwarded);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));

  return {
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
    requests,
    to: (path) => requests.filter((request) => request.path === path),
    cut: () => streams.forEach((stream) => stream.destroy()),
    setAway: (away) => {
      isAway = away;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
