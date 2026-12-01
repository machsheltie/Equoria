/**
 * Owner ruling q429 — News pictures live in a private Railway storage bucket.
 *
 * The storage module through its real code: configuration rules, the tile URL
 * shape, and upload/read against a local stand-in for the bucket
 * (./helpers/s3BucketStub.mjs, a real HTTP server on 127.0.0.1 that checks
 * the host, payload hash and SigV4 signature of each request it receives).
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { snapshotEnv, restoreEnv } from '../../../tests/helpers/envSnapshot.mjs';
import {
  isNewsImageUrl,
  newsImageStorageConfig,
  openNewsImage,
  uploadNewsImage,
} from '../services/newsImageStorage.mjs';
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

function readAll(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', c => chunks.push(c));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

let envSnap;
let stub;

beforeEach(() => {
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
    ['the old Supabase shape', `https://x.supabase.co/storage/v1/object/public/news/news/${'a'.repeat(64)}.png`],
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

describe('uploadNewsImage and openNewsImage against the bucket stand-in', () => {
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

    const image = await openNewsImage(`${checksum}.png`);
    expect(image.contentType).toBe('image/png');
    expect(image.contentLength).toBe(String(pngBytes.length));
    expect((await readAll(image.body)).equals(pngBytes)).toBe(true);
    expect(stub.received[1]).toMatchObject({ method: 'GET', hostOk: true, signatureOk: true });
  });

  it('answers 404 for a name that cannot be a News picture, without asking storage', async () => {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    await expect(openNewsImage('../secrets.png')).rejects.toMatchObject({ statusCode: 404 });
    await expect(openNewsImage(`${checksum}.html`)).rejects.toMatchObject({ statusCode: 404 });
    expect(stub.received).toHaveLength(0);
  });

  it('answers 503 when storage is not set up', async () => {
    await expect(openNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 503 });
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
    await expect(openNewsImage(`${checksum}.png`)).rejects.toMatchObject({ statusCode: 502 });
  });
});
