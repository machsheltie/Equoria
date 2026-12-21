/**
 * Owner ruling q429 — News pictures live in a private Railway storage bucket.
 *
 * The storage module through its real code: configuration rules, the tile URL
 * shape, and upload/read against a local stand-in for the bucket
 * (./helpers/s3BucketStub.mjs, a real HTTP server on 127.0.0.1 that checks
 * the host, payload hash and SigV4 signature of each request it receives).
 *
 * Codex fix round (q429): a storage answer that breaks after its headers must
 * settle as a failure, never as an unhandled stream 'error' (which would
 * restart the server); pictures read once are kept in a size-bounded cache.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { snapshotEnv, restoreEnv } from '../../../tests/helpers/envSnapshot.mjs';
import {
  clearNewsImageCache,
  isNewsImageUrl,
  maxConcurrentNewsImageReads,
  newsImageStorageConfig,
  readNewsImage,
  uploadNewsImage,
} from '../services/newsImageStorage.mjs';
import { createByteCache } from '../services/newsImageCache.mjs';
import { startS3BucketStub } from './helpers/s3BucketStub.mjs';

const creds = {
  bucket: 'news-unit',
  region: 'auto',
  accessKeyId: 'unitKeyId',
  secretAccessKey: 'unitSecretKey',
};
const pngBytes = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('unit picture'),
]);
const checksum = createHash('sha256').update(pngBytes).digest('hex');

function useBucket(endpoint, overrides = {}) {
  process.env.NEWS_BUCKET_ENDPOINT = endpoint;
  process.env.NEWS_BUCKET_NAME = creds.bucket;
  process.env.NEWS_BUCKET_REGION = creds.region;
  process.env.NEWS_BUCKET_ACCESS_KEY_ID = creds.accessKeyId;
  process.env.NEWS_BUCKET_SECRET_ACCESS_KEY = creds.secretAccessKey;
  Object.assign(process.env, overrides);
}

/**
 * Settle `action`, then give the event loop a moment: an 'error' emitted by a
 * dropped stream with no listener surfaces as an uncaught exception, which
 * Jest charges to the running test.
 */
async function settle(action) {
  const outcome = await action().then(
    value => ({ value }),
    error => ({ error }),
  );
  await new Promise(resolve => setTimeout(resolve, 100));
  return outcome;
}

function getsOf(received) {
  return received.filter(r => r.method === 'GET');
}

let envSnap;
let stub;

beforeEach(() => {
  clearNewsImageCache();
  envSnap = snapshotEnv();
  for (const name of [
    'NEWS_BUCKET_ENDPOINT',
    'NEWS_BUCKET_NAME',
    'NEWS_BUCKET_REGION',
    'NEWS_BUCKET_ACCESS_KEY_ID',
    'NEWS_BUCKET_SECRET_ACCESS_KEY',
  ]) {
    delete process.env[name];
  }
});

afterEach(async () => {
  restoreEnv(envSnap);
  if (stub) {
    await stub.close();
    stub = null;
  }
});

describe('newsImageStorageConfig', () => {
  it('is null until all five settings are present', () => {
    expect(newsImageStorageConfig()).toBeNull();
    useBucket('https://t3.storageapi.dev', { NEWS_BUCKET_SECRET_ACCESS_KEY: '' });
    expect(newsImageStorageConfig()).toBeNull();
  });

  it('addresses the bucket virtual-host style on the https endpoint', () => {
    useBucket('https://t3.storageapi.dev');
    const config = newsImageStorageConfig();
    expect(config).toMatchObject({
      bucket: 'news-unit',
      region: 'auto',
      virtualHost: 'news-unit.t3.storageapi.dev',
      connectHost: 'news-unit.t3.storageapi.dev',
    });
  });

  it.each([
    ['plain http to a public host', 'http://t3.storageapi.dev'],
    ['an endpoint with a path', 'https://t3.storageapi.dev/elsewhere'],
    ['an endpoint with credentials', 'https://user:pw@t3.storageapi.dev'],
    ['an endpoint with a query', 'https://t3.storageapi.dev/?x=1'],
    ['not a URL', 'storage'],
  ])('refuses %s', (_label, endpoint) => {
    useBucket(endpoint);
    expect(newsImageStorageConfig()).toBeNull();
  });

  it.each([['Upper'], ['a'], ['bad+name'], ['bad name'], ['-dash'], ['dots..twice']])(
    'refuses the bucket name %s',
    name => {
      useBucket('https://t3.storageapi.dev', { NEWS_BUCKET_NAME: name });
      expect(newsImageStorageConfig()).toBeNull();
    },
  );

  it('refuses a malformed region', () => {
    useBucket('https://t3.storageapi.dev', { NEWS_BUCKET_REGION: 'us east' });
    expect(newsImageStorageConfig()).toBeNull();
  });
});

describe('isNewsImageUrl', () => {
  it('accepts exactly the picture route with a checksum-named file', () => {
    expect(isNewsImageUrl(`/api/v1/news/images/${'a'.repeat(64)}.webp`)).toBe(true);
    expect(isNewsImageUrl(`/api/v1/news/images/${'a'.repeat(64)}.jpeg`)).toBe(true);
  });

  it.each([
    ['another host', `https://elsewhere.example.com/api/v1/news/images/${'a'.repeat(64)}.png`],
    [
      'the old external storage shape',
      `https://x.storage.example.com/storage/v1/object/public/news/news/${'a'.repeat(64)}.png`,
    ],
    ['a short name', '/api/v1/news/images/abc.png'],
    ['an SVG', `/api/v1/news/images/${'a'.repeat(64)}.svg`],
    ['upper-case hex', `/api/v1/news/images/${'A'.repeat(64)}.png`],
    ['a path escape', `/api/v1/news/images/../${'a'.repeat(64)}.png`],
    ['a query', `/api/v1/news/images/${'a'.repeat(64)}.png?x=1`],
  ])('refuses %s', (_label, url) => {
    expect(isNewsImageUrl(url)).toBe(false);
  });

  it('refuses anything that is not a string', () => {
    expect(isNewsImageUrl(null)).toBe(false);
    expect(isNewsImageUrl({})).toBe(false);
  });
});

describe('uploadNewsImage and readNewsImage against the bucket stand-in', () => {
  it('puts the picture under news/<sha256>.png and reads it back', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);

    const stored = await uploadNewsImage({ filename: 'tack.png', contentType: 'image/png', buffer: pngBytes });
    expect(stored).toEqual({ imageUrl: `/api/v1/news/images/${checksum}.png` });
    expect(stub.received[0]).toMatchObject({
      method: 'PUT',
      url: `/news/${checksum}.png`,
      hostOk: true,
      signatureOk: true,
    });
    expect(stub.received[0].headers['content-type']).toBe('image/png');

    const image = await readNewsImage(`${checksum}.png`);
    expect(image.contentType).toBe('image/png');
    expect(image.bytes.equals(pngBytes)).toBe(true);
    expect(stub.received[1]).toMatchObject({ method: 'GET', hostOk: true, signatureOk: true });
  });

  it('answers 404 for a name that cannot be a News picture, without asking storage', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    await expect(readNewsImage('../secrets.png')).rejects.toMatchObject({ statusCode: 404 });
    await expect(readNewsImage(`${checksum}.html`)).rejects.toMatchObject({ statusCode: 404 });
    expect(stub.received).toHaveLength(0);
  });

  it('answers 503 when storage is not set up', async () => {
    await expect(readNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 503 });
    await expect(
      uploadNewsImage({ filename: 'tack.png', contentType: 'image/png', buffer: pngBytes }),
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('answers 502 when the storage host cannot be reached', async () => {
    const closed = http.createServer();
    const port = await new Promise(resolve => closed.listen(0, '127.0.0.1', () => resolve(closed.address().port)));
    await new Promise(resolve => closed.close(resolve));
    useBucket(`http://127.0.0.1:${port}`);
    await expect(
      uploadNewsImage({ filename: 'tack.png', contentType: 'image/png', buffer: pngBytes }),
    ).rejects.toMatchObject({ statusCode: 502 });
    await expect(readNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('answers 502 when storage breaks the connection after the upload headers', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    stub.misbehave('reset');

    const outcome = await settle(() =>
      uploadNewsImage({ filename: 'tack.png', contentType: 'image/png', buffer: pngBytes }),
    );

    expect(outcome.error).toMatchObject({ statusCode: 502 });
    expect(stub.broken).toHaveLength(1);
  });

  it('answers 502 when storage breaks the connection part-way through a picture', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    stub.misbehave('reset');

    const outcome = await settle(() => readNewsImage(`${checksum}.png`));

    expect(outcome.error).toMatchObject({ statusCode: 502 });
  });

  it('closes a stalled storage answer when the reader goes away', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    stub.misbehave('stall');
    const reader = new AbortController();

    const reading = settle(() => readNewsImage(`${checksum}.png`, { signal: reader.signal }));
    while (stub.broken.length === 0) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    reader.abort();
    const outcome = await reading;

    expect(outcome.error).toMatchObject({ statusCode: 502 });
    expect(stub.broken[0].closed).toBe(true);
  });

  it('keeps a picture it has read, so the next read does not ask storage', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    stub.objects.set(`news/${checksum}.png`, { body: pngBytes, contentType: 'image/png' });

    const first = await readNewsImage(`${checksum}.png`);
    const second = await readNewsImage(`${checksum}.png`);

    expect(second.bytes.equals(pngBytes)).toBe(true);
    expect(first.bytes.equals(second.bytes)).toBe(true);
    expect(getsOf(stub.received)).toHaveLength(1);
  });

  it('refuses stored bytes that do not match the checksum in the name, and keeps nothing', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    stub.objects.set(`news/${checksum}.png`, { body: Buffer.from('other bytes'), contentType: 'image/png' });

    await expect(readNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 502 });
    await expect(readNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 502 });
    expect(getsOf(stub.received)).toHaveLength(2);
  });
});

describe('createByteCache (the picture cache)', () => {
  const bytes = (n, fill) => Buffer.alloc(n, fill);

  it('never holds more than its byte limit, dropping the least recently used first', () => {
    const cache = createByteCache({ maxBytes: 10 });
    cache.set('a', bytes(4, 1));
    cache.set('b', bytes(4, 2));
    expect(cache.get('a')).toBeDefined(); // 'a' is now the most recently used
    cache.set('c', bytes(4, 3));

    expect(cache.totalBytes).toBeLessThanOrEqual(10);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')?.[0]).toBe(1);
    expect(cache.get('c')?.[0]).toBe(3);
  });

  it('does not keep an entry larger than the whole limit', () => {
    const cache = createByteCache({ maxBytes: 10 });
    cache.set('a', bytes(4, 1));
    cache.set('huge', bytes(11, 9));
    expect(cache.get('huge')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
    expect(cache.totalBytes).toBe(4);
  });

  it('counts a replaced entry once', () => {
    const cache = createByteCache({ maxBytes: 10 });
    cache.set('a', bytes(4, 1));
    cache.set('a', bytes(6, 2));
    expect(cache.totalBytes).toBe(6);
    cache.clear();
    expect(cache.totalBytes).toBe(0);
    expect(cache.get('a')).toBeUndefined();
  });
});

// Codex q429 round 2: concurrent cold reads each buffered their own copy of a
// picture, outside the cache's 32 MB bound. Reads of one picture now share a
// single storage request, and distinct reads in flight are capped.
describe('readNewsImage under concurrent cold reads', () => {
  function storePicture(seed) {
    const body = Buffer.concat([pngBytes, Buffer.from(`-${seed}`)]);
    const name = `${createHash('sha256').update(body).digest('hex')}.png`;
    stub.objects.set(`news/${name}`, { body, contentType: 'image/png' });
    return { body, name };
  }

  it('many simultaneous reads of one picture make one storage request', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    const { body, name } = storePicture('shared');

    const images = await Promise.all(Array.from({ length: 25 }, () => readNewsImage(name)));
    expect(images.every(image => image.bytes.equals(body))).toBe(true);
    expect(stub.received.filter(request => request.method === 'GET')).toHaveLength(1);
  });

  it('a visitor who leaves does not cancel the shared read for the others', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    const { body, name } = storePicture('leaver');

    const leaving = new AbortController();
    const first = settle(() => readNewsImage(name, { signal: leaving.signal }));
    const second = readNewsImage(name);
    leaving.abort();

    expect((await second).bytes.equals(body)).toBe(true);
    expect((await first).error).toBeDefined();
    expect(stub.received.filter(request => request.method === 'GET')).toHaveLength(1);
  });

  it(`refuses a new picture read with 503 while ${maxConcurrentNewsImageReads} others are in flight`, async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    const names = Array.from({ length: maxConcurrentNewsImageReads + 1 }, (_, i) => storePicture(`busy${i}`).name);
    stub.misbehave('stall');

    const stalled = names.slice(0, -1).map(name => readNewsImage(name).catch(error => error));
    await new Promise(resolve => setTimeout(resolve, 100));
    await expect(readNewsImage(names.at(-1))).rejects.toMatchObject({ statusCode: 503 });
    expect(stub.received.filter(request => request.method === 'GET')).toHaveLength(maxConcurrentNewsImageReads);

    await stub.close();
    stub = null;
    const outcomes = await Promise.all(stalled);
    expect(outcomes.every(outcome => outcome.statusCode === 502)).toBe(true);
  });
});
