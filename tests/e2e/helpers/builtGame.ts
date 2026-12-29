/**
 * The built game in the browser, for what the dev server cannot show: there the styles
 * come through JavaScript, while the built page links to its stylesheets.
 */
import { test, type Page, type Route } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { serveStaticDir, setStaticCacheHeaders } from '../../../backend/config/staticAssets.mjs';
import { answerFor, type AnswerMap } from './stablePageApp';

/** For an address that is no file the real server sends the page, never to be kept. */
const notFoundCaching = 'no-store'; // notFoundHandler.mjs

function cachingOf(file: string) {
  let caching = '';
  setStaticCacheHeaders({ setHeader: (_name: string, value: string) => (caching = value) }, file);
  return caching;
}

/** Call inside a describe: the game is built once for the tests of it. */
export function builtGame() {
  // One worker for all of them, so a laptop builds the game once.
  test.describe.configure({ mode: 'default' });

  let dist = path.resolve('frontend/dist');
  let ownBuild = '';

  test.beforeAll(() => {
    test.setTimeout(240_000);
    // The E2E job has just built this very commit. Elsewhere a dist folder may be old.
    if (process.env.CI && fs.existsSync(path.join(dist, 'index.html'))) return;
    dist = ownBuild = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-built-game-'));
    execSync(`npx vite build --outDir "${dist}" --emptyOutDir --logLevel error`, {
      cwd: path.resolve('frontend'),
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: '' },
    });
  });
  test.afterAll(() => {
    if (ownBuild) fs.rmSync(ownBuild, { recursive: true, force: true });
  });

  return {
    /** The built files at the game's own address; its API calls still go to the server. */
    async play(page: Page, headers: Record<string, string> = {}) {
      await page.route(
        ({ pathname, port }) => port === '3000' && !pathname.startsWith('/api/'),
        async (route) => {
          const { pathname } = new URL(route.request().url());
          const index = path.join(dist, 'index.html');
          const file = pathname === '/' ? index : path.join(dist, decodeURIComponent(pathname));
          const found = fs.existsSync(file) && fs.statSync(file).isFile();
          await route.fulfill({
            path: found ? file : index,
            headers: { ...headers, 'cache-control': found ? cachingOf(file) : notFoundCaching },
          });
        }
      );
    },
    /**
     * A small server with the built game, but still the page of an older build, whose main
     * files are gone, until `finishDeploy`. Playwright turns off the browser's own
     * store of files for a page that has a route, so what depends on that store needs a
     * real server and a page without routes: this one gives the game's answers too.
     */
    async serveOldPage(headers: Record<string, string>, answers: AnswerMap) {
      const old = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-old-game-'));
      let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf-8');
      for (const file of Object.values(this.mainFiles())) {
        html = html.replaceAll(file, file.replace(/[^/]+$/, 'old-$&'));
      }
      fs.writeFileSync(path.join(old, 'index.html'), html);

      const oldPage = serveStaticDir(old);
      const files = serveStaticDir(dist);
      let isOldPage = true;
      const server = http.createServer(async (request, response) => {
        for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
        const { pathname } = new URL(request.url!, 'http://localhost');
        if (pathname.startsWith('/api/')) {
          const fulfill = async ({ status = 200, json }: { status?: number; json?: unknown }) => {
            response.writeHead(status, {
              'content-type': 'application/json',
              'cache-control': 'no-store',
            });
            response.end(JSON.stringify(json));
          };
          const answer = answerFor(answers, request.method!, pathname);
          if (answer) await answer({ fulfill } as unknown as Route);
          else await fulfill({ status: 404, json: { success: false, message: 'None' } });
          return;
        }
        const newBuild = () =>
          files(request, response, () => {
            response.setHeader('content-type', 'text/html; charset=utf-8');
            response.setHeader('cache-control', notFoundCaching);
            response.end(fs.readFileSync(path.join(dist, 'index.html')));
          });
        if (isOldPage) oldPage(request, response, newBuild);
        else newBuild();
      });
      await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
      return {
        address: `http://localhost:${(server.address() as AddressInfo).port}/`,
        finishDeploy() {
          isOldPage = false;
        },
        async close() {
          const closed = new Promise((resolve) => server.close(resolve));
          server.closeAllConnections();
          await closed;
          fs.rmSync(old, { recursive: true, force: true });
        },
      };
    },
    /** The addresses of the two files that index.html itself asks for. */
    mainFiles() {
      const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf-8');
      const tags = html.match(/<(script|link)\b[^>]*>/g) ?? [];
      const addressOf = (isWanted: (tag: string) => boolean) => {
        const found = tags.filter(isWanted);
        if (found.length !== 1) throw new Error(`Expected one main file, found ${found.length}`);
        return /\s(?:src|href)="([^"]+)"/.exec(found[0])![1];
      };
      return {
        stylesheet: addressOf((tag) => /\srel="stylesheet"/.test(tag)),
        script: addressOf((tag) => tag.startsWith('<script')),
      };
    },
  };
}
