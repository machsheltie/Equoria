/**
 * News image storage (Equoria-wbt8l; owner ruling q429, 2026-12-01):
 * seasonal-event tile pictures are uploaded at the News Desk and kept in a
 * Railway storage bucket. Supabase Storage is no longer used.
 *
 * The bucket is S3-compatible and PRIVATE (Railway has no public buckets), so
 * pictures are served by Equoria itself: GET /api/v1/news/images/<file> reads
 * the object with a signed GetObject and sends it back. A tile URL is that
 * app-relative path; the game's frontend is served by the same origin.
 *
 * No SDK: requests are signed with ./s3RequestSigner.mjs (AWS SigV4, node:crypto)
 * and sent with node:http(s). Configuration is read at call time; all five
 * must be set (and valid) or uploads and pictures answer 503 "not set up":
 *   NEWS_BUCKET_ENDPOINT          — e.g. https://t3.storageapi.dev
 *   NEWS_BUCKET_NAME              — the bucket's name
 *   NEWS_BUCKET_REGION            — e.g. auto
 *   NEWS_BUCKET_ACCESS_KEY_ID     — server-only
 *   NEWS_BUCKET_SECRET_ACCESS_KEY — server-only, never logged or sent to the browser
 *
 * Objects are addressed virtual-host style: https://<bucket>.<endpoint host>/<key>.
 * The endpoint must be https; plain http is accepted only for 127.0.0.1
 * (a local stand-in during tests), and then the connection goes to that IP
 * while the Host header still names <bucket>.<ip>:<port>.
 *
 * Every upload passes utils/uploadGuard.mjs first (size, type allow-list,
 * magic bytes). Objects are named news/<sha256>.<ext>, so re-uploading the
 * same picture overwrites an identical object instead of piling up copies.
 * No user input reaches the bucket host: it comes from configuration only.
 *
 * Every bucket answer is read to its end (or destroyed) under one 20 s
 * deadline that covers connecting, headers and body; request and response
 * always have 'error' listeners, so a connection that breaks mid-answer is a
 * clean failure (502), never an unhandled stream error or a socket left open.
 * Because names are checksums, a picture read once never changes: up to
 * newsImageCacheMaxBytes of them are kept in memory (./newsImageCache.mjs),
 * and a read checks the bytes against the name before keeping or serving them.
 */

import http from 'node:http';
import https from 'node:https';
import AppError from '../../../errors/AppError.mjs';
import logger from '../../../utils/logger.mjs';
import { assertSafeUpload } from '../../../utils/uploadGuard.mjs';
import { createByteCache } from './newsImageCache.mjs';
import {
  emptyPayloadHash,
  encodeObjectPath,
  sha256Hex,
  signS3Request,
} from './s3RequestSigner.mjs';

/** News tile images are pictures for a row of small tiles: 5 MB is plenty. */
export const newsImageMaxBytes = 5 * 1024 * 1024;

/** Where Equoria serves a stored picture; a tile URL is this plus the file name. */
export const newsImageRoutePrefix = '/api/v1/news/images/';

/**
 * Pictures kept in memory, in total. A seasonal event has at most four tiles
 * and only the current month's are on the News page, so 32 MB holds every
 * live picture (each at most 5 MB, usually far less) while staying a small
 * slice of the server's memory.
 */
export const newsImageCacheMaxBytes = 32 * 1024 * 1024;

const requestTimeoutMs = 20_000;
/** Bucket answers other than a picture are short XML; anything longer is refused. */
const answerMaxBytes = 64 * 1024;
const bucketPattern = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const regionPattern = /^[a-z0-9-]{1,32}$/;
const fileNamePattern = /^[a-f0-9]{64}\.(jpg|jpeg|png|gif|webp)$/;
const typeByExtension = Object.freeze({
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
});
const loopbackHost = '127.0.0.1';

const notSetUpMessage =
  'Image storage is not set up yet, so pictures cannot be uploaded. The game owner needs to configure it.';
const storeFailedMessage = 'The picture could not be stored just now. Please try again.';
const loadFailedMessage = 'The picture could not be loaded just now.';
const missingMessage = 'That picture is not here.';

const imageCache = createByteCache({ maxBytes: newsImageCacheMaxBytes });

/**
 * Picture reads from storage in flight at once (Codex q429 round 2). Every
 * reader of one picture shares its single storage request, and distinct
 * reads are capped, so buffers awaiting storage never exceed
 * maxConcurrentNewsImageReads x newsImageMaxBytes (20 MiB) whatever the
 * number of visitors.
 */
export const maxConcurrentNewsImageReads = 4;
const readsInFlight = new Map();
const busyMessage = 'Pictures are busy loading just now. Please try again in a moment.';

/** Forget every kept picture (tests start each case from storage). */
export function clearNewsImageCache() {
  imageCache.clear();
  readsInFlight.clear();
}

/**
 * The storage configuration, or null when it is not (fully, validly) set.
 * Holds the secret key: never log this object.
 */
export function newsImageStorageConfig() {
  const rawEndpoint = process.env.NEWS_BUCKET_ENDPOINT?.trim();
  const bucket = process.env.NEWS_BUCKET_NAME?.trim();
  const region = process.env.NEWS_BUCKET_REGION?.trim();
  const accessKeyId = process.env.NEWS_BUCKET_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.NEWS_BUCKET_SECRET_ACCESS_KEY?.trim();
  if (!rawEndpoint || !bucket || !region || !accessKeyId || !secretAccessKey) {
    return null;
  }
  if (!bucketPattern.test(bucket) || bucket.includes('..') || !regionPattern.test(region)) {
    return null;
  }
  let endpoint;
  try {
    endpoint = new URL(rawEndpoint);
  } catch {
    // A malformed endpoint is the same as an unset one: uploads say so.
    return null;
  }
  const loopback = endpoint.hostname === loopbackHost;
  const schemeOk = endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && loopback);
  const bare =
    !endpoint.username &&
    !endpoint.password &&
    endpoint.pathname === '/' &&
    !endpoint.search &&
    !endpoint.hash;
  if (!schemeOk || !bare) {
    return null;
  }
  return {
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    transport: endpoint.protocol === 'https:' ? https : http,
    connectHost: loopback ? loopbackHost : `${bucket}.${endpoint.hostname}`,
    port: endpoint.port ? Number(endpoint.port) : undefined,
    virtualHost: `${bucket}.${endpoint.host}`,
  };
}

/** The tile URL Equoria serves a stored picture from. */
export function newsImageUrlFor(fileName) {
  return `${newsImageRoutePrefix}${fileName}`;
}

/**
 * Whether a tile image URL is one of ours: exactly the picture route with a
 * checksum-named file. Anything else (another host, another path) is refused.
 * @param {unknown} url
 * @returns {boolean}
 */
export function isNewsImageUrl(url) {
  return (
    typeof url === 'string' &&
    url.startsWith(newsImageRoutePrefix) &&
    fileNamePattern.test(url.slice(newsImageRoutePrefix.length))
  );
}

/**
 * The ETag for a picture file name: its checksum, quoted. Null when the name
 * cannot be a News picture. The checksum names the bytes exactly, so it is a
 * strong validator and needs no storage request.
 * @param {unknown} fileName
 * @returns {string | null}
 */
export function newsImageEtag(fileName) {
  const match = typeof fileName === 'string' ? fileNamePattern.exec(fileName) : null;
  return match ? `"${fileName.slice(0, 64)}"` : null;
}

/**
 * One signed request to the bucket, read to the end of its answer.
 * Resolves { status, body } or rejects. On any failure (a network error, a
 * connection broken mid-answer, an answer over `maxBodyBytes`, the deadline,
 * or `signal` aborting) request and response are both destroyed. Listeners
 * stay attached after settling, so late errors from either are absorbed.
 */
function bucketRequest(config, { method, key, body, contentType, maxBodyBytes, signal }) {
  const path = encodeObjectPath(key);
  const signed = signS3Request({
    method,
    host: config.virtualHost,
    path,
    headers: contentType ? { 'content-type': contentType } : {},
    payloadHash: body ? sha256Hex(body) : emptyPayloadHash,
    region: config.region,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
  });
  const headers = { ...signed.headers };
  if (body) {
    headers['content-length'] = String(body.length);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let req = null;
    let response = null;
    let timer = null;
    const onAbort = () => finish(new Error('the reader went away'));
    function finish(error, answer) {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (error) {
        req?.destroy();
        response?.destroy();
        reject(error);
      } else {
        resolve(answer);
      }
    }

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(
      () => finish(new Error(`no complete answer within ${requestTimeoutMs} ms`)),
      requestTimeoutMs,
    );

    req = config.transport.request(
      { method, hostname: config.connectHost, port: config.port, path, headers },
      res => {
        response = res;
        const chunks = [];
        let size = 0;
        res.on('error', error => finish(error));
        res.on('data', chunk => {
          size += chunk.length;
          if (size > maxBodyBytes) {
            finish(new Error(`answer larger than ${maxBodyBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => finish(null, { status: res.statusCode, body: Buffer.concat(chunks) }));
        res.on('close', () => finish(new Error('the answer ended early')));
      },
    );
    req.on('error', error => finish(error));
    req.end(body);
  });
}

/**
 * Vet an uploaded picture and store it in the News bucket.
 *
 * @param {{ filename: unknown, contentType: unknown, buffer: unknown }} upload
 * @returns {Promise<{ imageUrl: string }>}
 * @throws {AppError} 400 unsafe file, 503 storage not set up, 502 storage refused
 */
export async function uploadNewsImage({ filename, contentType, buffer }) {
  const safe = assertSafeUpload({
    filename,
    declaredMimeType: contentType,
    buffer,
    maxBytes: newsImageMaxBytes,
  });

  const config = newsImageStorageConfig();
  if (!config) {
    throw new AppError(notSetUpMessage, 503);
  }

  const fileName = `${safe.checksum}.${safe.extension}`;
  const key = `news/${fileName}`;
  let answer;
  try {
    answer = await bucketRequest(config, {
      method: 'PUT',
      key,
      body: buffer,
      contentType: safe.detectedType,
      maxBodyBytes: answerMaxBytes,
    });
  } catch (error) {
    logger.error(`[newsImageStorage] upload request failed: ${error.message}`);
    throw new AppError(storeFailedMessage, 502);
  }
  if (answer.status < 200 || answer.status >= 300) {
    logger.error(`[newsImageStorage] storage answered ${answer.status} for ${key}`);
    throw new AppError(storeFailedMessage, 502);
  }
  return { imageUrl: newsImageUrlFor(fileName) };
}

/**
 * A stored picture's bytes, from memory when it has been read before.
 *
 * @param {unknown} fileName  '<sha256>.<ext>' from the route
 * @param {{ signal?: AbortSignal }} [options]  this visitor stops waiting when it aborts (the visitor left); the shared storage read continues for others
 * @returns {Promise<{ bytes: Buffer, contentType: string }>}
 * @throws {AppError} 404 no such picture, 503 storage not set up or too many reads in flight, 502 storage failed
 */
export async function readNewsImage(fileName, { signal } = {}) {
  const match = typeof fileName === 'string' ? fileNamePattern.exec(fileName) : null;
  if (!match) {
    throw new AppError(missingMessage, 404);
  }
  // From our own allow-list, never the stored label.
  const contentType = typeByExtension[match[1]];
  const kept = imageCache.get(fileName);
  if (kept) {
    return { bytes: kept, contentType };
  }
  const config = newsImageStorageConfig();
  if (!config) {
    throw new AppError('Image storage is not set up yet.', 503);
  }

  let shared = readsInFlight.get(fileName);
  if (!shared) {
    if (readsInFlight.size >= maxConcurrentNewsImageReads) {
      throw new AppError(busyMessage, 503);
    }
    const storage = new AbortController();
    shared = { storage, waiters: 0, bytes: null };
    shared.bytes = fetchNewsImage(config, fileName, storage.signal).finally(() =>
      readsInFlight.delete(fileName),
    );
    // Every waiter may leave before it settles; its outcome is then unread.
    shared.bytes.catch(() => {});
    readsInFlight.set(fileName, shared);
  }
  const bytes = await untilDoneOrLeft(shared, signal);
  return { bytes, contentType };
}

/**
 * The shared storage read for one picture. It is cancelled only when every
 * visitor waiting on it has left (untilDoneOrLeft); bucketRequest's own
 * deadline still bounds it.
 *
 * @param {object} config
 * @param {string} fileName
 * @param {AbortSignal} signal  aborted when the last waiter leaves
 * @returns {Promise<Buffer>}
 */
async function fetchNewsImage(config, fileName, signal) {
  const key = `news/${fileName}`;
  let answer;
  try {
    answer = await bucketRequest(config, {
      method: 'GET',
      key,
      maxBodyBytes: newsImageMaxBytes,
      signal,
    });
  } catch (error) {
    logger.error(`[newsImageStorage] read request failed for ${key}: ${error.message}`);
    throw new AppError(loadFailedMessage, 502);
  }
  if (answer.status === 404) {
    throw new AppError(missingMessage, 404);
  }
  if (answer.status !== 200) {
    logger.error(`[newsImageStorage] storage answered ${answer.status} reading ${key}`);
    throw new AppError(loadFailedMessage, 502);
  }
  if (sha256Hex(answer.body) !== fileName.slice(0, 64)) {
    logger.error(`[newsImageStorage] stored bytes do not match the name ${key}`);
    throw new AppError(loadFailedMessage, 502);
  }
  imageCache.set(fileName, answer.body);
  return answer.body;
}

/**
 * Wait for the shared read, or stop waiting when this visitor leaves. A waiter
 * without a signal never leaves. When the last waiter leaves, the storage
 * read itself is cancelled.
 *
 * @param {{ storage: AbortController, waiters: number, bytes: Promise<Buffer> }} shared
 * @param {AbortSignal|undefined} signal
 * @returns {Promise<Buffer>}
 */
function untilDoneOrLeft(shared, signal) {
  shared.waiters += 1;
  if (!signal) {
    return shared.bytes;
  }
  return new Promise((resolve, reject) => {
    let left = false;
    const leave = () => {
      left = true;
      shared.waiters -= 1;
      if (shared.waiters === 0) {
        shared.storage.abort();
      }
      reject(new AppError(loadFailedMessage, 502));
    };
    if (signal.aborted) {
      leave();
      return;
    }
    signal.addEventListener('abort', leave, { once: true });
    shared.bytes.then(
      bytes => {
        signal.removeEventListener('abort', leave);
        if (!left) {
          resolve(bytes);
        }
      },
      error => {
        signal.removeEventListener('abort', leave);
        if (!left) {
          reject(error);
        }
      },
    );
  });
}
