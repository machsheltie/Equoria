/**
 * The built game in the browser, for what the dev server cannot show: there the styles
 * come through JavaScript, while the built page links to its stylesheets.
 */
import { test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
          const file = path.join(dist, decodeURIComponent(new URL(route.request().url()).pathname));
          const found = fs.existsSync(file) && fs.statSync(file).isFile();
          await route.fulfill({ path: found ? file : path.join(dist, 'index.html'), headers });
        }
      );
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
