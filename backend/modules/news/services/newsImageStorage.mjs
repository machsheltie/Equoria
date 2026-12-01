/**
 * News image storage (Equoria-wbt8l; owner ruling q429, 2026-12-01):
 * seasonal-event tile pictures are uploaded at the News Desk and kept in a
 * Railway storage bucket. Supabase Storage is no longer used.
 *
 * The bucket is S3-compatible and PRIVATE (Railway has no public buckets), so
 * pictures are served by Equoria itself: GET /api/v1/news/images/<file> reads
 * the object with a signed GetObject and streams it back. A tile URL is that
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
 */

import http from 'node:http';
import https from 'node:https';
import AppError from '../../../errors/AppError.mjs';
import logger from '../../../utils/logger.mjs';
import { assertSafeUpload } from '../../../utils/uploadGuard.mjs';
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

const requestTimeoutMs = 20_000;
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
 * One signed request to the bucket. Resolves with the response once its
 * headers arrive; the caller consumes or discards the body. `release` must be
 * called when the caller is done, which clears the 20 s timer.
 */
function bucketRequest(config, { method, key, body, contentType }) {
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  const release = () => clearTimeout(timer);
  return new Promise((resolve, reject) => {
    const req = config.transport.request(
      {
        method,
        hostname: config.connectHost,
        port: config.port,
        path,
        headers,
        signal: controller.signal,
      },
      response => {
        response.once('close', release);
        resolve({ response, release });
      },
    );
    req.once('error', error => {
      release();
      reject(error);
    });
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
  let status;
  try {
    const { response, release } = await bucketRequest(config, {
      method: 'PUT',
      key,
      body: buffer,
      contentType: safe.detectedType,
    });
    status = response.statusCode;
    response.resume();
    release();
  } catch (error) {
    logger.error(`[newsImageStorage] upload request failed: ${error.message}`);
    throw new AppError(storeFailedMessage, 502);
  }
  if (status < 200 || status >= 300) {
    logger.error(`[newsImageStorage] storage answered ${status} for ${key}`);
    throw new AppError(storeFailedMessage, 502);
  }
  return { imageUrl: newsImageUrlFor(fileName) };
}

/**
 * Open a stored picture for serving.
 *
 * @param {unknown} fileName  '<sha256>.<ext>' from the route
 * @returns {Promise<{ body: import('node:stream').Readable, contentType: string,
 *                     contentLength: string | undefined }>}
 * @throws {AppError} 404 no such picture, 503 storage not set up, 502 storage failed
 */
export async function openNewsImage(fileName) {
  const match = typeof fileName === 'string' ? fileNamePattern.exec(fileName) : null;
  if (!match) {
    throw new AppError('That picture is not here.', 404);
  }
  const config = newsImageStorageConfig();
  if (!config) {
    throw new AppError('Image storage is not set up yet.', 503);
  }

  const key = `news/${fileName}`;
  let opened;
  try {
    opened = await bucketRequest(config, { method: 'GET', key });
  } catch (error) {
    logger.error(`[newsImageStorage] read request failed: ${error.message}`);
    throw new AppError('The picture could not be loaded just now.', 502);
  }
  const { response, release } = opened;
  if (response.statusCode !== 200) {
    response.resume();
    release();
    if (response.statusCode === 404) {
      throw new AppError('That picture is not here.', 404);
    }
    logger.error(`[newsImageStorage] storage answered ${response.statusCode} reading ${key}`);
    throw new AppError('The picture could not be loaded just now.', 502);
  }
  const length = response.headers['content-length'];
  return {
    body: response,
    // From our own allow-list, never the stored label.
    contentType: typeByExtension[match[1]],
    contentLength: typeof length === 'string' && /^\d+$/.test(length) ? length : undefined,
  };
}
