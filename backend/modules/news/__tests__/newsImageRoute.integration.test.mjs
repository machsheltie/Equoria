/**
 * Owner ruling q429 — GET /api/v1/news/images/<sha256>.<ext> through the real
 * Express app (Codex fix round).
 *
 * The picture route is public, so it must not let one visitor turn Equoria
 * into a bucket-reading pump, nor let a broken storage answer restart the
 * server:
 *   - a storage answer that breaks after its headers is a clean 502;
 *   - a visitor who leaves before the picture arrives closes the storage read;
 *   - a picture read once is served from memory (no second bucket request);
 *   - the checksum is the ETag: a matching If-None-Match is a 304 with no
 *     bucket request;
 *   - a query string is refused (Equoria never makes one, and cache-busting
 *     strings must not reach storage);
 *   - the route has its own per-visitor limit below the app-wide one.
 *
 * The bucket is a third-party network boundary with no local sandbox:
 * ./helpers/s3BucketStub.mjs is a local HTTP server that checks each request's
 * host, payload hash and SigV4 signature. No database rows are written here.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import { createHash } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import { snapshotEnv, restoreEnv } from '../../../tests/helpers/envSnapshot.mjs';
import { clearNewsImageCache } from '../services/newsImageStorage.mjs';
import { startS3BucketStub } from './helpers/s3BucketStub.mjs';

const creds = {
  bucket: 'news-route',
  region: 'auto',
  accessKeyId: 'routeKeyId',
  secretAccessKey: 'routeSecretKey',
};
const pngBytes = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('a picture for the route tests'),
]);
const checksum = createHash('sha256').update(pngBytes).digest('hex');
const imagePath = `/api/v1/news/images/${checksum}.png`;
const etag = `"${checksum}"`;

let server;
let envSnap;
let stub;

function getsOf(received) {
  return received.filter(r => r.method === 'GET');
}

async function waitFor(condition, label) {
  const deadline = Date.now() + 5000;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${label}`);
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

async function startBucket() {
  stub = await startS3BucketStub(creds);
  process.env.NEWS_BUCKET_ENDPOINT = stub.endpoint;
  process.env.NEWS_BUCKET_NAME = creds.bucket;
  process.env.NEWS_BUCKET_REGION = creds.region;
  process.env.NEWS_BUCKET_ACCESS_KEY_ID = creds.accessKeyId;
  process.env.NEWS_BUCKET_SECRET_ACCESS_KEY = creds.secretAccessKey;
  stub.objects.set(`news/${checksum}.png`, { body: pngBytes, contentType: 'image/png' });
}

beforeAll(async () => {
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
  await new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
});

beforeEach(() => {
  clearNewsImageCache();
  envSnap = snapshotEnv();
});

afterEach(async () => {
  restoreEnv(envSnap);
  if (stub) {
    await stub.close();
    stub = null;
  }
});

describe('GET /api/v1/news/images/:fileName', () => {
  it('answers 502, not a cut-off picture, when storage breaks the connection after its headers', async () => {
    await startBucket();
    stub.misbehave('reset');

    const res = await request(server).get(imagePath);

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ success: false });
    expect(res.headers['cache-control']).not.toMatch(/immutable/);
    expect(res.headers.etag).not.toBe(etag);
  });

  it('closes the storage read when the visitor leaves before the picture arrives', async () => {
    await startBucket();
    stub.misbehave('stall');
    const { port } = server.address();

    const visitor = http.get({ host: '127.0.0.1', port, path: imagePath });
    visitor.on('error', () => {}); // destroyed below on purpose
    await waitFor(() => stub.broken.length === 1, 'the storage read to start');
    visitor.destroy();

    await waitFor(() => stub.broken[0].closed, 'the storage read to be closed');
    expect(stub.broken[0].closed).toBe(true);
  });

  it('serves a picture it has read from memory, without asking storage again', async () => {
    await startBucket();

    const first = await request(server).get(imagePath);
    const second = await request(server).get(imagePath);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers['content-type']).toBe('image/png');
    expect(getsOf(stub.received)).toHaveLength(1);
  });

  it('names the picture by its checksum and answers a matching If-None-Match with 304, without storage', async () => {
    await startBucket();

    const fresh = await request(server).get(imagePath);
    expect(fresh.status).toBe(200);
    expect(fresh.headers.etag).toBe(etag);

    clearNewsImageCache();
    const before = getsOf(stub.received).length;
    const again = await request(server).get(imagePath).set('If-None-Match', etag);

    expect(again.status).toBe(304);
    expect(again.headers.etag).toBe(etag);
    expect(again.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(getsOf(stub.received)).toHaveLength(before);
  });

  it('refuses a query string without asking storage', async () => {
    await startBucket();

    const res = await request(server).get(`${imagePath}?v=2`);

    expect(res.status).toBe(404);
    expect(stub.received).toHaveLength(0);
  });

  // Last in the file: the route's limiter counts every request this file has
  // made from 127.0.0.1, so it reads what is left from the limit headers.
  it('turns a visitor away with 429 once the route limit of 300 per 15 minutes is spent', async () => {
    const first = await request(server).get(imagePath).set('If-None-Match', etag);
    expect(first.status).toBe(304);
    expect(first.headers['ratelimit-limit']).toBe('300');
    const remaining = Number(first.headers['ratelimit-remaining']);
    expect(remaining).toBeGreaterThan(0);

    const statuses = new Set();
    for (let i = 0; i < remaining; i += 1) {
      statuses.add((await request(server).get(imagePath).set('If-None-Match', etag)).status);
    }
    const over = await request(server).get(imagePath).set('If-None-Match', etag);

    expect([...statuses]).toEqual([304]);
    expect(over.status).toBe(429);
    expect(over.body.message).toMatch(/pictures/i);
  }, 60000);
});
