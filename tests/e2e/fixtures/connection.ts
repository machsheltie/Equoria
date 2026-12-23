/**
 * E2E fixture: the player's connection to the game, slow or lost on demand
 * (Equoria-qzsgh).
 *
 * `page.route` does not reach a page the browser brings back from its own memory:
 * its requests go straight to the server. So the browser context is given a proxy
 * in the spec's own Node process, and what is slow or lost is so for every page.
 * Every answer is the real server's: it is passed on, kept waiting or lost, never
 * made up.
 */
import http from 'node:http';
import type { Duplex } from 'node:stream';
import net, { type AddressInfo } from 'node:net';

interface HeldAnswer {
  /** Settles once the server has answered, and the answer is kept waiting. */
  arrived: Promise<void>;
  /** Lets it through to the browser. */
  release: () => void;
}

export interface Connection {
  url: string;
  /** Keep the server's next answer from this address waiting. */
  holdNextAnswer: (_path: string) => HeldAnswer;
  /** Lose every request to the game's API from now on, but for this address. */
  lose: (_exceptPath?: string) => void;
  /** The API addresses asked for since `lose`, whether lost or not. */
  asked: string[];
  close: () => Promise<void>;
}

export async function openConnection(): Promise<Connection> {
  const holds: { path: string; arrive: () => void; released: Promise<void> }[] = [];
  const asked: string[] = [];
  const tunnels = new Set<Duplex>();
  let lost = false;
  let except: string | undefined;

  const proxy = http.createServer((request, response) => {
    const { hostname, port, pathname, search } = new URL(request.url ?? '');
    if (lost && pathname.startsWith('/api/')) {
      asked.push(pathname);
      if (pathname !== except) {
        request.socket.destroy();
        return;
      }
    }
    const { 'proxy-connection': _hop, ...headers } = request.headers;
    const onward = http.request(
      { hostname, port, path: pathname + search, method: request.method, headers, agent: false },
      async (answer) => {
        const held = holds.findIndex(({ path }) => path === pathname);
        if (held >= 0) {
          const [{ arrive, released }] = holds.splice(held, 1);
          arrive();
          await released;
        }
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      }
    );
    onward.on('error', () => response.destroy());
    response.on('close', () => onward.destroy());
    request.pipe(onward);
  });
  // The spec's own requests (`page.request`) come as a tunnel: straight through.
  proxy.on('connect', (request, socket, head) => {
    const { hostname, port } = new URL(`http://${request.url}`);
    const onward = net.connect(Number(port), hostname, () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      onward.write(head);
      onward.pipe(socket).pipe(onward);
    });
    onward.on('error', () => socket.destroy());
    socket.on('error', () => onward.destroy());
    tunnels.add(socket);
    socket.on('close', () => tunnels.delete(socket));
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
    holdNextAnswer: (path) => {
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      const arrived = new Promise<void>((arrive) => holds.push({ path, arrive, released }));
      return { arrived, release };
    },
    lose: (exceptPath) => {
      lost = true;
      except = exceptPath;
    },
    asked,
    close: async () => {
      const closed = new Promise((resolve) => proxy.close(resolve));
      proxy.closeAllConnections();
      tunnels.forEach((socket) => socket.destroy());
      await closed;
    },
  };
}
