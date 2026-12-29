/**
 * What the browser may keep of the built game (Equoria-f0wo0).
 *
 * The page names the files of one build. A browser that opened a stored copy of it after
 * a deploy would ask for files that are gone, so it must ask the server about the page
 * each time. Files with a name of their own per build are kept for good.
 *
 * A checkout without a build has no index.html, so the page is served from a folder made
 * here, by the same function that app.mjs mounts. The last part asks the real app.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import express from 'express';
import request from 'supertest';
import app from '../app.mjs';
import { serveStaticDir } from '../config/staticAssets.mjs';

const forGood = 'public, max-age=31536000, immutable';
const forAnHour = 'public, max-age=3600, must-revalidate';

describe('Cache-Control of the built game', () => {
  let dir;
  let game;
  const put = (file, text) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'equoria-static-'));
    put('index.html', '<!doctype html><p>First build</p>');
    put('assets/index-a1B2c3D4.js', '// game');
    put('assets/index-a1B2c3D4.css', 'body {}');
    put('fonts/words.woff2', 'font');
    put('images/stable.webp', 'picture');
    game = express().use(serveStaticDir(dir));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.each(['/', '/index.html'])('%s is checked with the server each time', async path => {
    const res = await request(game).get(path);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('the check costs no second download, until there is a new build', async () => {
    const first = await request(game).get('/');
    const ask = () => request(game).get('/').set('If-None-Match', first.headers.etag);
    const same = await ask();
    expect(same.status).toBe(304);
    expect(same.headers['cache-control']).toBe('no-cache');
    put('index.html', '<!doctype html><p>The second build</p>');
    const next = await ask();
    expect(next.status).toBe(200);
    expect(next.text).toContain('The second build');
  });

  it.each([
    ['/assets/index-a1B2c3D4.js', forGood],
    ['/assets/index-a1B2c3D4.css', forGood],
    ['/fonts/words.woff2', forGood],
    ['/images/stable.webp', forAnHour],
  ])('%s keeps its caching', async (path, expected) => {
    const res = await request(game).get(path);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe(expected);
  });

  it.each([
    ['/fonts/proda-sans-400.woff2', forGood],
    ['/placeholder.svg', forAnHour],
  ])('the real app sends %s with the same policy', async (path, expected) => {
    const res = await request(app).get(path).set('Origin', 'http://localhost:3000');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe(expected);
  });
});
